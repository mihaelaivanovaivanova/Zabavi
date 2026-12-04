import { isDiscountCodeRedeemable, type DiscountCode } from "@/domain/discountCode/types";
import { discountCodeRepository } from "@/infrastructure/repositories/discountCodeRepository";

/**
 * Preview-only lookup for the checkout "Приложи" button and for
 * `calculateTotals`'s own preview path — never redeems (never increments
 * `usedCount`). Mirrors smisul.bg's `DiscountCodeService::findValid()`.
 */
export async function findValidDiscountCode(code: string): Promise<DiscountCode | null> {
  const found = await discountCodeRepository.findByCode(code);
  if (!found || !isDiscountCodeRedeemable(found)) return null;
  return found;
}

/**
 * The only place a code is ever actually redeemed — called once, from
 * `checkout/route.ts`, after an order has been decided on. Re-validates
 * fresh against current DB state via the repository's atomic
 * `redeemIfValid`, so a code that passed preview but got exhausted by
 * someone else in the meantime just fails to apply here, silently —
 * mirrors smisul.bg's `OrderService::placeOrder()` redemption block.
 */
export async function redeemDiscountCode(code: string): Promise<DiscountCode | null> {
  const redeemed = await discountCodeRepository.redeemIfValid(code, new Date());
  return redeemed ?? null;
}
