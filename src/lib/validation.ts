import { z } from "zod";
import { product } from "@/config/site";

const variantIds = product.variants.map((variant) => variant.id) as [string, ...string[]];

export const checkoutSchema = z
  .object({
    variantId: z.enum(variantIds),
    firstName: z.string().trim().min(2, "Въведи име.").max(60, "Името е твърде дълго."),
    lastName: z.string().trim().min(2, "Въведи фамилия.").max(60, "Фамилията е твърде дълга."),
    // The field itself collects just the national number without the trunk
    // "0" (the UI already shows a fixed "+359" prefix ahead of it), but a
    // pasted "0888…" or "+359888…" value is still accepted and normalized
    // below to the "0888…" shape everything downstream already expects.
    phone: z
      .string()
      .trim()
      .regex(/^(\+359|0)?[0-9]{8,9}$/, "Въведи валиден български телефонен номер (8, 9 или 7, последвано от 7 цифри).")
      .transform((value) => (/^[0-9]{8,9}$/.test(value) ? `0${value}` : value)),
    // Always required (not just for card payment): the order confirmation
    // email is the only confirmation a cash-on-delivery customer gets.
    email: z.string().trim().min(1, "Имейл е задължителен.").email("Въведи валиден имейл адрес."),
    address: z.string().trim().optional(),
    city: z.string().trim().optional(),
    postalCode: z.string().trim().optional(),
    deliveryMethod: z.enum(["box_now", "speedy_office", "speedy_locker", "courier"]),
    boxNowLockerId: z.string().trim().optional(),
    boxNowLockerAddressLine1: z.string().trim().optional(),
    boxNowLockerPostalCode: z.string().trim().optional(),
    speedyOfficeId: z.string().trim().optional(),
    speedyOfficeLabel: z.string().trim().optional(),
    speedyOfficeCity: z.string().trim().optional(),
    paymentMethod: z.enum(["card_icard", "cash_on_delivery"]),
    wantsInvoice: z.boolean().optional(),
    invoiceCompany: z.string().trim().optional(),
    invoiceVatNumber: z.string().trim().optional(),
    giftMessage: z.string().trim().max(300, "Личното послание е твърде дълго.").optional(),
    quantity: z.number().int().min(1, "Количеството трябва да е поне 1.").max(10, "Максимум 10 броя."),
    discountCode: z.string().trim().max(50).optional(),
    // One combined checkbox for all three documents — same requirement as
    // smisul.bg's per-document checkboxes (it gates order placement on
    // every currently-published legal document being accepted), just
    // consolidated into a single field since Zabavi's documents are static
    // pages, not an admin-managed, versioned set.
    acceptedTerms: z.boolean().optional(),
  })
  .superRefine((values, ctx) => {
    if (!values.acceptedTerms) {
      ctx.addIssue({
        code: "custom",
        path: ["acceptedTerms"],
        message: "Трябва да приемеш Общите условия, Политиката за поверителност и Правото на отказ, за да продължиш.",
      });
    }

    const hasOwnShippingAddress = values.deliveryMethod === "courier";

    // Shipping address, required whenever delivering straight to a street address.
    if (hasOwnShippingAddress) {
      if (!values.address || values.address.length < 5) {
        ctx.addIssue({ code: "custom", path: ["address"], message: "Въведи адрес за доставка." });
      }
      if (!values.city || values.city.length < 2) {
        ctx.addIssue({ code: "custom", path: ["city"], message: "Въведи населено място." });
      }
      if (!values.postalCode || !/^[0-9]{4}$/.test(values.postalCode)) {
        ctx.addIssue({ code: "custom", path: ["postalCode"], message: "Пощенският код трябва да е 4 цифри." });
      }
    }

    // Billing address, required whenever there's no shipping address to double
    // as one AND an invoice was requested — reuses the same three fields as
    // the block above, since a courier delivery's own shipping address
    // already covers both roles. card_icard does NOT require one of its own:
    // same as smisul.bg's checkout, iCard's billing fields are just derived
    // from whatever shipping address data already exists (see
    // icardApiProvider.ts's resolveBillingAddress) rather than collected
    // separately.
    const needsBillingAddress = !hasOwnShippingAddress && values.wantsInvoice;
    if (needsBillingAddress) {
      if (!values.address || values.address.length < 5) {
        ctx.addIssue({ code: "custom", path: ["address"], message: "Въведи адрес за фактуриране." });
      }
      if (!values.city || values.city.length < 2) {
        ctx.addIssue({ code: "custom", path: ["city"], message: "Въведи населено място." });
      }
      if (!values.postalCode || !/^[0-9]{4}$/.test(values.postalCode)) {
        ctx.addIssue({ code: "custom", path: ["postalCode"], message: "Пощенският код трябва да е 4 цифри." });
      }
    }

    if (values.wantsInvoice) {
      if (!values.invoiceCompany || values.invoiceCompany.trim().length < 2) {
        ctx.addIssue({ code: "custom", path: ["invoiceCompany"], message: "Въведи име на фирма." });
      }
      if (!values.invoiceVatNumber || values.invoiceVatNumber.trim().length < 3) {
        ctx.addIssue({ code: "custom", path: ["invoiceVatNumber"], message: "Въведи ДДС номер." });
      }
    }

    if (values.deliveryMethod === "box_now" && !values.boxNowLockerId) {
      ctx.addIssue({ code: "custom", path: ["boxNowLockerId"], message: "Избери автомат BOX NOW за доставка." });
    }

    if ((values.deliveryMethod === "speedy_office" || values.deliveryMethod === "speedy_locker") && !values.speedyOfficeId) {
      ctx.addIssue({
        code: "custom",
        path: ["speedyOfficeId"],
        message:
          values.deliveryMethod === "speedy_office" ? "Избери офис на Speedy за доставка." : "Избери автомат на Speedy за доставка.",
      });
    }

    // Cash on delivery is only offerable through Speedy (which meets the
    // customer in person to collect) — BOX NOW's locker network has no
    // courier at the door, same gating as smisul.bg's PaymentService.
    if (values.paymentMethod === "cash_on_delivery" && values.deliveryMethod === "box_now") {
      ctx.addIssue({ code: "custom", path: ["paymentMethod"], message: "Наложен платеж не е наличен за доставка с BOX NOW." });
    }
  });

export type CheckoutFormValues = z.infer<typeof checkoutSchema>;
