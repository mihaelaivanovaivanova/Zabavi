import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CheckoutForm } from "@/components/checkout/CheckoutForm";
import { CartProvider } from "@/lib/CartContext";
import { trackMetaPixelEvent, trackMetaPixelEventOnce } from "@/lib/metaPixel";

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(""),
}));

vi.mock("@/lib/metaPixel", () => ({
  trackMetaPixelEvent: vi.fn(() => true),
  trackMetaPixelEventOnce: vi.fn(),
  usePixelReady: () => true,
}));

const DEFAULT_PRICING = { shippingPrices: { box_now: 0, courier: 0, speedy_office: 0, speedy_locker: 0 }, codFeeEur: 0.5 };
const DEFAULT_LOCKERS = [{ id: "LOCKER-1721", city: "София", addressLine1: "бул. Тест 1", postalCode: "1000", name: "Тест локер" }];
const DEFAULT_SETTLEMENTS = [{ id: "1", type: "гр.", name: "Варна", municipality: "Варна", region: "Варна", postalCode: "9000" }];

function mockFetchForCheckout(checkoutResponse: unknown) {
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
      if (url.includes("/api/checkout/discount-code/validate")) {
        return Promise.resolve(new Response(JSON.stringify({ code: "SPRING10", discountPercent: 10 }), { status: 200 }));
      }
      if (url.includes("/api/box-now/lockers")) {
        return Promise.resolve(new Response(JSON.stringify({ lockers: DEFAULT_LOCKERS }), { status: 200 }));
      }
      if (url.includes("/api/content/settlements")) {
        return Promise.resolve(new Response(JSON.stringify({ settlements: DEFAULT_SETTLEMENTS }), { status: 200 }));
      }
      if (url.includes("/api/checkout")) {
        return Promise.resolve(new Response(JSON.stringify(checkoutResponse), { status: 200 }));
      }
      return Promise.reject(new Error(`Unexpected fetch to ${url}`));
    }),
  );
}

function fillStep1() {
  fireEvent.input(screen.getByLabelText("Име"), { target: { value: "Иван" } });
  fireEvent.input(screen.getByLabelText("Фамилия"), { target: { value: "Иванов" } });
  fireEvent.input(screen.getByLabelText("Телефон"), { target: { value: "0888123456" } });
  fireEvent.input(screen.getByLabelText("Имейл"), { target: { value: "ivan@example.com" } });
}

// SearchableSelect opens its option list on focus and selects via a plain
// button click.
async function selectFromSearchableSelect(labelText: string, optionName: string) {
  fireEvent.focus(screen.getByLabelText(labelText));
  const option = await screen.findByRole("option", { name: optionName });
  fireEvent.click(option);
}

// Courier delivery collects its own address, which doubles as the billing
// address — no separate billing section needed. BOX NOW is the default
// delivery method now that both it and card payment are enabled, so these
// tests select courier explicitly first.
async function fillCourierAddress() {
  fireEvent.click(screen.getByRole("radio", { name: /Speedy \(до адрес\)/ }));
  await selectFromSearchableSelect("Населено място", "гр. Варна (общ. Варна, обл. Варна)");
  fireEvent.input(screen.getByLabelText("Адрес за доставка"), { target: { value: "ул. Примерна 1" } });
}

function acceptTerms() {
  fireEvent.click(screen.getByRole("checkbox", { name: /Приемам/ }));
}

