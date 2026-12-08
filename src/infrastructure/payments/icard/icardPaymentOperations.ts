import type { OrderDraft, PaymentTransactionEntry } from "@/domain/order/types";
import { PaymentProviderError } from "@/domain/payment/types";
import { orderRepository } from "@/infrastructure/repositories/orderRepository";
import { transitionOrderStatus } from "@/domain/order/orderStatusService";
import { refundIcardPayment, reverseIcardPayment } from "@/infrastructure/payments/icard/icardApiClient";
import { redactIcardPayload } from "@/infrastructure/payments/icard/redactIcardPayload";

/**
 * Admin-triggered reversal/refund, ported from smisul.bg's
 * `PaymentService::reverse/refund`'s gating rules onto `OrderDraft`'s own
 * (simpler, non-relational) payment fields — see `OrderDraft`'s doc
 * comments in `@/domain/order/types`.
 */
export class PaymentOperationError extends Error {}

function assertCardOrder(order: OrderDraft): void {
  if (order.paymentMethod !== "card_icard") {
    throw new PaymentOperationError("Само плащания с iCard карта могат да бъдат сторнирани/възстановени.");
  }
}

export async function reverseICardPayment(order: OrderDraft): Promise<OrderDraft> {
  assertCardOrder(order);

  if (
    !(order.paymentStatus === "authorized" || order.paymentStatus === "paid") ||
    order.reversedAt ||
    (order.refundedAmountEur ?? 0) > 0
  ) {
    throw new PaymentOperationError("Само неразтоварено, авторизирано/платено плащане може да бъде сторнирано.");
  }
  if (!(order.status === "awaiting_payment" || order.status === "paid")) {
    throw new PaymentOperationError("Сторнирането е позволено само преди обработка на поръчката. Използвай възстановяване.");
  }
  if (!order.gatewayTransactionReference) {
    throw new PaymentOperationError("Транзакционната референция на iCard още не е пристигнала с потвърден webhook.");
  }

  const response = await reverseIcardPayment(
    order.orderNumber ?? order.id,
    order.gatewayTransactionReference,
    order.paymentGatewayEnvironment,
  );

  // Zabavi's PaymentStatus has no distinct "voided" value (Smisul's does) —
  // a reversal means the charge never truly settles, so "failed" is the
  // closest final state and keeps the webhook route's isFinalPaymentStatus
  // guard correctly blocking any further webhook from reviving it.
  order.paymentStatus = "failed";
  order.reversedAt = new Date().toISOString();
  const entry: PaymentTransactionEntry = {
    type: "reversal",
    status: "failed",
    rawPayload: redactIcardPayload(response),
    occurredAt: order.reversedAt,
  };
  order.paymentTransactions = [...(order.paymentTransactions ?? []), entry];

  if (order.status === "awaiting_payment" || order.status === "paid") {
    await transitionOrderStatus(order, "cancelled", "Плащането с iCard е сторнирано.");
  } else {
    await orderRepository.save(order);
  }

  return order;
}

export async function refundICardPayment(order: OrderDraft, amountEur: number): Promise<OrderDraft> {
  assertCardOrder(order);

  if (order.paymentStatus !== "paid") {
    throw new PaymentOperationError("Само платено плащане може да бъде възстановено.");
  }
  if (!order.gatewayTransactionReference) {
    throw new PaymentOperationError("Транзакционната референция на iCard още не е пристигнала с потвърден webhook.");
  }
  if (order.totalEur === null) {
    throw new PaymentOperationError("Поръчката няма потвърдена обща сума.");
  }

  const remaining = Number((order.totalEur - (order.refundedAmountEur ?? 0)).toFixed(2));
  if (amountEur <= 0 || amountEur > remaining) {
    throw new PaymentOperationError(`Сумата за възстановяване трябва да е между 0.01 и ${remaining.toFixed(2)}.`);
  }
  if (!order.customer.email) {
    throw new PaymentProviderError("Възстановяването изисква имейл на клиента.");
  }

  const response = await refundIcardPayment(
    order.orderNumber ?? order.id,
    order.gatewayTransactionReference,
    amountEur,
    order.customer.email,
    order.paymentGatewayEnvironment,
  );

  const isFullRefund = Math.abs(amountEur - remaining) < 0.005;
  order.refundedAmountEur = Number(((order.refundedAmountEur ?? 0) + amountEur).toFixed(2));
  order.refundedAt = new Date().toISOString();
  order.paymentStatus = isFullRefund ? "refunded" : "paid";

  const entry: PaymentTransactionEntry = {
    type: "refund",
    status: order.paymentStatus,
    rawPayload: { ...(redactIcardPayload(response) as object), requestedAmount: amountEur },
    occurredAt: order.refundedAt,
  };
  order.paymentTransactions = [...(order.paymentTransactions ?? []), entry];

  if (isFullRefund && order.status !== "refunded") {
    await transitionOrderStatus(order, "refunded", "Плащането с iCard е изцяло възстановено.");
  } else {
    await orderRepository.save(order);
  }

  return order;
}
