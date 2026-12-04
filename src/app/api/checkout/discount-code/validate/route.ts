import { NextResponse } from "next/server";
import { z } from "zod";
import { findValidDiscountCode } from "@/infrastructure/discountCodes/discountCodeService";

const validateSchema = z.object({ code: z.string().trim().min(1).max(50) });

/**
 * Checkout-page "Приложи" button — preview only, never redeems the code
 * (see `discountCodeService.ts`'s `findValid` vs `redeem`). The actual,
 * authoritative check happens again inside `checkout/route.ts`, so a code
 * that validates here but gets spent by someone else in the meantime
 * simply fails to apply there, rather than anything breaking.
 */
export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const parsed = validateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ message: "Този код е невалиден или е изтекъл." }, { status: 422 });
  }

  const discountCode = await findValidDiscountCode(parsed.data.code);
  if (!discountCode) {
    return NextResponse.json({ message: "Този код е невалиден или е изтекъл." }, { status: 422 });
  }

  return NextResponse.json({ code: discountCode.code, discountPercent: discountCode.discountPercent });
}
