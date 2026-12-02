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
    expect(createModalSession).toHaveBeenCalledWith(expect.objectContaining({ orderId: "order-1", amountEur: 25.5 }), "sandbox");
  });
});
