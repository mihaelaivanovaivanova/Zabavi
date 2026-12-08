import { NextResponse } from "next/server";
import { z } from "zod";
import { getPaymentProvider } from "@/infrastructure/payments/getPaymentProvider";
import { orderRepository } from "@/infrastructure/repositories/orderRepository";
import { transitionOrderStatus } from "@/domain/order/orderStatusService";
import { PaymentProviderError } from "@/domain/payment/types";

const CARD_AWAITING_PAYMENT_NOTICE =
  "Плащането предстои — пратката ще бъде заявена автоматично веднага щом плащането с карта бъде потвърдено.";

const bodySchema = z.object({ orderId: z.string().min(1) });

/**
 * Re-opens the iCard modal for an existing order's declined/abandoned card
 * attempt — never creates a new order. Same reason smisul.bg's own
 * `PaymentService::initiate()` lets a retry mint a fresh Payment on the
 * *same* Order rather than placing a new one: creating a whole new order
 * per retry would (a) burn a single-use discount code again with nothing to
 * show for it (it was already redeemed once, at the first attempt's order
 * placement) and (b) leave the first, never-paid attempt sitting in the
 * admin orders list forever as a confusing duplicate once the retry
 * succeeds. See icardApiProvider.ts's `generatePaymentAttemptId` for how the
 * OrderID sent to iCard stays unique across attempts despite the order
 * itself being reused.
 */
export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ success: false, error: "Невалидни данни." }, { status: 400 });
  }

  const order = await orderRepository.findById(parsed.data.orderId);
  if (!order) {
    return NextResponse.json({ success: false, error: "Поръчката не е намерена." }, { status: 404 });
  }
  if (order.paymentMethod !== "card_icard") {
    return NextResponse.json(
      { success: false, error: "Само плащания с карта (iCard) могат да бъдат повторени." },
      { status: 422 },
    );
  }
  if (order.status !== "awaiting_payment" && order.status !== "failed") {
    return NextResponse.json(
      { success: false, error: "Поръчката вече е обработена и не може да бъде повторена." },
      { status: 422 },
    );
  }

  const paymentProvider = await getPaymentProvider(order.paymentMethod);
  let paymentResult;
  try {
    paymentResult = await paymentProvider.createPayment(order);
  } catch (error) {
    if (error instanceof PaymentProviderError) {
      return NextResponse.json({ success: false, error: error.message }, { status: 502 });
    }
    throw error;
  }
  order.paymentStatus = paymentResult.status;

  // Mirrors smisul.bg's own ordering: the order is only moved back to
  // awaiting_payment once a new session actually got created — a failed
  // retry attempt leaves a "failed" order exactly "failed", not silently
  // flipped to "awaiting_payment" with nothing in flight to justify it.
  if (order.status === "failed") {
    await transitionOrderStatus(order, "awaiting_payment", "Нов опит за плащане с карта.");
  } else {
    await orderRepository.save(order);
  }

  return NextResponse.json({
    success: true,
    orderId: order.id,
    paymentIsLive: paymentResult.isLive,
    paymentNotice: paymentResult.notice,
    paymentWidgetToken: paymentResult.widgetToken,
    paymentModalJsUrl: paymentResult.modalJsUrl,
    shippingNotice: CARD_AWAITING_PAYMENT_NOTICE,
  });
}
