import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CheckoutForm } from "@/components/checkout/CheckoutForm";
import { CartProvider } from "@/lib/CartContext";
import { trackMetaPixelEvent, trackMetaPixelEventOnce } from "@/lib/metaPixel";

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(""),
}));

vi.mock("@/lib/metaPixel", () => ({ trackMetaPixelEvent: vi.fn(), trackMetaPixelEventOnce: vi.fn() }));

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

// Courier (the default delivery method while card payment is hidden) collects
// its own address, which doubles as the billing address — no separate
// billing section needed.
async function fillCourierAddress() {
  await selectFromSearchableSelect("Населено място", "гр. Варна (общ. Варна, обл. Варна)");
  fireEvent.input(screen.getByLabelText("Адрес за доставка"), { target: { value: "ул. Примерна 1" } });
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
    window.localStorage.setItem("zabavi-cart", JSON.stringify({ variantId: "calm-moments", quantity: 3 }));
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
    window.localStorage.setItem("zabavi-cart", JSON.stringify({ variantId: "calm-moments", quantity: 3 }));
    mockFetchForCheckout({ success: true });

    render(
      <CartProvider>
        <CheckoutForm />
      </CartProvider>,
    );

    await waitFor(() =>
      expect(trackMetaPixelEvent).toHaveBeenCalledWith(
        "InitiateCheckout",
        expect.objectContaining({ content_ids: ["calm-moments"], num_items: 3 }),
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
        <CheckoutForm />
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
    await waitFor(() => expect(screen.getByLabelText("Населено място")).toBeInTheDocument());
    await fillCourierAddress();

    fireEvent.click(screen.getByRole("button", { name: "Напред" }));
    await waitFor(() => expect(screen.getByText("Преглед на поръчката")).toBeInTheDocument());

    fireEvent.click(screen.getByRole("button", { name: "Завърши поръчката" }));

    await waitFor(() => expect(screen.getByText("Поръчката е получена")).toBeInTheDocument());
    expect(window.localStorage.getItem("zabavi-cart")).toBeNull();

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
        <CheckoutForm />
      </CartProvider>,
    );

    await waitFor(() => expect(screen.getByText("Магията на Коледа")).toBeInTheDocument());

    fireEvent.input(screen.getByPlaceholderText("Промо код"), { target: { value: "spring10" } });
    fireEvent.click(screen.getByRole("button", { name: "Приложи" }));
    await waitFor(() => expect(screen.getByText("Премахни")).toBeInTheDocument());

    fillStep1();
    fireEvent.click(screen.getByRole("button", { name: "Напред" }));
    await waitFor(() => expect(screen.getByLabelText("Населено място")).toBeInTheDocument());
    await fillCourierAddress();

    fireEvent.click(screen.getByRole("button", { name: "Напред" }));
    await waitFor(() => expect(screen.getByText("Преглед на поръчката")).toBeInTheDocument());

    fireEvent.click(screen.getByRole("button", { name: "Завърши поръчката" }));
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
        <CheckoutForm />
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
    await waitFor(() => expect(screen.getByLabelText("Населено място")).toBeInTheDocument());
    await fillCourierAddress();

    fireEvent.click(screen.getByRole("button", { name: "Напред" }));
    await waitFor(() => expect(screen.getByText("Преглед на поръчката")).toBeInTheDocument());

    fireEvent.click(screen.getByRole("button", { name: "Завърши поръчката" }));

    await waitFor(() => expect(screen.getByRole("alert")).toBeInTheDocument());
    expect(window.localStorage.getItem("zabavi-cart")).not.toBeNull();
  });
});
