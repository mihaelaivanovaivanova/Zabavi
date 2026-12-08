import { afterEach, describe, expect, it, vi } from "vitest";
import type { OrderDraft } from "@/domain/order/types";

function makeOrder(overrides: Partial<OrderDraft> = {}): OrderDraft {
  return {
    id: "order-1",
    customer: { fullName: "Иван Иванов", phone: "0888123456", email: "ivan@example.bg" },
    customerIp: "82.119.81.30",
    billingAddress: { address: "ул. Примерна 1", city: "София", postalCode: "1000" },
    shippingDetails: { method: "courier", address: "ул. Примерна 1", city: "София", postalCode: "1000" },
    items: [{ productSlug: "akvarelen-nabor", variantId: "standard", quantity: 1 }],
    paymentMethod: "card_icard",
    status: "awaiting_payment",
    totalEur: 25.5,
    statusHistory: [],
    createdAt: new Date().toISOString(),
    ...overrides,
  };
}

afterEach(() => {
  vi.resetModules();
  vi.doUnmock("@/domain/cart/calculateTotals");
  vi.doUnmock("@/infrastructure/payments/icard/icardApiClient");
  vi.doUnmock("@/infrastructure/settings/icardSettingsService");
});

describe("ICardApiProvider", () => {
  it("refuses to create a real payment attempt while the product price is still TBD", async () => {
    const { ICardApiProvider } = await import("@/infrastructure/payments/icard/icardApiProvider");
    const provider = new ICardApiProvider();
    await expect(provider.createPayment(makeOrder())).rejects.toThrow(/истинска цена/i);
  });

  it("creates a modal session under the currently active environment and stamps it on the order", async () => {
    vi.doMock("@/domain/cart/calculateTotals", () => ({
      calculateTotals: vi.fn().mockResolvedValue({
        subtotalEur: 25.5,
        shippingEur: 0,
        codFeeEur: 0,
        totalEur: 25.5,
        isPriceConfirmed: true,
      }),
    }));
    vi.doMock("@/infrastructure/settings/icardSettingsService", () => ({
      getActiveICardEnvironment: vi.fn().mockResolvedValue("sandbox"),
    }));
    const createModalSession = vi.fn().mockResolvedValue({ token: "token-abc", modalJsUrl: "https://example.test/modal.js" });
    vi.doMock("@/infrastructure/payments/icard/icardApiClient", () => ({ createModalSession }));

    const { ICardApiProvider } = await import("@/infrastructure/payments/icard/icardApiProvider");
    const provider = new ICardApiProvider();
    const order = makeOrder();
    const result = await provider.createPayment(order);

    expect(result).toMatchObject({ status: "pending", isLive: true, widgetToken: "token-abc", modalJsUrl: "https://example.test/modal.js" });
    expect(order.paymentGatewayEnvironment).toBe("sandbox");
    // orderId is a freshly generated per-attempt id (see
    // generatePaymentAttemptId), not order.id itself — iCard rejects a
    // resubmitted (MID, OrderID) pair, so a retry on the same order needs a
    // new one every time. It's also stamped onto the order so the webhook
    // can match a later callback back to it.
    expect(createModalSession).toHaveBeenCalledWith(
      expect.objectContaining({ orderId: expect.stringMatching(/^order-1-/), amountEur: 25.5 }),
      "sandbox",
    );
    expect(order.paymentAttemptId).toMatch(/^order-1-/);
  });

  it("mints a different attempt id on every call, so a retry on the same order never collides with the first attempt", async () => {
    vi.doMock("@/domain/cart/calculateTotals", () => ({
      calculateTotals: vi.fn().mockResolvedValue({
        subtotalEur: 25.5,
        shippingEur: 0,
        codFeeEur: 0,
        totalEur: 25.5,
        isPriceConfirmed: true,
      }),
    }));
    vi.doMock("@/infrastructure/settings/icardSettingsService", () => ({
      getActiveICardEnvironment: vi.fn().mockResolvedValue("sandbox"),
    }));
    const createModalSession = vi.fn().mockResolvedValue({ token: "token-abc", modalJsUrl: "https://example.test/modal.js" });
    vi.doMock("@/infrastructure/payments/icard/icardApiClient", () => ({ createModalSession }));

    const { ICardApiProvider } = await import("@/infrastructure/payments/icard/icardApiProvider");
    const provider = new ICardApiProvider();
    const order = makeOrder();

    await provider.createPayment(order);
    const firstAttemptId = order.paymentAttemptId;
    await provider.createPayment(order);
    const secondAttemptId = order.paymentAttemptId;

    expect(firstAttemptId).not.toBe(secondAttemptId);
  });

  it("derives billing fields from shippingDetails instead of requiring a dedicated billingAddress, same as smisul.bg's checkout", async () => {
    vi.doMock("@/domain/cart/calculateTotals", () => ({
      calculateTotals: vi.fn().mockResolvedValue({
        subtotalEur: 25.5,
        shippingEur: 0,
        codFeeEur: 0,
        totalEur: 25.5,
        isPriceConfirmed: true,
      }),
    }));
    vi.doMock("@/infrastructure/settings/icardSettingsService", () => ({
      getActiveICardEnvironment: vi.fn().mockResolvedValue("sandbox"),
    }));
    const createModalSession = vi.fn().mockResolvedValue({ token: "token-abc", modalJsUrl: "https://example.test/modal.js" });
    vi.doMock("@/infrastructure/payments/icard/icardApiClient", () => ({ createModalSession }));

    const { ICardApiProvider } = await import("@/infrastructure/payments/icard/icardApiProvider");
    const provider = new ICardApiProvider();
    const order = makeOrder({
      billingAddress: undefined,
      shippingDetails: { method: "box_now", lockerId: "LOCKER-1", addressLine1: "бул. Тест 1, Варна", postalCode: "9000" },
    });

    await provider.createPayment(order);

    expect(createModalSession).toHaveBeenCalledWith(
      expect.objectContaining({ billingCity: "", billingPostCode: "9000", billingAddressLine1: "бул. Тест 1, Варна" }),
      "sandbox",
    );
  });
});
