import { NextResponse } from "next/server";
import { z } from "zod";
import { orderRepository } from "@/infrastructure/repositories/orderRepository";
import { PaymentOperationError, refundICardPayment } from "@/infrastructure/payments/icard/icardPaymentOperations";
import { PaymentProviderError } from "@/domain/payment/types";

const bodySchema = z.object({ amountEur: z.number().positive() });

/** Gated by proxy.ts — only reachable with a valid admin session cookie. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = await request.json().catch(() => null);
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Невалидна сума." }, { status: 400 });
  }

  const order = await orderRepository.findById(id);
  if (!order) {
    return NextResponse.json({ error: "Поръчката не е намерена." }, { status: 404 });
  }

  try {
    await refundICardPayment(order, parsed.data.amountEur);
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
