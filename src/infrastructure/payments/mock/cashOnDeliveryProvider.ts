import type { OrderDraft } from "@/domain/order/types";
import type {
  PaymentAttemptResult,
  PaymentNotificationResult,
  PaymentProvider,
} from "@/domain/payment/types";

/**
 * Not a demo stub despite living alongside one: cash on delivery has no
 * external payment gateway to call in the first place — marking the order
 * for COD collection at the door *is* the real, complete action, unlike
 * iCard's stub (ICardStubProvider), which stands in for an actual charge
 * that hasn't been wired up yet. `isLive: false` here only means "no online
 * payment step occurred", not "this order isn't real".
 */
export class CashOnDeliveryProvider implements PaymentProvider {
  readonly method = "cash_on_delivery" as const;

  async createPayment(_order: OrderDraft): Promise<PaymentAttemptResult> {
    return {
      status: "pending",
      isLive: false,
      notice: "Поръчката е маркирана за плащане в брой при доставка.",
    };
  }

  async verifyNotification(): Promise<PaymentNotificationResult> {
    return { verified: true, alreadyProcessed: false };
  }
}
