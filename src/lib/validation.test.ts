import { describe, expect, it } from "vitest";
import { checkoutSchema } from "@/lib/validation";

const validInput = {
  variantId: "christmas-magic",
  firstName: "Иван",
  lastName: "Иванов",
  phone: "0888123456",
  email: "ivan@example.com",
  address: "ул. Примерна 1",
  city: "София",
  postalCode: "1000",
  deliveryMethod: "courier" as const,
  paymentMethod: "cash_on_delivery" as const,
  giftMessage: "",
  quantity: 1,
  acceptedTerms: true,
};

describe("checkoutSchema", () => {
  it("accepts a valid Bulgarian checkout payload", () => {
    const result = checkoutSchema.safeParse(validInput);
    expect(result.success).toBe(true);
  });

  it("rejects an order placed without accepting the terms/privacy/returns checkbox", () => {
    const result = checkoutSchema.safeParse({ ...validInput, acceptedTerms: false });
    expect(result.success).toBe(false);
  });

  it("rejects a missing email even for cash on delivery (it's the only order confirmation a COD customer gets)", () => {
    const result = checkoutSchema.safeParse({ ...validInput, email: "" });
    expect(result.success).toBe(false);
  });

  it("rejects an invalid phone number", () => {
    const result = checkoutSchema.safeParse({ ...validInput, phone: "123" });
    expect(result.success).toBe(false);
  });

  it("accepts a phone number without the leading trunk 0 (the UI already shows a fixed +359 prefix) and normalizes it to the 0… shape", () => {
    const result = checkoutSchema.safeParse({ ...validInput, phone: "888123456" });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.phone).toBe("0888123456");
  });

  it("still accepts a pasted +359… phone number unchanged", () => {
    const result = checkoutSchema.safeParse({ ...validInput, phone: "+359888123456" });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.phone).toBe("+359888123456");
  });

  it("rejects a postal code that is not 4 digits", () => {
    const result = checkoutSchema.safeParse({ ...validInput, postalCode: "AB12" });
    expect(result.success).toBe(false);
  });

  it("rejects a quantity of 0", () => {
    const result = checkoutSchema.safeParse({ ...validInput, quantity: 0 });
    expect(result.success).toBe(false);
  });

  it("rejects an unknown delivery method", () => {
    const result = checkoutSchema.safeParse({ ...validInput, deliveryMethod: "drone" });
    expect(result.success).toBe(false);
  });

  it("rejects box_now delivery without a selected locker", () => {
    const result = checkoutSchema.safeParse({
      ...validInput,
      deliveryMethod: "box_now",
      address: undefined,
      city: undefined,
      postalCode: undefined,
    });
    expect(result.success).toBe(false);
  });

  it("accepts box_now delivery with a selected locker and no street address", () => {
    const result = checkoutSchema.safeParse({
      ...validInput,
      deliveryMethod: "box_now",
      // box_now has no courier to meet in person, so it can't pair with
      // cash_on_delivery (see the "rejects cash on delivery combined with
      // BOX NOW" test below) — card_icard is the only valid payment method,
      // which in turn requires an email and a billing address.
      paymentMethod: "card_icard",
      email: "ivan@example.com",
      boxNowLockerId: "LOCKER-42",
      boxNowLockerAddressLine1: "ул. Тест 5",
      boxNowLockerPostalCode: "1000",
    });
    expect(result.success).toBe(true);
  });

  it("rejects speedy_office/speedy_locker delivery without a selected office", () => {
    for (const deliveryMethod of ["speedy_office", "speedy_locker"] as const) {
      const result = checkoutSchema.safeParse({ ...validInput, deliveryMethod });
      expect(result.success).toBe(false);
    }
  });

  it("accepts speedy_office/speedy_locker delivery with a selected office", () => {
    for (const deliveryMethod of ["speedy_office", "speedy_locker"] as const) {
      const result = checkoutSchema.safeParse({
        ...validInput,
        deliveryMethod,
        speedyOfficeId: "4567",
        speedyOfficeLabel: "СОФИЯ ЦЕНТЪР",
        speedyOfficeCity: "София",
      });
      expect(result.success).toBe(true);
    }
  });

  it("rejects cash on delivery combined with BOX NOW (no courier meets the customer in person)", () => {
    const result = checkoutSchema.safeParse({
      ...validInput,
      deliveryMethod: "box_now",
      boxNowLockerId: "LOCKER-42",
      boxNowLockerAddressLine1: "ул. Тест 5",
      boxNowLockerPostalCode: "1000",
      paymentMethod: "cash_on_delivery",
    });
    expect(result.success).toBe(false);
  });

  it("rejects an invoice request without a company name and VAT number", () => {
    const result = checkoutSchema.safeParse({ ...validInput, wantsInvoice: true });
    expect(result.success).toBe(false);
  });

  it("accepts an invoice request for courier delivery using its own shipping address, with no extra billing fields", () => {
    const result = checkoutSchema.safeParse({
      ...validInput,
      wantsInvoice: true,
      invoiceCompany: "Тест ЕООД",
      invoiceVatNumber: "BG123456789",
    });
    expect(result.success).toBe(true);
  });

  it("requires a billing address for an invoice request on a delivery method with no shipping address of its own", () => {
    const result = checkoutSchema.safeParse({
      ...validInput,
      deliveryMethod: "box_now",
      paymentMethod: "card_icard",
      email: "ivan@example.com",
      boxNowLockerId: "LOCKER-42",
      boxNowLockerAddressLine1: "ул. Тест 5",
      boxNowLockerPostalCode: "1000",
      wantsInvoice: true,
      invoiceCompany: "Тест ЕООД",
      invoiceVatNumber: "BG123456789",
      address: undefined,
      city: undefined,
      postalCode: undefined,
    });
    expect(result.success).toBe(false);
  });

  it("requires a billing address for cash-on-delivery Speedy office/locker when an invoice is requested, even without card payment", () => {
    const result = checkoutSchema.safeParse({
      ...validInput,
      deliveryMethod: "speedy_office",
      paymentMethod: "cash_on_delivery",
      speedyOfficeId: "4567",
      speedyOfficeLabel: "СОФИЯ ЦЕНТЪР",
      speedyOfficeCity: "София",
      wantsInvoice: true,
      invoiceCompany: "Тест ЕООД",
      invoiceVatNumber: "BG123456789",
      address: undefined,
      city: undefined,
      postalCode: undefined,
    });
    expect(result.success).toBe(false);
  });
});
