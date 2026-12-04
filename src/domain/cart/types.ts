export interface CartLineItem {
  productSlug: string;
  variantId: string;
  quantity: number;
  giftMessage?: string;
}

export interface OrderTotals {
  subtotalEur: number | null;
  shippingEur: number | null;
  /** Flat surcharge applied only for cash-on-delivery orders — see `checkoutSettingsService.ts`. `0`/`null` otherwise, matching the other fields' null-while-unconfirmed shape. */
  codFeeEur: number | null;
  /** Amount knocked off `subtotalEur` by a redeemed promo code — see `discountCodeService.ts`. `0` when no code was applied or it wasn't valid. */
  discountEur: number | null;
  /** The code that produced `discountEur`, normalized to what was actually matched — `null` whenever `discountEur` is `0`. */
  discountCode: string | null;
  totalEur: number | null;
  /** false whenever any line item has no finalized price (e.g. priceEur is still TBD). */
  isPriceConfirmed: boolean;
}