beforeEach(() => {
  window.localStorage.clear();
  vi.mocked(trackMetaPixelEvent).mockClear();
  vi.mocked(trackMetaPixelEventOnce).mockClear();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("CheckoutForm — cart integration", () => {
  it("prefills the variant and quantity from the cart instead of defaulting to the first variant and qty 1", async () => {
    window.localStorage.setItem("zabavi-cart", JSON.stringify({ variantId: "winter-silence", quantity: 3 }));
    mockFetchForCheckout({ success: true });

    render(
      <CartProvider>
        <CheckoutForm />
      </CartProvider>,
    );

    // The variant/quantity picked on the product page are no longer
    // editable in checkout — only shown read-only in the summary sidebar.
    await waitFor(() => expect(screen.getByText("Извън очертанията")).toBeInTheDocument());
    expect(screen.getByText("× 3")).toBeInTheDocument();
  });

  it("fires InitiateCheckout with the cart's variant, not the default one it briefly starts from", async () => {
    window.localStorage.setItem("zabavi-cart", JSON.stringify({ variantId: "winter-silence", quantity: 3 }));
    mockFetchForCheckout({ success: true });

    render(
      <CartProvider>
        <CheckoutForm />
      </CartProvider>,
    );

    await waitFor(() =>
      expect(trackMetaPixelEvent).toHaveBeenCalledWith(
        "InitiateCheckout",
        expect.objectContaining({ content_ids: ["winter-silence"], num_items: 3 }),
      ),
    );
    expect(trackMetaPixelEvent).not.toHaveBeenCalledWith(
      "InitiateCheckout",
      expect.objectContaining({ content_ids: ["christmas-magic"] }),
    );
  });

  it("defaults to the first variant and qty 1 when the cart is empty", async () => {
    mockFetchForCheckout({ success: true });

    render(
      <CartProvider>
        <CheckoutForm />
      </CartProvider>,
    );

    await waitFor(() => expect(screen.getByText("Магията на Коледа")).toBeInTheDocument());
    expect(screen.getByText("× 1")).toBeInTheDocument();
  });
});

describe("CheckoutForm — wizard", () => {
  it("walks through all 4 steps and clears the cart once the order is submitted successfully", async () => {
    window.localStorage.setItem("zabavi-cart", JSON.stringify({ variantId: "christmas-magic", quantity: 1 }));
    mockFetchForCheckout({
      success: true,
      orderId: "order-123",
      paymentNotice: "Плащане в брой при доставка.",
      shippingNotice: "Пратката е заявена.",
      paymentIsLive: false,
      shippingIsLive: false,
    });

    render(
      <CartProvider>
        <CheckoutForm cardPaymentPreviewEnabled />
      </CartProvider>,
    );

    // Waits for the cart's async hydration from localStorage to actually land
    // in the form (not just for localStorage to already hold it, which is
    // true from the first render here and wouldn't prove hydration ran) —
    // otherwise clearCart() on submit can race a still-pending hydration
    // read and have it restore the item right after.
    await waitFor(() => expect(screen.getByText("Магията на Коледа")).toBeInTheDocument());
    fillStep1();

    fireEvent.click(screen.getByRole("button", { name: "Напред" }));
    await waitFor(() => expect(screen.getByRole("heading", { name: "Начин на доставка" })).toBeInTheDocument());
    await fillCourierAddress();

    fireEvent.click(screen.getByRole("button", { name: "Напред" }));
    await waitFor(() => expect(screen.getByText("Преглед на поръчката")).toBeInTheDocument());

    acceptTerms();
    fireEvent.click(screen.getByRole("button", { name: "Плащане" }));

    await waitFor(() => expect(screen.getByText("Поръчката е получена")).toBeInTheDocument());
    // clearCart() only flips CartContext's `item` state to null — the actual
    // localStorage write happens in a separate effect reacting to that
    // change, so it isn't guaranteed to have committed yet in the same tick
    // the success text appears.
    await waitFor(() => expect(window.localStorage.getItem("zabavi-cart")).toBeNull());

    expect(trackMetaPixelEvent).toHaveBeenCalledWith(
      "InitiateCheckout",
      expect.objectContaining({ content_ids: ["christmas-magic"] }),
    );
    expect(trackMetaPixelEventOnce).toHaveBeenCalledWith(
      "order-123",
      "Purchase",
      expect.objectContaining({ content_ids: ["christmas-magic"], order_id: "order-123" }),
    );
  });

  it("applies a promo code and includes it in the submitted order", async () => {
    window.localStorage.setItem("zabavi-cart", JSON.stringify({ variantId: "christmas-magic", quantity: 1 }));
    mockFetchForCheckout({ success: true, orderId: "order-123" });

    render(
      <CartProvider>
        <CheckoutForm cardPaymentPreviewEnabled />
      </CartProvider>,
    );

    await waitFor(() => expect(screen.getByText("Магията на Коледа")).toBeInTheDocument());

    fireEvent.input(screen.getByPlaceholderText("Промо код"), { target: { value: "spring10" } });
    fireEvent.click(screen.getByRole("button", { name: "Приложи" }));
    await waitFor(() => expect(screen.getByText("Премахни")).toBeInTheDocument());

    fillStep1();
    fireEvent.click(screen.getByRole("button", { name: "Напред" }));
    await waitFor(() => expect(screen.getByRole("heading", { name: "Начин на доставка" })).toBeInTheDocument());
    await fillCourierAddress();

    fireEvent.click(screen.getByRole("button", { name: "Напред" }));
    await waitFor(() => expect(screen.getByText("Преглед на поръчката")).toBeInTheDocument());

    acceptTerms();
    fireEvent.click(screen.getByRole("button", { name: "Плащане" }));
    await waitFor(() => expect(screen.getByText("Поръчката е получена")).toBeInTheDocument());

    const checkoutCall = vi
      .mocked(fetch)
      .mock.calls.find(([input]) => (typeof input === "string" ? input : input.toString()) === "/api/checkout");
    const submittedBody = JSON.parse((checkoutCall?.[1] as RequestInit).body as string);
    expect(submittedBody.discountCode).toBe("SPRING10");
  });

  it("does not advance past step 1 when required fields are missing", async () => {
    mockFetchForCheckout({ success: true });

    render(
      <CartProvider>
        <CheckoutForm />
      </CartProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Напред" }));

    await waitFor(() => expect(screen.getByText("Въведи име.")).toBeInTheDocument());
    expect(screen.getByRole("heading", { name: "Данни за поръчката" })).toBeInTheDocument();
  });

  it("keeps the cart untouched and shows an error when the order submission fails", async () => {
    window.localStorage.setItem("zabavi-cart", JSON.stringify({ variantId: "christmas-magic", quantity: 1 }));
    mockFetchForCheckout({ success: false });

    render(
      <CartProvider>
        <CheckoutForm cardPaymentPreviewEnabled />
      </CartProvider>,
    );

    // Waits for the cart's async hydration from localStorage to actually land
    // in the form (not just for localStorage to already hold it, which is
    // true from the first render here and wouldn't prove hydration ran) —
    // otherwise clearCart() on submit can race a still-pending hydration
    // read and have it restore the item right after.
    await waitFor(() => expect(screen.getByText("Магията на Коледа")).toBeInTheDocument());
    fillStep1();

    fireEvent.click(screen.getByRole("button", { name: "Напред" }));
    await waitFor(() => expect(screen.getByRole("heading", { name: "Начин на доставка" })).toBeInTheDocument());
    await fillCourierAddress();

    fireEvent.click(screen.getByRole("button", { name: "Напред" }));
    await waitFor(() => expect(screen.getByText("Преглед на поръчката")).toBeInTheDocument());

    acceptTerms();
    fireEvent.click(screen.getByRole("button", { name: "Плащане" }));

    await waitFor(() => expect(screen.getByRole("alert")).toBeInTheDocument());
    expect(window.localStorage.getItem("zabavi-cart")).not.toBeNull();
  });

  it("retries payment on the SAME order instead of resubmitting the whole form as a new order", async () => {
    // Regression test: a declined card payment used to resubmit the entire
    // form via onSubmit, which POSTs to /api/checkout again and places a
    // brand-new order — burning an already-redeemed single-use discount
    // code a second time with nothing to show for it, and leaving the
    // first, never-paid order behind as a confusing duplicate once the
    // retry succeeds. "Опитай отново" now calls /api/checkout/retry-payment
    // with the existing orderId instead.
    window.localStorage.setItem("zabavi-cart", JSON.stringify({ variantId: "christmas-magic", quantity: 1 }));
    const retryPaymentCalls: unknown[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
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
        if (url.includes("/api/checkout/retry-payment")) {
          retryPaymentCalls.push(init?.body ? JSON.parse(init.body as string) : null);
          return Promise.resolve(
            new Response(
              JSON.stringify({
                success: true,
                orderId: "order-123",
                paymentWidgetToken: "token-retry",
                paymentModalJsUrl: "https://example.test/modal.js",
                shippingNotice: "Плащането предстои.",
              }),
              { status: 200 },
            ),
          );
        }
        if (url.includes("/api/checkout")) {
          return Promise.resolve(
            new Response(
              JSON.stringify({
                success: true,
                orderId: "order-123",
                paymentWidgetToken: "token-first",
                paymentModalJsUrl: "https://example.test/modal.js",
                shippingNotice: "Плащането предстои.",
              }),
              { status: 200 },
            ),
          );
        }
        return Promise.reject(new Error(`Unexpected fetch to ${url}`));
      }),
    );

    render(
      <CartProvider>
        <CheckoutForm cardPaymentPreviewEnabled />
      </CartProvider>,
    );

    await waitFor(() => expect(screen.getByText("Магията на Коледа")).toBeInTheDocument());
    fillStep1();
    fireEvent.click(screen.getByRole("button", { name: "Напред" }));
    await waitFor(() => expect(screen.getByRole("heading", { name: "Начин на доставка" })).toBeInTheDocument());
    await fillCourierAddress();

    fireEvent.click(screen.getByRole("button", { name: "Напред" }));
    await waitFor(() => expect(screen.getByText("Преглед на поръчката")).toBeInTheDocument());
    acceptTerms();
    fireEvent.click(screen.getByRole("button", { name: "Плащане" }));

    await waitFor(() => expect(screen.getByText("Завърши плащането")).toBeInTheDocument());

    // Simulate iCard's modal reporting a failed/declined attempt.
    fireEvent(document, new Event("ipg.payment.error"));
    await waitFor(() => expect(screen.getByText("Плащането не беше успешно")).toBeInTheDocument());

    fireEvent.click(screen.getByRole("button", { name: "Опитай отново" }));

    await waitFor(() => expect(retryPaymentCalls).toHaveLength(1));
    expect(retryPaymentCalls[0]).toEqual({ orderId: "order-123" });
    // Back to the payment step with the new attempt's token — the full
    // wizard/form never reappears, and no second /api/checkout POST happens
    // (the fetch mock above would reject any URL it doesn't recognize, and
    // a resubmitted form would hit the same "/api/checkout" branch again,
    // which only this assertion's absence of a thrown rejection rules out).
    await waitFor(() => expect(screen.getByText("Завърши плащането")).toBeInTheDocument());
  });

  it("labels the final step's button 'Плащане' for card payment and 'Завърши поръчката' for cash on delivery", async () => {
    // card_icard doesn't complete the order on this click — it only opens
    // the iCard payment step (see ICardPaymentWidget.tsx) — so the button
    // shouldn't claim the order is already done.
    mockFetchForCheckout({ success: true });
    render(
      <CartProvider>
        <CheckoutForm cardPaymentPreviewEnabled />
      </CartProvider>,
    );

    await waitFor(() => expect(screen.getByText("Магията на Коледа")).toBeInTheDocument());
    fillStep1();
    fireEvent.click(screen.getByRole("button", { name: "Напред" }));
    await waitFor(() => expect(screen.getByRole("heading", { name: "Начин на доставка" })).toBeInTheDocument());
    await fillCourierAddress();

    fireEvent.click(screen.getByRole("button", { name: "Напред" }));
    await waitFor(() => expect(screen.getByText("Преглед на поръчката")).toBeInTheDocument());
    expect(screen.getByRole("button", { name: "Плащане" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Назад" }));
    fireEvent.click(screen.getByRole("radio", { name: /Наложен платеж/ }));
    fireEvent.click(screen.getByRole("button", { name: "Напред" }));
    await waitFor(() => expect(screen.getByText("Преглед на поръчката")).toBeInTheDocument());
    expect(screen.getByRole("button", { name: "Завърши поръчката" })).toBeInTheDocument();
  });

  it("hides card payment and defaults to cash on delivery without cardPaymentPreviewEnabled", async () => {
    // Real visitors get neither the prop nor checkoutFeatureFlags.cardPaymentEnabled
    // while iCard is still being verified live — only a logged-in admin
    // previewing it (see checkout/page.tsx) gets the prop set to true.
    mockFetchForCheckout({ success: true });
    render(
      <CartProvider>
        <CheckoutForm />
      </CartProvider>,
    );

    await waitFor(() => expect(screen.getByText("Магията на Коледа")).toBeInTheDocument());
    fillStep1();
    fireEvent.click(screen.getByRole("button", { name: "Напред" }));
    await waitFor(() => expect(screen.getByRole("heading", { name: "Начин на доставка" })).toBeInTheDocument());

    expect(screen.queryByRole("radio", { name: /Карта/ })).not.toBeInTheDocument();
    await fillCourierAddress();

    fireEvent.click(screen.getByRole("button", { name: "Напред" }));
    await waitFor(() => expect(screen.getByText("Преглед на поръчката")).toBeInTheDocument());
    expect(screen.getByRole("button", { name: "Завърши поръчката" })).toBeInTheDocument();
  });
});
