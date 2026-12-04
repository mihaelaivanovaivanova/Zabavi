/**
 * A customer-entered promo code redeemed at checkout for a percentage off
 * the subtotal — ported from smisul.bg's `DiscountCode` (NewFunnelLayout
 * branch). Deliberately separate from any product/category "sale" concept:
 * this is always a single code, typed in by the customer, redeemed at most
 * `maxUses` times total (not per-customer).
 */
export interface DiscountCode {
  id: string;
  /** Stored as typed; every lookup compares case-insensitively (see the repository). */
  code: string;
  discountPercent: number;
  maxUses: number;
  usedCount: number;
  /** Plain "YYYY-MM-DD" — active from the start of this day. `null` = no lower bound. */
  startsAt: string | null;
  /** Plain "YYYY-MM-DD" — active through the end of this day. `null` = no upper bound. */
  expiresAt: string | null;
  isActive: boolean;
  createdAt: string;
}

export type DiscountCodeDraft = Pick<
  DiscountCode,
  "code" | "discountPercent" | "maxUses" | "startsAt" | "expiresAt" | "isActive"
>;

/** Active, within its date window, and not yet exhausted — mirrors `DiscountCode::isRedeemable()`. */
export function isDiscountCodeRedeemable(discountCode: DiscountCode, now: Date = new Date()): boolean {
  if (!discountCode.isActive) return false;

  const today = now.toISOString().slice(0, 10);
  if (discountCode.startsAt !== null && today < discountCode.startsAt) return false;
  if (discountCode.expiresAt !== null && today > discountCode.expiresAt) return false;

  return discountCode.usedCount < discountCode.maxUses;
}
