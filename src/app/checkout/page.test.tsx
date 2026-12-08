import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const getCookie = vi.fn();
vi.mock("next/headers", () => ({ cookies: () => Promise.resolve({ get: getCookie }) }));

const verifyAdminSessionToken = vi.fn();
vi.mock("@/lib/adminSession", () => ({
  ADMIN_SESSION_COOKIE: "zabavi_admin_session",
  verifyAdminSessionToken: (token: string | undefined) => verifyAdminSessionToken(token),
}));

vi.mock("@/components/checkout/CheckoutForm", () => ({
  CheckoutForm: ({ cardPaymentPreviewEnabled }: { cardPaymentPreviewEnabled?: boolean }) => (
    <div data-testid="checkout-form">{String(cardPaymentPreviewEnabled)}</div>
  ),
}));

afterEach(() => {
  vi.clearAllMocks();
});

describe("CheckoutFormWithAdminPreview", () => {
  it("does not unlock the card payment preview without a valid admin session", async () => {
    getCookie.mockReturnValue(undefined);
    verifyAdminSessionToken.mockResolvedValue(false);
    const { CheckoutFormWithAdminPreview } = await import("@/app/checkout/page");

    render(await CheckoutFormWithAdminPreview());

    expect(screen.getByTestId("checkout-form")).toHaveTextContent("false");
  });

  it("unlocks the card payment preview for a logged-in admin, so iCard can be tested live without exposing it publicly", async () => {
    getCookie.mockReturnValue({ value: "a-valid-admin-session-token" });
    verifyAdminSessionToken.mockResolvedValue(true);
    const { CheckoutFormWithAdminPreview } = await import("@/app/checkout/page");

    render(await CheckoutFormWithAdminPreview());

    expect(verifyAdminSessionToken).toHaveBeenCalledWith("a-valid-admin-session-token");
    expect(screen.getByTestId("checkout-form")).toHaveTextContent("true");
  });
});
