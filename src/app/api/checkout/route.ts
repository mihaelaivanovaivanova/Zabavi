import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { checkoutSchema } from "@/lib/validation";
import { getClientIp, getCookie } from "@/lib/http";
import { generateOrderNumber } from "@/lib/orderNumber";
import { calculateTotals } from "@/domain/cart/calculateTotals";
import { redeemDiscountCode } from "@/infrastructure/discountCodes/discountCodeService";
import { transitionOrderStatus } from "@/domain/order/orderStatusService";
import { getPaymentProvider } from "@/infrastructure/payments/getPaymentProvider";
import { orderRepository } from "@/infrastructure/repositories/orderRepository";
import { checkoutFeatureFlags, product } from "@/config/site";
import { ADMIN_SESSION_COOKIE, verifyAdminSessionToken } from "@/lib/adminSession";
import type { OrderDraft } from "@/domain/order/types";
import { PaymentProviderError } from "@/domain/payment/types";
import { InvalidOrderStatusTransitionError } from "@/domain/order/orderStatusService";
import type { ShippingDetails } from "@/domain/shipping/types";

const CARD_AWAITING_PAYMENT_NOTICE =
  "Плащането предстои — пратката ще бъде заявена автоматично веднага щом плащането с карта бъде потвърдено.";

/**
 * Demo checkout endpoint. Validates on the server, recomputes totals from
 * `siteConfig` only (any price sent by the client is ignored), and returns
 * a clearly labeled demo result unless a real payment/shipping provider is
 * configured. No real payment or shipment is ever created silently — a
 * real provider failure is surfaced as an error, never masked as success.
 *
 * The real shipment and the confirmation/admin-notification emails are
 * deliberately NOT created here for a card order — only once the iCard
 * webhook actually confirms payment (see `webhooks/icard/route.ts`), via
 * `transitionOrderStatus`. A cash-on-delivery order has nothing to wait
 * for, so it's confirmed (and its shipment/emails triggered) immediately.
 */
