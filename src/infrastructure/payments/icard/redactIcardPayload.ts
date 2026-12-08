const REDACT_KEYS = new Set(["signature", "tokenizedcard", "cardtoken", "cvv", "cvc", "expmonth", "expyear", "expiry", "expiration"]);
const PAN_KEYS = new Set(["pan", "cardnumber"]);
const REDACTED = "[REDACTED]";

function maskPan(pan: string): string {
  const digits = pan.replace(/\D/g, "");
  if (digits.length < 4) return REDACTED;
  return "*".repeat(Math.max(4, digits.length - 4)) + digits.slice(-4);
}

/**
 * Strips card data (PAN, CVC/CVV, expiry, card/wallet tokens) out of an
 * iCard payload before it's persisted anywhere — webhook audit log and
 * reversal/refund transaction history alike. iCard's real callbacks include
 * a `CardData` object with this, so storing the raw payload unredacted would
 * put live card data at rest in the database. Ported from smisul.bg's
 * `PaymentService::redactSensitivePaymentData()`.
 */
export function redactIcardPayload(payload: unknown): unknown {
  if (Array.isArray(payload)) {
    return payload.map(redactIcardPayload);
  }
  if (typeof payload !== "object" || payload === null) {
    return payload;
  }

  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(payload)) {
    const normalized = key.toLowerCase();
    if (REDACT_KEYS.has(normalized)) {
      result[key] = REDACTED;
    } else if (PAN_KEYS.has(normalized) && (typeof value === "string" || typeof value === "number")) {
      result[key] = maskPan(String(value));
    } else if (typeof value === "object" && value !== null) {
      result[key] = redactIcardPayload(value);
    } else {
      result[key] = value;
    }
  }
  return result;
}
