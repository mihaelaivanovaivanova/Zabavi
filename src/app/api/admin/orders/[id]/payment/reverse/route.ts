import { NextResponse } from "next/server";
import { orderRepository } from "@/infrastructure/repositories/orderRepository";
import { PaymentOperationError, reverseICardPayment } from "@/infrastructure/payments/icard/icardPaymentOperations";
import { PaymentProviderError } from "@/domain/payment/types";

/** Gated by proxy.ts — only reachable with a valid admin session cookie. */
export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const order = await orderRepository.findById(id);
  if (!order) {
    return NextResponse.json({ error: "Поръчката не е намерена." }, { status: 404 });
  }

  try {
    await reverseICardPayment(order);
  } catch (error) {
    if (error instanceof PaymentOperationError) {
      return NextResponse.json({ error: error.message }, { status: 422 });
    }
    if (error instanceof PaymentProviderError) {
      return NextResponse.json({ error: error.message }, { status: 502 });
    }
    throw error;
  }

  return NextResponse.json({ data: order });
}
