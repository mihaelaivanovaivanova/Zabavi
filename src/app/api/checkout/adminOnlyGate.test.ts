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

function mockFeatureFlags(overrides: { cardPaymentEnabled?: boolean; boxNowEnabled?: boolean }) {
  return async () => {
    const actual = await vi.importActual<typeof import("@/config/site")>("@/config/site");
    vi.doMock("@/config/site", () => ({
      ...actual,
      checkoutFeatureFlags: { ...actual.checkoutFeatureFlags, ...overrides },
    }));
  };
}

function mockAdminSession(isAdmin: boolean) {
  vi.doMock("@/lib/adminSession", () => ({
    ADMIN_SESSION_COOKIE: "zabavi_admin_session",
    verifyAdminSessionToken: vi.fn().mockResolvedValue(isAdmin),
  }));
}

describe("POST /api/checkout — card payment gate while checkoutFeatureFlags.cardPaymentEnabled is off", () => {
  it("rejects a card payment order from a visitor with no admin session", async () => {
    await mockFeatureFlags({ cardPaymentEnabled: false })();
    mockAdminSession(false);
    const { POST } = await import("@/app/api/checkout/route");

    const response = await POST(checkoutRequest(baseBody()));

    expect(response.status).toBe(403);
    const body = await response.json();
    expect(body.success).toBe(false);
  });

  it("still allows a cash-on-delivery order from a visitor with no admin session", async () => {
    await mockFeatureFlags({ cardPaymentEnabled: false })();
    mockAdminSession(false);
    const { POST } = await import("@/app/api/checkout/route");

    const response = await POST(checkoutRequest(baseBody({ paymentMethod: "cash_on_delivery" })));

    expect(response.status).toBe(200);
  });

  it("allows a card payment order through for a logged-in admin previewing it live", async () => {
    await mockFeatureFlags({ cardPaymentEnabled: false })();
    mockAdminSession(true);
    const { POST } = await import("@/app/api/checkout/route");

    const response = await POST(checkoutRequest(baseBody()));

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.success).toBe(true);
  });
});

describe("POST /api/checkout — BOX NOW gate while checkoutFeatureFlags.boxNowEnabled is off", () => {
  function boxNowBody(overrides: Record<string, unknown> = {}) {
    return baseBody({
      paymentMethod: "card_icard",
      deliveryMethod: "box_now",
      boxNowLockerId: "LOCKER-1",
      boxNowLockerAddressLine1: "бул. Тест 1, Варна",
      boxNowLockerPostalCode: "9000",
      ...overrides,
    });
  }

  it("rejects a BOX NOW order from a visitor with no admin session", async () => {
    await mockFeatureFlags({ cardPaymentEnabled: true, boxNowEnabled: false })();
    mockAdminSession(false);
    const { POST } = await import("@/app/api/checkout/route");

    const response = await POST(checkoutRequest(boxNowBody()));

    expect(response.status).toBe(403);
    const body = await response.json();
    expect(body.success).toBe(false);
  });

  it("still allows a courier order from a visitor with no admin session", async () => {
    await mockFeatureFlags({ cardPaymentEnabled: true, boxNowEnabled: false })();
    mockAdminSession(false);
    const { POST } = await import("@/app/api/checkout/route");

    const response = await POST(checkoutRequest(baseBody({ deliveryMethod: "courier" })));

    expect(response.status).toBe(200);
  });

  it("allows a BOX NOW order through for a logged-in admin previewing it live", async () => {
    await mockFeatureFlags({ cardPaymentEnabled: true, boxNowEnabled: false })();
    mockAdminSession(true);
    const { POST } = await import("@/app/api/checkout/route");

    const response = await POST(checkoutRequest(boxNowBody()));

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.success).toBe(true);
  });
});
