"use client";

import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { StepIndicator } from "@/components/checkout/StepIndicator";
import { CustomerInfoStep } from "@/components/checkout/CustomerInfoStep";
import { DeliveryAndPaymentStep } from "@/components/checkout/DeliveryAndPaymentStep";
import { OrderReviewStep } from "@/components/checkout/OrderReviewStep";
import { ICardPaymentWidget } from "@/components/checkout/ICardPaymentWidget";
import { CheckoutSummary, type AppliedDiscount } from "@/components/checkout/CheckoutSummary";
import { checkoutSchema, type CheckoutFormValues } from "@/lib/validation";
import { checkoutFeatureFlags, product } from "@/config/site";
import { resolveVariant } from "@/domain/kit/types";
import { useCart } from "@/lib/CartContext";
import { useKits } from "@/lib/useKits";
import { trackMetaPixelEvent, trackMetaPixelEventOnce, usePixelReady } from "@/lib/metaPixel";
import { usePricing } from "@/lib/usePricing";
import { useSettlements } from "@/lib/useSettlements";
import { useBoxNowLockers } from "@/lib/useBoxNowLockers";
import { useSpeedyOffices } from "@/lib/useSpeedyOffices";

type WizardStep = 1 | 2 | 3 | 4;

type SubmitState =
  | { status: "idle" }
  | { status: "submitting" }
  | { status: "awaiting_card_payment"; orderId: string; widgetToken: string; modalJsUrl: string; shippingNotice: string }
  | {
      status: "success";
      orderId: string;
      paymentNotice: string;
      shippingNotice: string;
      paymentIsLive: boolean;
      shippingIsLive: boolean;
    }
  | { status: "error"; message: string };

const STEP_1_FIELDS = ["variantId", "firstName", "lastName", "phone", "email", "quantity", "giftMessage"] as const;
const STEP_2_FIELDS = [
  "deliveryMethod",
  "address",
  "city",
  "postalCode",
  "boxNowLockerId",
  "speedyOfficeId",
  "paymentMethod",
] as const;

