import { describe, expect, it, vi } from "vitest";
import { BoxNowApiProvider } from "@/infrastructure/shipping/boxNowApiProvider";
import type { OrderDraft } from "@/domain/order/types";
import { checkoutFeatureFlags } from "@/config/site";

const createBoxNowDeliveryRequestMock = vi.fn().mockResolvedValue({ referenceNumber: "REF-1", parcelIds: ["P-1"] });
vi.mock("@/infrastructure/shipping/boxNowApiClient", () => ({
  createBoxNowDeliveryRequest: (...args: unknown[]) => createBoxNowDeliveryRequestMock(...args),
}));

vi.mock("@/domain/cart/calculateTotals", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/domain/cart/calculateTotals")>();
  return { calculateTotals: vi.fn(actual.calculateTotals) };
});
import { calculateTotals } from "@/domain/cart/calculateTotals";

function makeOrder(overrides: Partial<OrderDraft> = {}): OrderDraft {
  return {
    id: "order-1",
    customer: { fullName: "Иван Иванов", phone: "0888123456" },
    shippingDetails: { method: "box_now", lockerId: "LOCKER-42", addressLine1: "ул. Тест 5", postalCode: "1000" },
    items: [{ productSlug: "akvarelen-nabor", variantId: "standard", quantity: 1 }],
    paymentMethod: "cash_on_delivery",
    status: "awaiting_payment",
    totalEur: 25.5,
    statusHistory: [],
    createdAt: new Date().toISOString(),
    ...overrides,
  };
}

describe("BoxNowApiProvider", () => {
  it("uses the parcel id as the shipment's tracking number, not BOX NOW's own referenceNumber", async () => {
    // Regression test: same as smisul.bg's BoxNowShippingProvider, which
    // stores parcels.0.id as trackingNumber — BOX NOW's top-level
    // referenceNumber isn't accepted by GET /parcels?parcelId=... (tracking),
    // the label endpoint, or the cancel endpoint, all of which need a parcel id.
    vi.mocked(calculateTotals).mockResolvedValueOnce({
      subtotalEur: 25.5,
      shippingEur: 0,
      codFeeEur: 0,
      discountEur: 0,
      discountCode: null,
      totalEur: 25.5,
      isPriceConfirmed: true,
    });
    const order = makeOrder({ totalEur: 25.5 });
    const result = await new BoxNowApiProvider().createShipment(order);
    expect(result.referenceNumber).toBe("P-1");
    expect(result.notice).toContain("P-1");
  });

  it("refuses to create a real shipment while the product price is still TBD", async () => {
    const provider = new BoxNowApiProvider();
    await expect(provider.createShipment(makeOrder())).rejects.toThrow(/истинска цена/i);
  });

  it("refuses to run against non-BOX NOW shipping details", async () => {
    const provider = new BoxNowApiProvider();
    const order = makeOrder({ shippingDetails: { method: "courier", address: "ул. 1", city: "София", postalCode: "1000" } });
    await expect(provider.createShipment(order)).rejects.toThrow(/non-BOX NOW/);
  });

  it("passes the site's COD fee feature flag through to calculateTotals, instead of defaulting to including it", async () => {
    // Regression test: this call used to omit `includeCodFee` entirely, so
    // calculateTotals defaulted to applying the COD fee even while
    // checkoutFeatureFlags.codFeeEnabled is false — meaning BOX NOW
    // collected more cash on delivery than the customer ever saw or agreed
    // to at checkout.
    await expect(new BoxNowApiProvider().createShipment(makeOrder())).rejects.toThrow();
    expect(calculateTotals).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ includeCodFee: checkoutFeatureFlags.codFeeEnabled }),
    );
  });

  it("collects order.totalEur on delivery, not a value recomputed from the live catalog/discount state", async () => {
    // Same reasoning as SpeedyApiProvider's own copy of this test: a
    // redeemed single-use discount code would look "no longer redeemable"
    // on a fresh recompute, silently dropping the discount and overcharging
    // the customer. order.totalEur is the one source of truth.
    createBoxNowDeliveryRequestMock.mockClear();
    vi.mocked(calculateTotals).mockResolvedValueOnce({
      subtotalEur: 100,
      shippingEur: 0,
      codFeeEur: 0,
      discountEur: 0,
      discountCode: null,
      totalEur: 100, // what a fresh recompute would (wrongly) see — no discount
      isPriceConfirmed: true,
    });
    const order = makeOrder({ totalEur: 90 }); // what the customer actually paid, with the discount applied

    await new BoxNowApiProvider().createShipment(order);

    expect(createBoxNowDeliveryRequestMock).toHaveBeenCalledWith(
      expect.objectContaining({ amountToBeCollectedEur: 90, invoiceValueEur: 90 }),
    );
  });
});
