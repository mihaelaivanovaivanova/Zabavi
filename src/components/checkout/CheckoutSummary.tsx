import { useState } from "react";
import { formatEur } from "@/lib/format";
import { product } from "@/config/site";
import type { DeliveryMethodId } from "@/domain/shipping/types";
import type { ShippingPrices } from "@/infrastructure/settings/shippingPricesService";

export interface AppliedDiscount {
  code: string;
  discountPercent: number;
}

export function CheckoutSummary({
  quantity,
  variantLabel,
  priceEur,
  deliveryMethod,
  isCashOnDelivery,
  shippingPrices,
  codFeeEur,
  isShippingKnown,
  appliedDiscount,
  onDiscountApplied,
  onDiscountRemoved,
}: {
  quantity: number;
  variantLabel?: string;
  priceEur: number | null;
  deliveryMethod: DeliveryMethodId;
  isCashOnDelivery: boolean;
  shippingPrices: ShippingPrices | null;
  codFeeEur: number;
  /** False on step 1, before the person has reached the delivery step — the shipping price depends on the method they haven't chosen yet, so it isn't shown or added to the total as "free". */
  isShippingKnown: boolean;
  /** Omit entirely to hide the promo-code input (e.g. before it's relevant to show). */
  appliedDiscount?: AppliedDiscount | null;
  onDiscountApplied?: (discount: AppliedDiscount) => void;
  onDiscountRemoved?: () => void;
}) {
  const [codeInput, setCodeInput] = useState("");
  const [isApplying, setIsApplying] = useState(false);
  const [codeError, setCodeError] = useState<string | null>(null);

  const subtotalEur = priceEur !== null ? priceEur * quantity : null;
  const shippingEur = shippingPrices?.[deliveryMethod] ?? 0;
  const resolvedCodFeeEur = isCashOnDelivery ? codFeeEur : 0;
  const discountEur =
    appliedDiscount && subtotalEur !== null ? Math.round(subtotalEur * (appliedDiscount.discountPercent / 100) * 100) / 100 : 0;
  const totalEur =
    subtotalEur !== null ? subtotalEur - discountEur + (isShippingKnown ? shippingEur : 0) + resolvedCodFeeEur : null;

  async function handleApplyCode(): Promise<void> {
    const code = codeInput.trim();
    if (code === "" || !onDiscountApplied) return;

    setIsApplying(true);
    setCodeError(null);
    try {
      const response = await fetch("/api/checkout/discount-code/validate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code }),
      });
      const data = await response.json();
      if (!response.ok) {
        setCodeError(data.message ?? "Този код е невалиден или е изтекъл.");
        return;
      }
      onDiscountApplied({ code: data.code, discountPercent: data.discountPercent });
      setCodeInput("");
    } catch {
      setCodeError("Нещо се обърка — опитай отново.");
    } finally {
      setIsApplying(false);
    }
  }

  function handleRemoveCode(): void {
    onDiscountRemoved?.();
    setCodeError(null);
  }

  return (
    <div className="rounded-2xl border border-lavender-200 bg-lavender-50 p-6">
      <h2 className="text-lg font-semibold text-ink-900">Обобщение на поръчката</h2>
      <dl className="mt-4 space-y-2 text-sm text-ink-800">
        <div className="flex justify-between">
          <dt>
            {product.name}
            {variantLabel ? <span className="block text-xs text-ink-700">{variantLabel}</span> : null}
          </dt>
          <dd>× {quantity}</dd>
        </div>
        <div className="flex justify-between border-t border-lavender-200 pt-2">
          <dt>Междинна сума</dt>
          <dd>{formatEur(subtotalEur)}</dd>
        </div>
        <div className="flex justify-between">
          <dt>Доставка</dt>
          <dd>
            {!isShippingKnown ? "Изчислява се на следващата стъпка" : shippingEur > 0 ? formatEur(shippingEur) : "Безплатна"}
          </dd>
        </div>
        {resolvedCodFeeEur > 0 ? (
          <div className="flex justify-between">
            <dt>Наложен платеж</dt>
            <dd>{formatEur(resolvedCodFeeEur)}</dd>
          </div>
        ) : null}
        <div className="flex justify-between">
          <dt>Отстъпка{appliedDiscount ? ` (${appliedDiscount.code})` : ""}</dt>
          <dd>{discountEur > 0 ? `−${formatEur(discountEur)}` : formatEur(0)}</dd>
        </div>

        {onDiscountApplied ? (
          <div className="border-t border-lavender-200 pt-2">
            {appliedDiscount ? (
              <div className="flex items-center justify-between text-sm">
                <span className="text-ink-800">
                  Приложен код <strong>{appliedDiscount.code}</strong> (−{appliedDiscount.discountPercent}%)
                </span>
                <button type="button" onClick={handleRemoveCode} className="text-xs font-semibold text-burgundy-700 underline">
                  Премахни
                </button>
              </div>
            ) : (
              <div className="flex gap-2">
                <input
                  type="text"
                  value={codeInput}
                  onChange={(event) => setCodeInput(event.target.value)}
                  placeholder="Промо код"
                  disabled={isApplying}
                  className="min-w-0 flex-1 rounded-lg border border-lavender-200 bg-paper-50 px-3 py-2 text-sm text-ink-900 placeholder:text-ink-700/60"
                />
                <button
                  type="button"
                  onClick={() => void handleApplyCode()}
                  disabled={isApplying || codeInput.trim() === ""}
                  className="shrink-0 rounded-lg bg-ink-900 px-3 py-2 text-sm font-semibold text-paper-50 disabled:opacity-50"
                >
                  {isApplying ? "Прилагане…" : "Приложи"}
                </button>
              </div>
            )}
            {codeError ? <p className="mt-1 text-xs text-burgundy-700">{codeError}</p> : null}
          </div>
        ) : null}

        <div className="flex justify-between border-t border-lavender-200 pt-2 font-semibold">
          <dt>Крайна сума</dt>
          <dd>{formatEur(totalEur)}</dd>
        </div>
      </dl>
    </div>
  );
}
