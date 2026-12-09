import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CheckoutForm } from "@/components/checkout/CheckoutForm";
import { CartProvider } from "@/lib/CartContext";
import { __dispatchPixelReadyForTests } from "@/lib/metaPixel";

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(""),
}));

// Deliberately NOT mocking "@/lib/metaPixel" here — this suite exercises the
// real trackMetaPixelEvent()/usePixelReady()/window.fbq integration (mocking
// only window.fbq itself, the way metaPixel.test.ts does) to catch races
// between when the Pixel actually becomes available and CheckoutForm's
// one-shot hasFiredInitiateCheckout guard tripping — see CheckoutForm.tsx's
// own InitiateCheckout effect and metaPixel.ts's trackMetaPixelEvent /
// usePixelReady.

const DEFAULT_PRICING = { shippingPrices: { box_now: 0, courier: 0, speedy_office: 0, speedy_locker: 0 }, codFeeEur: 0.5 };
const DEFAULT_LOCKERS = [{ id: "LOCKER-1721", city: "София", addressLine1: "бул. Тест 1", postalCode: "1000", name: "Тест локер" }];
const DEFAULT_SETTLEMENTS = [{ id: "1", type: "гр.", name: "Варна", municipality: "Варна", region: "Варна", postalCode: "9000" }];

function stubLocation(href: string) {
  const url = new URL(href);
  Object.defineProperty(window, "location", {
    value: { href: url.href, hostname: url.hostname, search: url.search, pathname: url.pathname },
    writable: true,
    configurable: true,
  });
}

function mockFetchForCheckout() {
  vi.stubGlobal(
    "fetch",
    vi.fn((input: RequestInfo | URL) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.includes("/api/kits")) {
        return Promise.resolve(new Response(JSON.stringify({ kits: [] }), { status: 200 }));
      }
      if (url.includes("/api/checkout/pricing")) {
        return Promise.resolve(new Response(JSON.stringify(DEFAULT_PRICING), { status: 200 }));
      }
      if (url.includes("/api/box-now/lockers")) {
        return Promise.resolve(new Response(JSON.stringify({ lockers: DEFAULT_LOCKERS }), { status: 200 }));
      }
      if (url.includes("/api/content/settlements")) {
        return Promise.resolve(new Response(JSON.stringify({ settlements: DEFAULT_SETTLEMENTS }), { status: 200 }));
      }
      return Promise.reject(new Error(`Unexpected fetch to ${url}`));
    }),
  );
}

function renderCheckout() {
  window.localStorage.setItem("zabavi-cart", JSON.stringify({ variantId: "christmas-magic", quantity: 1 }));
  mockFetchForCheckout();
  return render(
    <CartProvider>
      <CheckoutForm />
    </CartProvider>,
  );
}

beforeEach(() => {
  window.localStorage.clear();
  window.sessionStorage.clear();
  delete window.fbq;
  stubLocation("https://zabavi.bg/checkout");
});

afterEach(() => {
  vi.unstubAllGlobals();
  delete window.fbq;
});

describe("CheckoutForm — real Pixel timing (window.fbq, not a mocked metaPixel module)", () => {
  it("fires InitiateCheckout exactly once when the Pixel loads only AFTER kits/cart have already resolved — landing straight on /checkout and granting marketing consent there", async () => {
    renderCheckout();

    // kits + cart resolve (areKitsLoading -> false, cartApplied -> true)
    // while window.fbq still doesn't exist — nobody has granted marketing
    // consent yet.
    await waitFor(() => expect(screen.getByText("Магията на Коледа")).toBeInTheDocument());

    // Consent is granted only now — mirrors loadMetaPixel() finally running
    // and assigning window.fbq, then announcing it via the readiness event.
    const fbq = vi.fn();
    window.fbq = fbq;
    __dispatchPixelReadyForTests();

    await waitFor(() =>
      expect(fbq).toHaveBeenCalledWith(
        "track",
        "InitiateCheckout",
        expect.objectContaining({ content_ids: ["christmas-magic"] }),
      ),
    );
    expect(fbq).toHaveBeenCalledTimes(1);
  });

  it("fires InitiateCheckout exactly once when the Pixel is already loaded before CheckoutForm mounts — consent granted earlier (e.g. on the homepage), then a single navigation into checkout", async () => {
    const fbq = vi.fn();
    window.fbq = fbq;

    renderCheckout();

    await waitFor(() =>
      expect(fbq).toHaveBeenCalledWith(
        "track",
        "InitiateCheckout",
        expect.objectContaining({ content_ids: ["christmas-magic"] }),
      ),
    );
    expect(fbq).toHaveBeenCalledTimes(1);
  });

  it("never calls fbq when marketing consent is refused/absent for the whole visit", async () => {
    renderCheckout();

    await waitFor(() => expect(screen.getByText("Магията на Коледа")).toBeInTheDocument());

    // No consent ever granted — window.fbq never exists, no readiness event
    // ever fires. Give the effect a moment, then confirm there's nothing to
    // call: fbq was never set and the form didn't crash trying to use it.
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(window.fbq).toBeUndefined();
  });

  it("never calls fbq while test mode is active, even once the Pixel exists and announces readiness", async () => {
    stubLocation("https://zabavi.bg/checkout?zabavi_no_pixel=1");
    const fbq = vi.fn();
    window.fbq = fbq;

    renderCheckout();

    await waitFor(() => expect(screen.getByText("Магията на Коледа")).toBeInTheDocument());
    __dispatchPixelReadyForTests();
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(fbq).not.toHaveBeenCalledWith("track", "InitiateCheckout", expect.anything());
  });

  it("does not duplicate InitiateCheckout on an unrelated re-render after it has already fired", async () => {
    const fbq = vi.fn();
    window.fbq = fbq;

    renderCheckout();

    await waitFor(() =>
      expect(fbq).toHaveBeenCalledWith("track", "InitiateCheckout", expect.objectContaining({ content_ids: ["christmas-magic"] })),
    );
    expect(fbq).toHaveBeenCalledTimes(1);

    // Any unrelated state change re-renders CheckoutForm (e.g. editing a
    // step-1 field) without touching areKitsLoading/cartApplied/pixelReady.
    fireEvent.input(screen.getByLabelText("Име"), { target: { value: "Иван" } });
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(fbq).toHaveBeenCalledTimes(1);
  });
});
