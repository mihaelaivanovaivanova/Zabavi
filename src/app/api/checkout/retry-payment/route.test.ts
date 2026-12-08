import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { orderRepository } from "@/infrastructure/repositories/orderRepository";
import { kitRepository } from "@/infrastructure/repositories/kitRepository";
import { defaultKitDetails } from "@/domain/kit/types";
import type { OrderDraft } from "@/domain/order/types";

beforeAll(async () => {
  // createPayment() refuses to confirm a price for a kit it can't look up —
  // this test environment's kit repository starts empty (priceEur: null)
  // unless seeded, which would make every order below look TBD-priced.
  await kitRepository.save({ ...defaultKitDetails("christmas-magic"), priceEur: 25.5 });
});

afterEach(() => {
  vi.resetModules();
  vi.doUnmock("@/infrastructure/payments/icard/icardApiClient");
});

function makeOrder(overrides: Partial<OrderDraft> = {}): OrderDraft {
  return {
    id: crypto.randomUUID(),
    orderNumber: "ZB-TEST-1",
    customer: { fullName: "Иван Иванов", phone: "0888123456", email: "ivan@example.bg" },
    customerIp: "82.119.81.30",
    shippingDetails: { method: "courier", address: "ул. Примерна 1", city: "София", postalCode: "1000" },
    items: [{ productSlug: "akvarelen-nabor", variantId: "christmas-magic", quantity: 1 }],
    paymentMethod: "card_icard",
    status: "awaiting_payment",
    paymentStatus: "pending",
    totalEur: 25.5,
    statusHistory: [],
    createdAt: new Date().toISOString(),
    ...overrides,
  };
}

function retryRequest(orderId: string): Request {
  return new Request("http://localhost/api/checkout/retry-payment", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ orderId }),
  });
}

/** Mocked just enough for `getPaymentProvider` to resolve the real `ICardApiProvider`, not the demo stub. */
function mockRealICardClient() {
  vi.doMock("@/infrastructure/payments/icard/icardApiClient", () => ({
    isICardApiConfigured: vi.fn().mockResolvedValue(true),
    createModalSession: vi.fn().mockResolvedValue({ token: "token-abc", modalJsUrl: "https://example.test/modal.js" }),
  }));
}

describe("POST /api/checkout/retry-payment", () => {
  it("re-opens payment for the same order instead of creating a new one", async () => {
    mockRealICardClient();
    const { POST } = await import("@/app/api/checkout/retry-payment/route");

    const order = makeOrder({ paymentAttemptId: "ZB-TEST-1-firstattempt" });
    await orderRepository.save(order);

    const response = await POST(retryRequest(order.id));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.orderId).toBe(order.id);
    expect(body.paymentWidgetToken).toBe("token-abc");

    const updated = await orderRepository.findById(order.id);
    // The order itself is reused — not a new row — but its attempt id
    // changed, exactly as a real "Опитай отново" needs: iCard rejects a
    // resubmitted (MID, OrderID) pair, so retrying with the same attempt id
    // as before would always fail.
    expect(updated?.paymentAttemptId).not.toBe("ZB-TEST-1-firstattempt");
  });

  it("moves a failed order back to awaiting_payment once a new attempt is actually created", async () => {
    mockRealICardClient();
    const { POST } = await import("@/app/api/checkout/retry-payment/route");

    const order = makeOrder({ status: "failed", paymentStatus: "failed" });
    await orderRepository.save(order);

    const response = await POST(retryRequest(order.id));
    expect(response.status).toBe(200);

    const updated = await orderRepository.findById(order.id);
    expect(updated?.status).toBe("awaiting_payment");
  });

  it("rejects retrying a cash-on-delivery order", async () => {
    const { POST } = await import("@/app/api/checkout/retry-payment/route");
    const order = makeOrder({ paymentMethod: "cash_on_delivery" });
    await orderRepository.save(order);

    const response = await POST(retryRequest(order.id));
    expect(response.status).toBe(422);
  });

  it("rejects retrying an order that's already past awaiting_payment/failed", async () => {
    const { POST } = await import("@/app/api/checkout/retry-payment/route");
    const order = makeOrder({ status: "paid", paymentStatus: "paid" });
    await orderRepository.save(order);

    const response = await POST(retryRequest(order.id));
    expect(response.status).toBe(422);
  });

  it("returns 404 for an unknown order", async () => {
    const { POST } = await import("@/app/api/checkout/retry-payment/route");
    const response = await POST(retryRequest(crypto.randomUUID()));
    expect(response.status).toBe(404);
  });
});
