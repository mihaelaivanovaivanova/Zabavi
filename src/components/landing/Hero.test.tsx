import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Hero } from "@/components/landing/Hero";
import { CartProvider, useCart } from "@/lib/CartContext";
import { trackMetaPixelEvent } from "@/lib/metaPixel";
import { SelectedVariantProvider } from "@/lib/SelectedVariantContext";

vi.mock("@/lib/metaPixel", () => ({ trackMetaPixelEvent: vi.fn() }));

/** Surfaces `isOpen` as text, standing in for the cart drawer actually opening. */
function CartOpenProbe() {
  const { isOpen } = useCart();
  return <span data-testid="cart-open-probe">{String(isOpen)}</span>;
}

// jsdom has no IntersectionObserver implementation; Hero only uses it to
// toggle the sticky buy bar, which isn't under test here.
class IntersectionObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}

beforeEach(() => {
  window.localStorage.clear();
  vi.stubGlobal("IntersectionObserver", IntersectionObserverStub);
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ kits: [] }), { status: 200 })));
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

function renderHero() {
  return render(
    <CartProvider>
      <SelectedVariantProvider defaultVariantId="christmas-magic">
        <Hero />
      </SelectedVariantProvider>
    </CartProvider>,
  );
}

describe("Hero — add to cart", () => {
  it("adds the active variant and quantity to the cart without navigating away", async () => {
    renderHero();

    fireEvent.click(screen.getByRole("button", { name: "Добави в количката" }));

    expect(window.location.pathname).toBe("/");
    await waitFor(() =>
      expect(JSON.parse(window.localStorage.getItem("zabavi-cart") ?? "{}")).toEqual({
        variantId: "christmas-magic",
        quantity: 1,
      }),
    );
  });

  it("shows a confirmation label that reverts after a couple of seconds", () => {
    vi.useFakeTimers();
    renderHero();

    fireEvent.click(screen.getByRole("button", { name: "Добави в количката" }));
    expect(screen.getByRole("button", { name: "Добавено ✓" })).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(screen.getByRole("button", { name: "Добави в количката" })).toBeInTheDocument();
  });

  it("adds whichever variant is currently selected", async () => {
    // "Извън очертанията" is hidden from the tab picker for now (see
    // visibleVariantIds), so selection is driven directly through
    // SelectedVariantProvider here instead of clicking its (absent) tab —
    // the underlying add-to-cart behavior for a non-default variant must
    // still work once that kit is shown again.
    render(
      <CartProvider>
        <SelectedVariantProvider defaultVariantId="calm-moments">
          <Hero />
        </SelectedVariantProvider>
      </CartProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Добави в количката" }));

    await waitFor(() =>
      expect(JSON.parse(window.localStorage.getItem("zabavi-cart") ?? "{}")).toMatchObject({
        variantId: "calm-moments",
      }),
    );
  });

  it("hides every variant tab except the ones listed in visibleVariantIds", () => {
    renderHero();

    expect(screen.getByRole("tab", { name: /Магията на Коледа/ })).toBeInTheDocument();
    expect(screen.queryByRole("tab", { name: /Извън очертанията/ })).not.toBeInTheDocument();
  });

  it("adds the quantity selected on the price card, not always 1", async () => {
    renderHero();

    fireEvent.click(screen.getByRole("button", { name: "Увеличи количеството" }));
    fireEvent.click(screen.getByRole("button", { name: "Добави в количката" }));

    await waitFor(() =>
      expect(JSON.parse(window.localStorage.getItem("zabavi-cart") ?? "{}")).toMatchObject({ quantity: 2 }),
    );
  });

  it("increases the cart quantity when the button is clicked again for the same variant", async () => {
    renderHero();

    fireEvent.click(screen.getByRole("button", { name: "Добави в количката" }));
    await waitFor(() =>
      expect(JSON.parse(window.localStorage.getItem("zabavi-cart") ?? "{}")).toMatchObject({ quantity: 1 }),
    );

    // The button shows a 2s "Добавено ✓" confirmation before reverting — wait
    // it out (real timers) so the second click lands on the real button again.
    await waitFor(
      () => expect(screen.getByRole("button", { name: "Добави в количката" })).toBeInTheDocument(),
      { timeout: 3000 },
    );

    fireEvent.click(screen.getByRole("button", { name: "Добави в количката" }));
    await waitFor(() =>
      expect(JSON.parse(window.localStorage.getItem("zabavi-cart") ?? "{}")).toMatchObject({ quantity: 2 }),
    );
  });

  it("opens the cart drawer once an item is added", () => {
    render(
      <CartProvider>
        <SelectedVariantProvider defaultVariantId="christmas-magic">
          <Hero />
        </SelectedVariantProvider>
        <CartOpenProbe />
      </CartProvider>,
    );

    expect(screen.getByTestId("cart-open-probe")).toHaveTextContent("false");
    fireEvent.click(screen.getByRole("button", { name: "Добави в количката" }));
    expect(screen.getByTestId("cart-open-probe")).toHaveTextContent("true");
  });
});

describe("Hero — Meta Pixel events", () => {
  beforeEach(() => {
    vi.mocked(trackMetaPixelEvent).mockClear();
  });

  it("fires ViewContent once the kit price has finished loading", async () => {
    renderHero();

    await waitFor(() =>
      expect(trackMetaPixelEvent).toHaveBeenCalledWith(
        "ViewContent",
        expect.objectContaining({ content_ids: ["christmas-magic"], currency: "EUR" }),
      ),
    );
  });

  it("fires AddToCart with the selected quantity when the button is clicked", () => {
    renderHero();

    fireEvent.click(screen.getByRole("button", { name: "Добави в количката" }));

    expect(trackMetaPixelEvent).toHaveBeenCalledWith(
      "AddToCart",
      expect.objectContaining({ content_ids: ["christmas-magic"], currency: "EUR" }),
    );
  });
});
