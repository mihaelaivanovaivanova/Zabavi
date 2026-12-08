import { randomBytes } from "node:crypto";
import { calculateTotals } from "@/domain/cart/calculateTotals";
import type { OrderDraft } from "@/domain/order/types";
import {
  PaymentProviderError,
  type PaymentAttemptResult,
  type PaymentNotificationResult,
  type PaymentProvider,
} from "@/domain/payment/types";
import { createModalSession } from "@/infrastructure/payments/icard/icardApiClient";
import { getActiveICardEnvironment } from "@/infrastructure/settings/icardSettingsService";

/**
 * Derives the address fields IPGPurchase wants when no explicit
 * `order.billingAddress` was collected (the checkout form only asks for one
 * when an invoice was requested — see validation.ts's `needsBillingAddress`
 * and smisul.bg's own `DeliveryStep`, which gates its billing section the
 * same way). Mirrors smisul.bg's `ICardPaymentGateway::createModalSession`,
 * which always just reuses the order's own shipping address fields
 * (`shipping_city`/`shipping_address_line`/`shipping_postal_code`) for both
 * `BillAddr*` and `ShipAddr*` — never blocks on a dedicated billing address.
 */
function resolveBillingAddress(order: OrderDraft): { city: string; postalCode: string; addressLine: string } {
  if (order.billingAddress) {
    return { city: order.billingAddress.city, postalCode: order.billingAddress.postalCode, addressLine: order.billingAddress.address };
  }
  const details = order.shippingDetails;
  switch (details.method) {
    case "courier":
      return { city: details.city, postalCode: details.postalCode, addressLine: details.address };
    case "box_now":
      // No separate city field for a locker (see BoxNowShippingDetails) —
      // BoxNowLockerPicker already folds the city into addressLine1.
      return { city: "", postalCode: details.postalCode, addressLine: details.addressLine1 };
    case "speedy_office":
    case "speedy_locker":
      // Speedy's office/locker pick doesn't carry its own postal code either
      // (see SpeedyOfficeShippingDetails) — same gap smisul.bg itself has
      // for office/locker orders without an invoice.
      return { city: details.city, postalCode: "", addressLine: details.officeLabel };
  }
}

/**
 * A fresh, never-reused OrderID for every `createPayment()` call — the
 * first attempt and every "Опитай отново" retry on the same order alike.
 * iCard rejects a resubmitted (MID, OrderID) pair with "9019 Duplicated
 * transaction", so reusing `order.id` (stable across retries, unlike a
 * fresh Payment row in smisul.bg) would make a second attempt on the same
 * order always fail. Ported from smisul.bg's `PaymentService::icardOrderId()`
 * (a distinct, separately-implemented copy there too — `icardApiClient.ts`'s
 * own `operationOrderId()` for reversal/refund is the other one, same
 * layering as Smisul's `ICardPaymentGateway::operationOrderId()`).
 */
function generatePaymentAttemptId(baseId: string): string {
  const safe = baseId.replace(/[^A-Za-z0-9-]/g, "") || "ZAB";
  const unique = Math.floor(Date.now() / 1000).toString(36) + randomBytes(3).toString("hex").slice(0, 6);
  return `${safe}-${unique}`.slice(0, 50);
}

/**
 * Real iCard IPG v4.5 integration. `getPaymentProvider` only returns this
 * once MID/Originator/RSA keys are configured for the active environment —
 * see `icardApiClient.ts`. Renders as an embedded modal client-side (never
 * a redirect) — see `ICardPaymentWidget.tsx`.
 */
export class ICardApiProvider implements PaymentProvider {
  readonly method = "card_icard" as const;

  async createPayment(order: OrderDraft): Promise<PaymentAttemptResult> {
    const totals = await calculateTotals(order.items, {
      paymentMethod: order.paymentMethod,
      deliveryMethod: order.shippingDetails.method,
    });
    if (!totals.isPriceConfirmed || totals.totalEur === null) {
      throw new PaymentProviderError(
        "Истинско плащане не може да бъде заявено без зададена истинска цена на продукта (priceEur е TBD).",
      );
    }
    if (!order.customerIp) {
      throw new PaymentProviderError("Истинско плащане с карта изисква IP адрес на клиента, който не е заловен.");
    }
    if (!order.customer.email) {
      throw new PaymentProviderError("Истинско плащане с карта изисква имейл на клиента.");
    }

    const billingAddress = resolveBillingAddress(order);
    const environment = await getActiveICardEnvironment();
    const attemptId = generatePaymentAttemptId(order.orderNumber ?? order.id);
    const { token, modalJsUrl } = await createModalSession(
      {
        orderId: attemptId,
        orderNumber: order.orderNumber ?? order.id,
        amountEur: totals.totalEur,
        customerIp: order.customerIp,
        customerName: order.customer.fullName,
        customerEmail: order.customer.email,
        customerPhone: order.customer.phone,
        billingCity: billingAddress.city,
        billingPostCode: billingAddress.postalCode,
        billingAddressLine1: billingAddress.addressLine,
      },
      environment,
    );

    // Recorded so a later webhook always verifies against this same
    // environment's key, even if the admin panel's active environment
    // changes in between (see OrderDraft.paymentGatewayEnvironment), and so
    // it can find this order again by OrderID — see OrderDraft.paymentAttemptId.
    order.paymentGatewayEnvironment = environment;
    order.paymentAttemptId = attemptId;

    return {
      status: "pending",
      isLive: true,
      notice: "Завърши плащането във вградения modal на iCard по-долу.",
      widgetToken: token,
      modalJsUrl,
    };
  }

  async verifyNotification(): Promise<PaymentNotificationResult> {
    // Real verification happens in /api/webhooks/icard, which has access to
    // the raw, order-preserving POST body the signature was computed over —
    // something this generic interface (arbitrary `payload: unknown`) can't
    // guarantee. See `icardSignature.ts` + the webhook route handler.
    return { verified: false, alreadyProcessed: false };
  }
}
