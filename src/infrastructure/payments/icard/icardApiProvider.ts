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
    if (!order.billingAddress) {
      throw new PaymentProviderError("Истинско плащане с карта изисква адрес за фактуриране.");
    }
    if (!order.customer.email) {
      throw new PaymentProviderError("Истинско плащане с карта изисква имейл на клиента.");
    }

    const environment = await getActiveICardEnvironment();
    const { token, modalJsUrl } = await createModalSession(
      {
        orderId: order.id,
        orderNumber: order.orderNumber ?? order.id,
        amountEur: totals.totalEur,
        customerIp: order.customerIp,
        customerName: order.customer.fullName,
        customerEmail: order.customer.email,
        customerPhone: order.customer.phone,
        billingCity: order.billingAddress.city,
        billingPostCode: order.billingAddress.postalCode,
        billingAddressLine1: order.billingAddress.address,
      },
      environment,
    );

    // Recorded so a later webhook always verifies against this same
    // environment's key, even if the admin panel's active environment
    // changes in between (see OrderDraft.paymentGatewayEnvironment).
    order.paymentGatewayEnvironment = environment;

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
