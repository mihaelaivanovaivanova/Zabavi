import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useForm } from "react-hook-form";
import { DeliveryAndPaymentStep } from "@/components/checkout/DeliveryAndPaymentStep";
import type { CheckoutFormValues } from "@/lib/validation";

const DEFAULT_VALUES = {
  deliveryMethod: "courier",
  paymentMethod: "cash_on_delivery",
  boxNowLockerId: "",
  boxNowLockerAddressLine1: "",
  boxNowLockerPostalCode: "",
  speedyOfficeId: "",
  speedyOfficeLabel: "",
  speedyOfficeCity: "",
  address: "",
  city: "",
  postalCode: "",
  wantsInvoice: false,
} as CheckoutFormValues;

function Harness({
  initial = DEFAULT_VALUES,
  cardPaymentEnabled = true,
  boxNowEnabled = true,
}: {
  initial?: Partial<CheckoutFormValues>;
  cardPaymentEnabled?: boolean;
  boxNowEnabled?: boolean;
}) {
  const { register, formState, watch, setValue } = useForm<CheckoutFormValues>({
    defaultValues: { ...DEFAULT_VALUES, ...initial },
  });
  return (
    <DeliveryAndPaymentStep
      register={register}
      errors={formState.errors}
      watch={watch}
      setValue={setValue}
      codFeeEur={0.5}
      shippingPrices={{ box_now: 0, courier: 0, speedy_office: 0, speedy_locker: 0 }}
      cardPaymentEnabled={cardPaymentEnabled}
      boxNowEnabled={boxNowEnabled}
    />
  );
}

beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(new Response(JSON.stringify({ lockers: [], settlements: [], offices: [] }), { status: 200 })),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("DeliveryAndPaymentStep", () => {
  it("shows the payment method section before the delivery method section", () => {
    render(<Harness />);

    const headings = screen.getAllByRole("heading", { level: 2 }).map((heading) => heading.textContent);
    expect(headings.indexOf("Начин на плащане")).toBeLessThan(headings.indexOf("Начин на доставка"));
  });

  it("shows BOX NOW in the delivery method list while boxNowEnabled is on", () => {
    render(<Harness />);

    expect(screen.getByRole("radio", { name: /BOX NOW/ })).toBeInTheDocument();
  });

  it("disables BOX NOW while cash on delivery is the selected payment method", () => {
    render(<Harness />);

    expect(screen.getByRole("radio", { name: /BOX NOW/ })).toBeDisabled();
    expect(screen.getByText("Не е наличен при наложен платеж.")).toBeInTheDocument();
  });

  it("enables BOX NOW once card payment is the selected payment method", () => {
    render(<Harness initial={{ paymentMethod: "card_icard" }} />);

    expect(screen.getByRole("radio", { name: /BOX NOW/ })).not.toBeDisabled();
  });

  it("does not disable the cash-on-delivery payment option regardless of the current delivery method", () => {
    render(<Harness initial={{ deliveryMethod: "speedy_office" }} />);

    expect(screen.getByRole("radio", { name: /Наложен платеж/ })).not.toBeDisabled();
  });

  it("does not show the invoice company/VAT fields until 'Искам фактура' is checked", () => {
    render(<Harness />);

    expect(screen.queryByLabelText("Фирма")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("checkbox", { name: /Искам фактура/ }));
    expect(screen.getByLabelText("Фирма")).toBeInTheDocument();
    expect(screen.getByLabelText("ДДС номер")).toBeInTheDocument();
  });

  it("shows no separate billing address section for courier delivery, even with an invoice requested", () => {
    render(<Harness initial={{ deliveryMethod: "courier" }} />);

    fireEvent.click(screen.getByRole("checkbox", { name: /Искам фактура/ }));

    expect(screen.queryByRole("heading", { name: "Адрес за фактуриране" })).not.toBeInTheDocument();
  });

  it("shows a billing address section for a non-courier delivery once an invoice is requested", () => {
    render(<Harness initial={{ deliveryMethod: "speedy_office" }} />);

    expect(screen.queryByRole("heading", { name: "Адрес за фактуриране" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("checkbox", { name: /Искам фактура/ }));
    expect(screen.getByRole("heading", { name: "Адрес за фактуриране" })).toBeInTheDocument();
  });

  it("does not show a billing address section just because card payment is selected, without the invoice checkbox", () => {
    // Same as smisul.bg's checkout: card_icard doesn't need a dedicated
    // billing address of its own — iCard derives its billing fields from
    // shippingDetails instead (see icardApiProvider.ts's resolveBillingAddress).
    render(<Harness initial={{ deliveryMethod: "speedy_office", paymentMethod: "card_icard" }} />);

    expect(screen.queryByRole("heading", { name: "Адрес за фактуриране" })).not.toBeInTheDocument();
  });

  it("shows both the card and cash-on-delivery payment options while cardPaymentEnabled is on", () => {
    render(<Harness />);

    expect(screen.getByRole("radio", { name: /Карта/ })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: /Наложен платеж/ })).toBeInTheDocument();
  });

  it("hides the card payment option while cardPaymentEnabled is off", () => {
    render(<Harness cardPaymentEnabled={false} />);

    expect(screen.queryByRole("radio", { name: /Карта/ })).not.toBeInTheDocument();
    expect(screen.getByRole("radio", { name: /Наложен платеж/ })).toBeInTheDocument();
  });

  it("hides the BOX NOW delivery option while boxNowEnabled is off", () => {
    render(<Harness boxNowEnabled={false} />);

    expect(screen.queryByRole("radio", { name: /BOX NOW/ })).not.toBeInTheDocument();
    expect(screen.getByRole("radio", { name: /Speedy \(до адрес\)/ })).toBeInTheDocument();
  });
});
