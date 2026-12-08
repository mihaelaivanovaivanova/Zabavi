import { calculateTotals } from "@/domain/cart/calculateTotals";
import { checkoutFeatureFlags } from "@/config/site";
import type { OrderDraft } from "@/domain/order/types";
import { ShippingProviderError, type ShipmentCreationResult, type ShippingProvider } from "@/domain/shipping/types";
import { createBoxNowDeliveryRequest } from "@/infrastructure/shipping/boxNowApiClient";

/**
 * Real BOX NOW Partner API integration (`POST /api/v1/delivery-requests`).
 * `getShippingProvider` only returns this once OAUTH credentials are set —
 * see `boxNowApiClient.ts`.
 */
export class BoxNowApiProvider implements ShippingProvider {
  readonly method = "box_now" as const;

  async createShipment(order: OrderDraft): Promise<ShipmentCreationResult> {
    if (order.shippingDetails.method !== "box_now") {
      throw new ShippingProviderError("BoxNowApiProvider called with a non-BOX NOW shipping method.");
    }

    // Only used for the TBD-price guard below — the invoice/collection
    // amounts always come from `order.totalEur` (the snapshot the customer
    // already saw/agreed to at checkout), never a value recomputed here. See
    // speedyApiProvider.ts's own copy of this comment for why recomputing
    // used to (and, for a discount code, still would) go stale.
    const totals = await calculateTotals(order.items, {
      paymentMethod: order.paymentMethod,
      deliveryMethod: order.shippingDetails.method,
      includeCodFee: checkoutFeatureFlags.codFeeEnabled,
    });
    if (!totals.isPriceConfirmed || totals.totalEur === null) {
      throw new ShippingProviderError(
        "Истинска BOX NOW пратка не може да бъде създадена без зададена истинска цена на продукта (priceEur е TBD).",
      );
    }

    const result = await createBoxNowDeliveryRequest({
      orderNumber: order.id,
      invoiceValueEur: order.totalEur ?? 0,
      paymentMode: order.paymentMethod === "cash_on_delivery" ? "cod" : "prepaid",
      amountToBeCollectedEur: order.paymentMethod === "cash_on_delivery" ? (order.totalEur ?? 0) : 0,
      destinationLockerId: order.shippingDetails.lockerId,
      customerName: order.customer.fullName,
      customerPhone: order.customer.phone,
      customerEmail: order.customer.email,
    });

    // Same as smisul.bg's BoxNowShippingProvider::createShipment(), which
    // stores `parcels.0.id` as the shipment's trackingNumber — BOX NOW's own
    // top-level `referenceNumber` is never used for tracking, is not what
    // GET /parcels?parcelId=... (trackBoxNowParcel) or the label/cancel
    // endpoints expect, and isn't returned at all by the order-number-lookup
    // recovery path in boxNowApiClient.ts.
    const trackingNumber = result.parcelIds[0];
    return {
      isLive: true,
      notice: `Пратка №${trackingNumber} е заявена към BOX NOW автомат ${order.shippingDetails.lockerId}.`,
      referenceNumber: trackingNumber,
      parcelIds: result.parcelIds,
    };
  }
}
