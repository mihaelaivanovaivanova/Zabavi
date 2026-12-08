import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { kitRepository } from "@/infrastructure/repositories/kitRepository";
import { defaultKitDetails } from "@/domain/kit/types";

beforeAll(async () => {
  await kitRepository.save({ ...defaultKitDetails("christmas-magic"), priceEur: 49.99 });
});

afterEach(() => {
  vi.resetModules();
  vi.doUnmock("@/config/site");
  vi.doUnmock("@/lib/adminSession");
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
    paymentMethod: "card_icard",
    quantity: 1,
    acceptedTerms: true,
    ...overrides,
  };
}

/** checkoutFeatureFlags.cardPaymentEnabled off, as it is for real visitors while iCard is still being verified live. */
async function mockCardPaymentFlagOff() {
  const actual = await vi.importActual<typeof import("@/config/site")>("@/config/site");
  vi.doMock("@/config/site", () => ({
    ...actual,
    checkoutFeatureFlags: { ...actual.checkoutFeatureFlags, cardPaymentEnabled: false },
  }));
}

describe("POST /api/checkout — card payment gate while checkoutFeatureFlags.cardPaymentEnabled is off", () => {
  it("rejects a card payment order from a visitor with no admin session", async () => {
    await mockCardPaymentFlagOff();
    vi.doMock("@/lib/adminSession", () => ({
      ADMIN_SESSION_COOKIE: "zabavi_admin_session",
      verifyAdminSessionToken: vi.fn().mockResolvedValue(false),
    }));
    const { POST } = await import("@/app/api/checkout/route");

    const response = await POST(checkoutRequest(baseBody()));

    expect(response.status).toBe(403);
    const body = await response.json();
    expect(body.success).toBe(false);
  });

  it("still allows a cash-on-delivery order from a visitor with no admin session", async () => {
    await mockCardPaymentFlagOff();
    vi.doMock("@/lib/adminSession", () => ({
      ADMIN_SESSION_COOKIE: "zabavi_admin_session",
      verifyAdminSessionToken: vi.fn().mockResolvedValue(false),
    }));
    const { POST } = await import("@/app/api/checkout/route");

    const response = await POST(checkoutRequest(baseBody({ paymentMethod: "cash_on_delivery" })));

    expect(response.status).toBe(200);
  });

  it("allows a card payment order through for a logged-in admin previewing it live", async () => {
    await mockCardPaymentFlagOff();
    vi.doMock("@/lib/adminSession", () => ({
      ADMIN_SESSION_COOKIE: "zabavi_admin_session",
      verifyAdminSessionToken: vi.fn().mockResolvedValue(true),
    }));
    const { POST } = await import("@/app/api/checkout/route");

    const response = await POST(checkoutRequest(baseBody()));

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.success).toBe(true);
  });
});
