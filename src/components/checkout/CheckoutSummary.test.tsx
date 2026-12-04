import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CheckoutSummary } from "@/components/checkout/CheckoutSummary";

const SHIPPING_PRICES = { box_now: 0, courier: 2.5, speedy_office: 0, speedy_locker: 0 };

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("CheckoutSummary", () => {
  it("doesn't show a shipping price or call it free before the delivery method is reached (step 1)", () => {
    render(
      <CheckoutSummary
        quantity={1}
        priceEur={44.99}
        deliveryMethod="box_now"
        isCashOnDelivery={false}
        shippingPrices={SHIPPING_PRICES}
        codFeeEur={0.5}
        isShippingKnown={false}
      />,
    );

    expect(screen.getByText("Изчислява се на следващата стъпка")).toBeInTheDocument();
    expect(screen.queryByText("Безплатна")).not.toBeInTheDocument();
    // Total excludes the not-yet-relevant shipping figure: subtotal and total
    // are the same figure here (no COD fee either), so it appears twice.
    expect(screen.getAllByText("44.99 €")).toHaveLength(2);
  });

  it("shows the real shipping price once the delivery method is known (step 2+)", () => {
    render(
      <CheckoutSummary
        quantity={1}
        priceEur={44.99}
        deliveryMethod="courier"
        isCashOnDelivery={false}
        shippingPrices={SHIPPING_PRICES}
        codFeeEur={0.5}
        isShippingKnown
      />,
    );

    expect(screen.getByText("2.50 €")).toBeInTheDocument();
    expect(screen.getByText("47.49 €")).toBeInTheDocument();
  });

  it("shows 'Безплатна' once the delivery method is known and its price is 0", () => {
    render(
      <CheckoutSummary
        quantity={1}
        priceEur={44.99}
        deliveryMethod="box_now"
        isCashOnDelivery={false}
        shippingPrices={SHIPPING_PRICES}
        codFeeEur={0.5}
        isShippingKnown
      />,
    );

    expect(screen.getByText("Безплатна")).toBeInTheDocument();
  });

  it("doesn't render the promo-code input when no handler is passed", () => {
    render(
      <CheckoutSummary
        quantity={1}
        priceEur={44.99}
        deliveryMethod="courier"
        isCashOnDelivery={false}
        shippingPrices={SHIPPING_PRICES}
        codFeeEur={0.5}
        isShippingKnown
      />,
    );

    expect(screen.queryByPlaceholderText("Промо код")).not.toBeInTheDocument();
  });

  it("applies a valid code and subtracts it from the total", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: true, json: async () => ({ code: "SPRING10", discountPercent: 10 }) }),
    );
    const onDiscountApplied = vi.fn();

    render(
      <CheckoutSummary
        quantity={1}
        priceEur={100}
        deliveryMethod="courier"
        isCashOnDelivery={false}
        shippingPrices={SHIPPING_PRICES}
        codFeeEur={0}
        isShippingKnown
        appliedDiscount={null}
        onDiscountApplied={onDiscountApplied}
        onDiscountRemoved={vi.fn()}
      />,
    );

    fireEvent.change(screen.getByPlaceholderText("Промо код"), { target: { value: "spring10" } });
    fireEvent.click(screen.getByRole("button", { name: "Приложи" }));

    await waitFor(() => expect(onDiscountApplied).toHaveBeenCalledWith({ code: "SPRING10", discountPercent: 10 }));
    expect(fetch).toHaveBeenCalledWith(
      "/api/checkout/discount-code/validate",
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("shows the server's error message for an invalid code, without applying anything", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: false, json: async () => ({ message: "Този код е невалиден или е изтекъл." }) }),
    );
    const onDiscountApplied = vi.fn();

    render(
      <CheckoutSummary
        quantity={1}
        priceEur={100}
        deliveryMethod="courier"
        isCashOnDelivery={false}
        shippingPrices={SHIPPING_PRICES}
        codFeeEur={0}
        isShippingKnown
        appliedDiscount={null}
        onDiscountApplied={onDiscountApplied}
        onDiscountRemoved={vi.fn()}
      />,
    );

    fireEvent.change(screen.getByPlaceholderText("Промо код"), { target: { value: "bad" } });
    fireEvent.click(screen.getByRole("button", { name: "Приложи" }));

    await waitFor(() => expect(screen.getByText("Този код е невалиден или е изтекъл.")).toBeInTheDocument());
    expect(onDiscountApplied).not.toHaveBeenCalled();
  });

  it("shows the applied discount row and total, and removing it calls onDiscountRemoved", () => {
    const onDiscountRemoved = vi.fn();
    render(
      <CheckoutSummary
        quantity={1}
        priceEur={100}
        deliveryMethod="courier"
        isCashOnDelivery={false}
        shippingPrices={SHIPPING_PRICES}
        codFeeEur={0}
        isShippingKnown
        appliedDiscount={{ code: "SPRING10", discountPercent: 10 }}
        onDiscountApplied={vi.fn()}
        onDiscountRemoved={onDiscountRemoved}
      />,
    );

    expect(screen.getByText("−10.00 €")).toBeInTheDocument();
    // subtotal 100 - discount 10 + shipping 2.5 = 92.50
    expect(screen.getByText("92.50 €")).toBeInTheDocument();

    fireEvent.click(screen.getByText("Премахни"));
    expect(onDiscountRemoved).toHaveBeenCalled();
  });
});