export function CheckoutForm({
  cardPaymentPreviewEnabled = false,
  boxNowPreviewEnabled = false,
}: {
  cardPaymentPreviewEnabled?: boolean;
  boxNowPreviewEnabled?: boolean;
}) {
  // Real visitors only ever see checkoutFeatureFlags (both off while iCard
  // and BOX NOW are still being verified live); an admin session
  // additionally unlocks either just for that browser, to test without
  // exposing them publicly.
  const cardPaymentEnabled = checkoutFeatureFlags.cardPaymentEnabled || cardPaymentPreviewEnabled;
  const boxNowEnabled = checkoutFeatureFlags.boxNowEnabled || boxNowPreviewEnabled;
  const [step, setStep] = useState<WizardStep>(1);
  const [submitState, setSubmitState] = useState<SubmitState>({ status: "idle" });
  const [paymentOutcome, setPaymentOutcome] = useState<"error" | "cancelled" | null>(null);
  const [isRetryingPayment, setIsRetryingPayment] = useState(false);
  const [appliedDiscount, setAppliedDiscount] = useState<AppliedDiscount | null>(null);
  const { item: cartItem, isHydrated: isCartHydrated, clearCart } = useCart();
  const searchParams = useSearchParams();
  const requestedVariant = cartItem?.variantId ?? searchParams.get("variant");
  const defaultVariantId =
    product.variants.find((variant) => variant.id === requestedVariant)?.id ?? product.variants[0].id;
  const requestedQuantity = cartItem?.quantity ?? Number(searchParams.get("quantity"));
  const defaultQuantity =
    Number.isInteger(requestedQuantity) && requestedQuantity >= 1 && requestedQuantity <= 10 ? requestedQuantity : 1;

  const {
    register,
    handleSubmit,
    trigger,
    watch,
    setValue,
    formState: { errors },
  } = useForm<CheckoutFormValues>({
    resolver: zodResolver(checkoutSchema),
    defaultValues: {
      variantId: defaultVariantId,
      firstName: "",
      lastName: "",
      phone: "",
      email: "",
      address: "",
      city: "",
      postalCode: "",
      // box_now can't pair with cash on delivery (see handlePaymentMethodChange
      // in DeliveryAndPaymentStep), so it's only a valid default alongside
      // card payment.
      deliveryMethod: cardPaymentEnabled && boxNowEnabled ? "box_now" : "courier",
      boxNowLockerId: "",
      boxNowLockerAddressLine1: "",
      boxNowLockerPostalCode: "",
      speedyOfficeId: "",
      speedyOfficeLabel: "",
      speedyOfficeCity: "",
      paymentMethod: cardPaymentEnabled ? "card_icard" : "cash_on_delivery",
      wantsInvoice: false,
      invoiceCompany: "",
      invoiceVatNumber: "",
      giftMessage: "",
      quantity: defaultQuantity,
      acceptedTerms: false,
    },
  });

  const variantId = watch("variantId");
  const quantity = watch("quantity");
  const deliveryMethod = watch("deliveryMethod");
  const paymentMethod = watch("paymentMethod");
  const { kits, isLoading: areKitsLoading } = useKits();
  const pricing = usePricing();
  // Fired here, on mount of the whole wizard (step 1), rather than lazily
  // inside SpeedyOfficePicker/AddressFields/BoxNowLockerPicker (step 2) —
  // smisul.bg's own checkout starts these fetches the moment the checkout
  // page loads for the same reason: by the time someone has filled in their
  // name/phone/email and reached the delivery step, the ~5,300-row
  // settlement list (BOX NOW's own locations feed, and Speedy's nationwide
  // office/locker list) has had that whole stretch of time to arrive,
  // instead of only starting once the picker that needs it happens to
  // mount. All three hooks share a page-lifetime cache (see
  // useSettlements.ts/useBoxNowLockers.ts/useSpeedyOffices.ts), so this is
  // the only fetch.
  useSettlements();
  useBoxNowLockers();
  useSpeedyOffices();
  const activeKitPriceEur = kits.find((kit) => kit.variantId === variantId)?.priceEur ?? null;
  const resolvedVariants = product.variants.map((variant) =>
    resolveVariant(
      variant,
      kits.find((kit) => kit.variantId === variant.id),
    ),
  );

  // The cart hydrates from localStorage a tick after first render, so apply
  // its values once available in case they arrived too late for the form's
  // initial defaultValues above. `cartApplied` flips in the same batch as
  // these `setValue` calls, so anything waiting on it (see
  // `InitiateCheckout` below) is guaranteed to see the corrected
  // variantId/quantity by the render where it reads true — watching
  // `isCartHydrated` directly wouldn't give that guarantee, since its own
  // state update is batched together with `setItem`, a render *before*
  // `setValue` here has had any chance to run.
  const [cartApplied, setCartApplied] = useState(false);
  useEffect(() => {
    if (!isCartHydrated) return;
    if (cartItem) {
      const variant = product.variants.find((v) => v.id === cartItem.variantId)?.id ?? product.variants[0].id;
      setValue("variantId", variant);
      setValue("quantity", cartItem.quantity);
    }
    setCartApplied(true);
  }, [isCartHydrated, cartItem, setValue]);

  // Fired once, as soon as the checkout page's own price data, the cart's
  // localStorage-hydrated variant/quantity, AND the Pixel itself have all
  // settled — "beginning checkout" is a one-time thing per visit to this
  // page, not something to re-fire as the wizard's own fields change.
  // Waiting on kits/cart matters: either one can settle first depending on
  // network timing, and firing before `cartApplied` would report the wrong
  // variant/value. Waiting on `pixelReady` too matters separately: landing
  // directly on /checkout and granting marketing consent only after kits/
  // cart have already resolved used to mean trackMetaPixelEvent() silently
  // no-op'd (window.fbq didn't exist yet) while the ref below was already
  // marked "fired" — losing the event for good, since nothing made this
  // effect reconsider once the Pixel actually loaded. Listing `pixelReady`
  // as a dependency makes the effect retry the moment that happens; the ref
  // itself is only committed once trackMetaPixelEvent reports the event
  // actually reached fbq, so a retry when the Pixel isn't ready yet can't
  // falsely lock out the real attempt that follows it.
  const hasFiredInitiateCheckout = useRef(false);
  const pixelReady = usePixelReady();
  useEffect(() => {
    if (areKitsLoading || !cartApplied || hasFiredInitiateCheckout.current) return;
    const numItems = Number(quantity) || 1;
    const sent = trackMetaPixelEvent("InitiateCheckout", {
      content_ids: [variantId],
      value: activeKitPriceEur ? activeKitPriceEur * numItems : undefined,
      currency: "EUR",
      num_items: numItems,
    });
    if (sent) hasFiredInitiateCheckout.current = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intentionally captures whatever quantity/price/variant are current the moment kits/cart/pixel have settled, not a dependency to re-run on
  }, [areKitsLoading, cartApplied, pixelReady]);

  // Fired exactly once per order, however this component's state settles
  // into "success" (COD orders land here directly; iCard orders land here
  // after ICardPaymentWidget's onSuccess) — deduped by order ID, in case a
  // future change ever makes this screen reachable again via a reload.
  useEffect(() => {
    if (submitState.status !== "success") return;
    const numItems = Number(quantity) || 1;
    trackMetaPixelEventOnce(submitState.orderId, "Purchase", {
      content_ids: [variantId],
      value: activeKitPriceEur ? activeKitPriceEur * numItems : undefined,
      currency: "EUR",
      order_id: submitState.orderId,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only the transition into "success" matters; price/quantity are read from the order being confirmed, not re-tracked as live form state
  }, [submitState]);

  async function goToNextStep() {
    const fieldsToValidate = step === 1 ? STEP_1_FIELDS : STEP_2_FIELDS;
    const isValid = await trigger(fieldsToValidate);
    if (isValid) setStep((current) => (Math.min(current + 1, 3) as WizardStep));
  }

  function goToPreviousStep() {
    setStep((current) => (Math.max(current - 1, 1) as WizardStep));
  }

  function handleDiscountApplied(discount: AppliedDiscount) {
    setAppliedDiscount(discount);
    setValue("discountCode", discount.code);
  }

  function handleDiscountRemoved() {
    setAppliedDiscount(null);
    setValue("discountCode", undefined);
  }

  async function onSubmit(values: CheckoutFormValues) {
    setSubmitState({ status: "submitting" });
    try {
      const response = await fetch("/api/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(values),
      });
      const data = await response.json();

      if (!response.ok || !data.success) {
        setSubmitState({
          status: "error",
          message: "Моля, провери въведените данни и опитай отново.",
        });
        return;
      }

      if (data.paymentWidgetToken) {
        clearCart();
        setStep(4);
        setPaymentOutcome(null);
        setSubmitState({
          status: "awaiting_card_payment",
          orderId: data.orderId,
          widgetToken: data.paymentWidgetToken,
          modalJsUrl: data.paymentModalJsUrl,
          shippingNotice: data.shippingNotice,
        });
        return;
      }

      clearCart();
      setStep(4);
      setSubmitState({
        status: "success",
        orderId: data.orderId,
        paymentNotice: data.paymentNotice,
        shippingNotice: data.shippingNotice,
        paymentIsLive: Boolean(data.paymentIsLive),
        shippingIsLive: Boolean(data.shippingIsLive),
      });
    } catch {
      setSubmitState({ status: "error", message: "Нещо се обърка. Опитай отново." });
    }
  }

  /**
   * Re-opens the iCard modal for the SAME order instead of resubmitting the
   * form (which would place a brand-new order) — see
   * `/api/checkout/retry-payment`'s own doc comment for why: a new order per
   * retry would burn an already-redeemed single-use discount code again
   * with nothing to show for it, and leave the failed first attempt behind
   * as a confusing duplicate once the retry succeeds.
   */
  async function onRetryPayment() {
    if (submitState.status !== "awaiting_card_payment") return;
    setIsRetryingPayment(true);
    try {
      const response = await fetch("/api/checkout/retry-payment", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId: submitState.orderId }),
      });
      const data = await response.json();

      if (!response.ok || !data.success || !data.paymentWidgetToken) {
        setPaymentOutcome("error");
        return;
      }

      setPaymentOutcome(null);
      setSubmitState({
        status: "awaiting_card_payment",
        orderId: data.orderId,
        widgetToken: data.paymentWidgetToken,
        modalJsUrl: data.paymentModalJsUrl,
        shippingNotice: data.shippingNotice,
      });
    } catch {
      setPaymentOutcome("error");
    } finally {
      setIsRetryingPayment(false);
    }
  }

  if (submitState.status === "awaiting_card_payment") {
    if (paymentOutcome === "error" || paymentOutcome === "cancelled") {
      return (
        <div className="rounded-2xl border border-burgundy-300 bg-paper-50 p-8 text-center">
          <Badge tone="danger">Плащане</Badge>
          <h2 className="mt-4 text-2xl font-semibold text-ink-900">
            {paymentOutcome === "cancelled" ? "Плащането е отказано" : "Плащането не беше успешно"}
          </h2>
          <p className="mt-2 text-sm text-ink-700">Можеш да опиташ отново със същите данни за поръчката.</p>
          <Button type="button" className="mt-6" onClick={onRetryPayment} disabled={isRetryingPayment}>
            {isRetryingPayment ? "Зареждане…" : "Опитай отново"}
          </Button>
        </div>
      );
    }

    return (
      <div className="rounded-2xl border border-lavender-300 bg-paper-50 p-8">
        <Badge tone="neutral">Плащане</Badge>
        <h2 className="mt-4 text-2xl font-semibold text-ink-900">Завърши плащането</h2>
        <p className="mt-3 text-ink-800">{submitState.shippingNotice}</p>
        <div className="mt-6">
          <ICardPaymentWidget
            key={submitState.widgetToken}
            token={submitState.widgetToken}
            modalJsUrl={submitState.modalJsUrl}
            onSuccess={() => {
              const orderId = submitState.orderId;
              const shippingNotice = submitState.shippingNotice;
              setSubmitState({
                status: "success",
                orderId,
                shippingNotice,
                paymentNotice: "Плащането е прието — очаквай потвърждение по имейл веднага щом бъде обработено.",
                paymentIsLive: true,
                shippingIsLive: false,
              });
            }}
            onError={() => setPaymentOutcome("error")}
            onCancel={() => setPaymentOutcome("cancelled")}
          />
        </div>
        <p className="mt-4 text-xs text-ink-700">ID на поръчката: {submitState.orderId}</p>
      </div>
    );
  }

  if (submitState.status === "success") {
    const isAnyPartLive = submitState.paymentIsLive || submitState.shippingIsLive;
    return (
      <div className="rounded-2xl border border-sage-300 bg-sage-50 p-8 text-center">
        <Badge tone="neutral">Поръчка</Badge>
        <h2 className="mt-4 text-2xl font-semibold text-ink-900">
          {isAnyPartLive ? "Поръчката е приета" : "Поръчката е получена"}
        </h2>
        <p className="mt-2 text-sm text-ink-700">{submitState.shippingNotice}</p>
        <p className="mt-2 text-sm text-ink-700">{submitState.paymentNotice}</p>
        <p className="mt-4 text-xs text-ink-700">ID: {submitState.orderId}</p>
      </div>
    );
  }

  const variantLabel = resolvedVariants.find((variant) => variant.id === variantId)?.label;

  return (
    <form onSubmit={(event) => event.preventDefault()} className="grid gap-10 sm:grid-cols-[1fr_320px]">
      <div className="space-y-8">
        <StepIndicator currentStep={step} />

        {step === 1 ? (
          <CustomerInfoStep register={register} errors={errors} />
        ) : null}

        {step === 2 ? (
          <DeliveryAndPaymentStep
            register={register}
            errors={errors}
            watch={watch}
            setValue={setValue}
            codFeeEur={pricing.codFeeEur}
            shippingPrices={pricing.shippingPrices}
            cardPaymentEnabled={cardPaymentEnabled}
            boxNowEnabled={boxNowEnabled}
          />
        ) : null}

        {step === 3 ? (
          <OrderReviewStep values={watch()} variantLabel={variantLabel} register={register} errors={errors} />
        ) : null}

        {submitState.status === "error" ? (
          <p role="alert" className="text-sm text-burgundy-600">
            {submitState.message}
          </p>
        ) : null}

        <div className="flex items-center justify-between gap-4">
          {step > 1 ? (
            <Button type="button" variant="secondary" onClick={goToPreviousStep}>
              Назад
            </Button>
          ) : (
            <span />
          )}

          {step < 3 ? (
            <Button type="button" onClick={goToNextStep}>
              Напред
            </Button>
          ) : (
            <Button type="button" onClick={handleSubmit(onSubmit)} disabled={submitState.status === "submitting"}>
              {submitState.status === "submitting"
                ? "Изпращане…"
                : // card_icard doesn't complete the order yet — it only leads
                  // to the iCard payment step (see ICardPaymentWidget.tsx) —
                  // so the button should say so instead of claiming the order
                  // is already done.
                  watch("paymentMethod") === "card_icard"
                  ? "Плащане"
                  : "Завърши поръчката"}
            </Button>
          )}
        </div>
      </div>

      <div>
        <CheckoutSummary
          quantity={Number(quantity) || 1}
          variantLabel={variantLabel}
          priceEur={activeKitPriceEur}
          deliveryMethod={deliveryMethod}
          isCashOnDelivery={paymentMethod === "cash_on_delivery"}
          shippingPrices={pricing.shippingPrices}
          codFeeEur={pricing.codFeeEur}
          isShippingKnown={step >= 2}
          appliedDiscount={appliedDiscount}
          onDiscountApplied={handleDiscountApplied}
          onDiscountRemoved={handleDiscountRemoved}
        />
      </div>
    </form>
  );
}