export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const parsed = checkoutSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json(
      { success: false, errors: parsed.error.flatten().fieldErrors },
      { status: 400 },
    );
  }

  const values = parsed.data;

  // Card payment and BOX NOW delivery are both hidden from real visitors
  // while they're still being verified live (see checkoutFeatureFlags) —
  // the UI already hides each option, but that alone doesn't stop a direct
  // POST here, so the real gate is this check. A logged-in admin can still
  // use either, since iCard needs a publicly reachable callback URL and BOX
  // NOW's own fixes are best verified against its real API, neither
  // exercisable from localhost.
  const needsAdminGate =
    (values.paymentMethod === "card_icard" && !checkoutFeatureFlags.cardPaymentEnabled) ||
    (values.deliveryMethod === "box_now" && !checkoutFeatureFlags.boxNowEnabled);
  if (needsAdminGate) {
    const isAdmin = await verifyAdminSessionToken(getCookie(request, ADMIN_SESSION_COOKIE));
    if (!isAdmin) {
      return NextResponse.json(
        { success: false, error: "Избраната опция не е налична в момента." },
        { status: 403 },
      );
    }
  }

  const totals = await calculateTotals(
    [{ productSlug: product.slug, variantId: values.variantId, quantity: values.quantity }],
    {
      paymentMethod: values.paymentMethod,
      deliveryMethod: values.deliveryMethod,
      includeCodFee: checkoutFeatureFlags.codFeeEnabled,
      discountCode: values.discountCode,
    },
  );

  // The only place a promo code is ever actually redeemed (usedCount
  // incremented) — re-validated fresh here via an atomic guard, so a code
  // that validated at the checkout-page "Apply" step but got exhausted by
  // someone else in the meantime just silently fails to apply (the order
  // still goes through at full price) rather than anything breaking. See
  // discountCodeService.ts.
  let appliedDiscountEur = 0;
  let appliedDiscountCode: string | undefined;
  if (totals.discountEur && totals.discountCode) {
    const redeemed = await redeemDiscountCode(totals.discountCode);
    if (redeemed) {
      appliedDiscountEur = totals.discountEur;
      appliedDiscountCode = redeemed.code;
    }
  }
  const confirmedTotalEur =
    totals.totalEur === null ? null : totals.totalEur + (totals.discountEur ?? 0) - appliedDiscountEur;

  let shippingDetails: ShippingDetails;
  switch (values.deliveryMethod) {
    case "box_now":
      shippingDetails = {
        method: "box_now",
        lockerId: values.boxNowLockerId ?? "",
        addressLine1: values.boxNowLockerAddressLine1 ?? "",
        postalCode: values.boxNowLockerPostalCode ?? "",
      };
      break;
    case "speedy_office":
      shippingDetails = {
        method: "speedy_office",
        officeId: values.speedyOfficeId ?? "",
        officeLabel: values.speedyOfficeLabel ?? "",
        city: values.speedyOfficeCity ?? "",
      };
      break;
    case "speedy_locker":
      shippingDetails = {
        method: "speedy_locker",
        officeId: values.speedyOfficeId ?? "",
        officeLabel: values.speedyOfficeLabel ?? "",
        city: values.speedyOfficeCity ?? "",
      };
      break;
    case "courier":
      shippingDetails = {
        method: "courier",
        address: values.address ?? "",
        city: values.city ?? "",
        postalCode: values.postalCode ?? "",
      };
      break;
  }

  const createdAt = new Date();
  const order: OrderDraft = {
    id: randomUUID(),
    orderNumber: generateOrderNumber(createdAt),
    customer: {
      fullName: `${values.firstName} ${values.lastName}`.trim(),
      phone: values.phone,
      email: values.email || undefined,
    },
    customerIp: getClientIp(request),
    billingAddress:
      values.address && values.city && values.postalCode
        ? { address: values.address, city: values.city, postalCode: values.postalCode }
        : undefined,
    shippingDetails,
    wantsInvoice: values.wantsInvoice,
    invoiceDetails:
      values.wantsInvoice && values.invoiceCompany && values.invoiceVatNumber
        ? { company: values.invoiceCompany, vatNumber: values.invoiceVatNumber }
        : undefined,
    giftMessage: values.giftMessage,
    acceptedTermsAt: createdAt.toISOString(),
    items: [{ productSlug: product.slug, variantId: values.variantId, quantity: values.quantity }],
    paymentMethod: values.paymentMethod,
    status: "awaiting_payment",
    totalEur: confirmedTotalEur,
    totalsSnapshot: {
      subtotalEur: totals.subtotalEur,
      shippingEur: totals.shippingEur,
      codFeeEur: totals.codFeeEur,
      discountEur: appliedDiscountEur,
    },
    discountCode: appliedDiscountCode,
    statusHistory: [{ status: "awaiting_payment", previousStatus: null, note: null, occurredAt: createdAt.toISOString() }],
    createdAt: createdAt.toISOString(),
  };

  const paymentProvider = await getPaymentProvider(values.paymentMethod);
  let paymentResult;
  try {
    paymentResult = await paymentProvider.createPayment(order);
  } catch (error) {
    if (error instanceof PaymentProviderError) {
      return NextResponse.json({ success: false, error: error.message }, { status: 502 });
    }
    throw error;
  }
  order.paymentStatus = paymentResult.status;

  let shippingNotice = CARD_AWAITING_PAYMENT_NOTICE;
  let shippingIsLive = false;

  if (values.paymentMethod === "cash_on_delivery") {
    try {
      const { shipmentResult } = await transitionOrderStatus(order, "confirmed", "Избран е наложен платеж.");
      shippingNotice = shipmentResult?.notice ?? "Поръчката е потвърдена; пратката предстои да бъде заявена.";
      shippingIsLive = shipmentResult?.isLive ?? false;
    } catch (error) {
      if (error instanceof InvalidOrderStatusTransitionError) {
        return NextResponse.json({ success: false, error: error.message }, { status: 500 });
      }
      throw error;
    }
  } else {
    await orderRepository.save(order);
  }

  return NextResponse.json({
    success: true,
    demo: true,
    shippingIsLive,
    paymentIsLive: paymentResult.isLive,
    orderId: order.id,
    totals,
    paymentNotice: paymentResult.notice,
    paymentWidgetToken: paymentResult.widgetToken,
    paymentModalJsUrl: paymentResult.modalJsUrl,
    shippingNotice,
  });
}
