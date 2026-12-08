import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { POST } from "@/app/api/checkout/route";
import { discountCodeRepository } from "@/infrastructure/repositories/discountCodeRepository";
import { orderRepository } from "@/infrastructure/repositories/orderRepository";
import { kitRepository } from "@/infrastructure/repositories/kitRepository";
import { defaultKitDetails } from "@/domain/kit/types";

const createdCodeIds: string[] = [];

beforeAll(async () => {
  // calculateTotals refuses to confirm a price for a kit it can't look up —
  // this test environment's kit repository starts empty (priceEur: null)
  // unless seeded, which would make every checkout here look like a
  // TBD-price order regardless of discount-code handling.
  await kitRepository.save({ ...defaultKitDetails("christmas-magic"), priceEur: 49.99 });
});

afterEach(async () => {
  while (createdCodeIds.length) {
    await discountCodeRepository.delete(createdCodeIds.pop()!);
  }
});

function checkoutRequest(body: Record<string, unknown>): Request {
  return new Request("http://localhost/api/checkout", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

function baseBody(overrides: Record<string, unknown> = {}) {
  return {
    variantId: "christmas-magic",
    firstName: "Иван",
    lastName: "Иванов",
    phone: "0888123456",
    email: "ivan@example.com",
    address: "ул. Тест 5",
    city: "София",
    postalCode: "1000",
    deliveryMethod: "courier",
    // Not card_icard: these tests are about discount-code handling, not
    // payment method, and card payment is gated off for real visitors while
    // iCard is verified live (see cardPaymentGate.test.ts for that gate).
    paymentMethod: "cash_on_delivery",
    quantity: 1,
    acceptedTerms: true,
    ...overrides,
  };
}

describe("POST /api/checkout — discount code handling", () => {
  it("applies a valid discount code, reflects it in totalsSnapshot, and redeems it exactly once", async () => {
    const created = await discountCodeRepository.create({
      code: "ROUTE10",
      discountPercent: 10,
      maxUses: 1,
      startsAt: null,
      expiresAt: null,
      isActive: true,
    });
    createdCodeIds.push(created.id);

    const response = await POST(checkoutRequest(baseBody({ discountCode: "route10" })));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.success).toBe(true);

    const order = await orderRepository.findById(body.orderId);
    expect(order?.discountCode).toBe("ROUTE10");
    expect(order?.totalsSnapshot?.discountEur).toBeGreaterThan(0);
    expect(order?.totalEur).toBe(
      (order!.totalsSnapshot!.subtotalEur ?? 0) -
        (order!.totalsSnapshot!.discountEur ?? 0) +
        (order!.totalsSnapshot!.shippingEur ?? 0) +
        (order!.totalsSnapshot!.codFeeEur ?? 0),
    );

    const afterCheckout = await discountCodeRepository.findById(created.id);
    expect(afterCheckout?.usedCount).toBe(1);
  });

  it("does not apply or redeem an unknown discount code — order still succeeds at full price", async () => {
    const response = await POST(checkoutRequest(baseBody({ discountCode: "DOES-NOT-EXIST" })));
    const body = await response.json();

    expect(response.status).toBe(200);
    const order = await orderRepository.findById(body.orderId);
    expect(order?.discountCode).toBeUndefined();
    expect(order?.totalsSnapshot?.discountEur).toBe(0);
  });

  it("leaves totals/discount untouched when no discount code is submitted at all", async () => {
    const response = await POST(checkoutRequest(baseBody()));
    const body = await response.json();

    expect(response.status).toBe(200);
    const order = await orderRepository.findById(body.orderId);
    expect(order?.discountCode).toBeUndefined();
    expect(order?.totalsSnapshot?.discountEur).toBe(0);
  });
});
