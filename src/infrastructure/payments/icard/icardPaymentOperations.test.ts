import { afterEach, describe, expect, it, vi } from "vitest";
import type { OrderDraft, OrderStatus } from "@/domain/order/types";

function makeOrder(overrides: Partial<OrderDraft> = {}): OrderDraft {
  return {
    id: "order-1",
    customer: { fullName: "Иван Иванов", phone: "0888123456", email: "ivan@example.bg" },
    shippingDetails: { method: "courier", address: "ул. Примерна 1", city: "София", postalCode: "1000" },
    items: [{ productSlug: "akvarelen-nabor", variantId: "standard", quantity: 1 }],
    paymentMethod: "card_icard",
    status: "paid",
    paymentStatus: "paid",
    gatewayTransactionReference: "trn-1",
    totalEur: 25.5,
    statusHistory: [],
    createdAt: new Date().toISOString(),
    ...overrides,
  };
}

function setUpMocks() {
  const save = vi.fn().mockResolvedValue(undefined);
  vi.doMock("@/infrastructure/repositories/orderRepository", () => ({ orderRepository: { save } }));

  const transitionOrderStatus = vi.fn().mockImplementation(async (order: OrderDraft, to: OrderStatus) => {
    order.status = to;
    await save(order);
    return { order, shipmentResult: null };
  });
  vi.doMock("@/domain/order/orderStatusService", () => ({ transitionOrderStatus }));

  const reverseIcardPayment = vi.fn().mockResolvedValue({ Status: "0" });
  const refundIcardPayment = vi.fn().mockResolvedValue({ Status: "0" });
  vi.doMock("@/infrastructure/payments/icard/icardApiClient", () => ({ reverseIcardPayment, refundIcardPayment }));

  return { save, transitionOrderStatus, reverseIcardPayment, refundIcardPayment };
}

afterEach(() => {
  vi.resetModules();
  vi.doUnmock("@/infrastructure/repositories/orderRepository");
  vi.doUnmock("@/domain/order/orderStatusService");
  vi.doUnmock("@/infrastructure/payments/icard/icardApiClient");
});

describe("reverseICardPayment", () => {
  it("reverses an authorized/paid payment and cancels the order", async () => {
    const { transitionOrderStatus, reverseIcardPayment } = setUpMocks();
    const { reverseICardPayment } = await import("@/infrastructure/payments/icard/icardPaymentOperations");

    const order = makeOrder();
    await reverseICardPayment(order);

    expect(reverseIcardPayment).toHaveBeenCalledWith("order-1", "trn-1", undefined);
    expect(order.paymentStatus).toBe("failed");
    expect(order.reversedAt).toBeDefined();
    expect(transitionOrderStatus).toHaveBeenCalledWith(order, "cancelled", expect.any(String));
  });

  it("refuses a cash-on-delivery order", async () => {
    setUpMocks();
    const { reverseICardPayment } = await import("@/infrastructure/payments/icard/icardPaymentOperations");
    await expect(reverseICardPayment(makeOrder({ paymentMethod: "cash_on_delivery" }))).rejects.toThrow(/iCard карта/);
  });

  it("refuses when there is no gateway transaction reference yet", async () => {
    setUpMocks();
    const { reverseICardPayment } = await import("@/infrastructure/payments/icard/icardPaymentOperations");
    await expect(reverseICardPayment(makeOrder({ gatewayTransactionReference: undefined }))).rejects.toThrow(
      /транзакционна/i,
    );
  });

  it("refuses once order processing has moved past awaiting_payment/paid", async () => {
    setUpMocks();
    const { reverseICardPayment } = await import("@/infrastructure/payments/icard/icardPaymentOperations");
    await expect(reverseICardPayment(makeOrder({ status: "shipped" }))).rejects.toThrow(/преди обработка/);
  });

  it("passes the human-readable order number, not the internal id, as the base for the fresh OrderID", async () => {
    // icardApiClient.ts's reverseIcardPayment/refundIcardPayment derive a
    // fresh per-operation OrderID from whatever base id they're given (see
    // its own operationOrderId()) — same as smisul.bg, which bases it on
    // order_number rather than the gateway's own transaction_reference.
    const { reverseIcardPayment } = setUpMocks();
    const { reverseICardPayment } = await import("@/infrastructure/payments/icard/icardPaymentOperations");

    await reverseICardPayment(makeOrder({ orderNumber: "ZB-2026-001" }));

    expect(reverseIcardPayment).toHaveBeenCalledWith("ZB-2026-001", "trn-1", undefined);
  });
});

describe("refundICardPayment", () => {
  it("fully refunds the remaining balance and marks the order refunded", async () => {
    const { transitionOrderStatus, refundIcardPayment } = setUpMocks();
    const { refundICardPayment } = await import("@/infrastructure/payments/icard/icardPaymentOperations");

    const order = makeOrder();
    await refundICardPayment(order, 25.5);

    expect(refundIcardPayment).toHaveBeenCalledWith("order-1", "trn-1", 25.5, "ivan@example.bg", undefined);
    expect(order.paymentStatus).toBe("refunded");
    expect(order.refundedAmountEur).toBe(25.5);
    expect(transitionOrderStatus).toHaveBeenCalledWith(order, "refunded", expect.any(String));
  });

  it("partially refunds without changing order status", async () => {
    const { transitionOrderStatus, save } = setUpMocks();
    const { refundICardPayment } = await import("@/infrastructure/payments/icard/icardPaymentOperations");

    const order = makeOrder();
    await refundICardPayment(order, 10);

    expect(order.paymentStatus).toBe("paid");
    expect(order.refundedAmountEur).toBe(10);
    expect(transitionOrderStatus).not.toHaveBeenCalled();
    expect(save).toHaveBeenCalledWith(order);
  });

  it("refuses an amount above the remaining balance", async () => {
    setUpMocks();
    const { refundICardPayment } = await import("@/infrastructure/payments/icard/icardPaymentOperations");
    await expect(refundICardPayment(makeOrder({ refundedAmountEur: 20 }), 10)).rejects.toThrow(/между 0.01 и 5.50/);
  });

  it("refuses when the payment is not paid", async () => {
    setUpMocks();
    const { refundICardPayment } = await import("@/infrastructure/payments/icard/icardPaymentOperations");
    await expect(refundICardPayment(makeOrder({ paymentStatus: "authorized" }), 10)).rejects.toThrow(/платено плащане/);
  });
});
