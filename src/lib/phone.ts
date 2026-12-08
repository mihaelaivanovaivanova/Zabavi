/**
 * Normalizes a Bulgarian mobile number to E.164 (`0...` → `+359...`) —
 * every carrier/payment integration that takes a phone number wants this
 * full international format (iCard's `MobileNumber`, BOX NOW's
 * `destination.contactNumber` — BOX NOW rejects anything else with its own
 * P405 "Invalid phone number"). Matches smisul.bg's
 * `ICardPaymentGateway::normalizePhone()`.
 */
export function normalizePhone(phone: string): string {
  let normalized = phone.replace(/[^\d+]/g, "").trim();
  if (normalized.startsWith("0")) {
    normalized = `+359${normalized.slice(1)}`;
  }
  if (normalized !== "" && !normalized.startsWith("+")) {
    normalized = `+${normalized}`;
  }
  return normalized;
}
