import { getProductBySlug } from "@/config/site";
import type { CartLineItem, OrderTotals } from "@/domain/cart/types";
import type { PaymentMethodId } from "@/domain/payment/types";
import type { DeliveryMethodId } from "@/domain/shipping/types";
import { kitRepository } from "@/infrastructure/repositories/kitRepository";
import { getCodFeeEur } from "@/infrastructure/settings/checkoutSettingsService";
import { getShippingPriceFor } from "@/infrastructure/settings/shippingPricesService";
import { findValidDiscountCode } from "@/infrastructure/discountCodes/discountCodeService";

export type VariantPriceLookup = (productSlug: string, variantId: string) => Promise<number | null> | number | null;

async function defaultPriceLookup(productSlug: string, variantId: string): Promise<number | null> {
  if (!getProductBySlug(productSlug)) return null;
  const kit = await kitRepository.get(variantId);
  return kit.priceEur;
}

export interface CalculateTotalsOptions {
  /** Folds in `checkoutSettingsService.ts`'s COD surcharge when set to `"cash_on_delivery"`. */
  paymentMethod?: PaymentMethodId;
  /** Looked up via `shippingPricesService.ts` — `0` (free) until the admin sets a real price for that method. */
  deliveryMethod?: DeliveryMethodId;
  priceLookup?: VariantPriceLookup;
  /** Lets a caller suppress the COD surcharge without touching its calculation — defaults to applying it normally. */
  includeCodFee?: boolean;
  /** A customer-typed promo code — resolved via a preview-safe (non-redeeming) lookup; invalid/unknown codes are ignored rather than erroring the whole calculation. */
  discountCode?: string;
}

const UNCONFIRMED_TOTALS: OrderTotals = {
  subtotalEur: null,
  shippingEur: null,
  codFeeEur: null,
  discountEur: null,
  discountCode: null,
  totalEur: null,
  isPriceConfirmed: false,
};

/**
 * Server-side totals calculation. Only ever trusts kit prices from the
 * injected lookup (defaulting to `kitRepository`, keyed per variant) — a
 * price submitted by the client is never read.
 */
export async function calculateTotals(
  items: CartLineItem[],
  options: CalculateTotalsOptions = {},
): Promise<OrderTotals> {
  const priceLookup = options.priceLookup ?? defaultPriceLookup;

  if (items.length === 0) {
    return UNCONFIRMED_TOTALS;
  }

  let subtotalEur = 0;

  for (const item of items) {
    const price = await priceLookup(item.productSlug, item.variantId);
    if (price === null) {
      return UNCONFIRMED_TOTALS;
    }
    subtotalEur += price * item.quantity;
  }

  const shippingEur = options.deliveryMethod ? await getShippingPriceFor(options.deliveryMethod) : 0;
  const codFeeEur =
    options.paymentMethod === "cash_on_delivery" && options.includeCodFee !== false ? await getCodFeeEur() : 0;

  let discountEur = 0;
  let discountCode: string | null = null;
  if (options.discountCode) {
    const found = await findValidDiscountCode(options.discountCode);
    if (found) {
      discountEur = Math.round(subtotalEur * (found.discountPercent / 100) * 100) / 100;
      discountCode = found.code;
    }
  }

  return {
    subtotalEur,
    shippingEur,
    codFeeEur,
    discountEur,
    discountCode,
    totalEur: subtotalEur - discountEur + shippingEur + codFeeEur,
    isPriceConfirmed: true,
  };
}
