import { NextResponse } from "next/server";
import { discountCodeRepository } from "@/infrastructure/repositories/discountCodeRepository";
import { discountCodeBodySchema } from "@/app/api/admin/discount-codes/route";

/** Gated by proxy.ts — only reachable with a valid admin session cookie. */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const existing = await discountCodeRepository.findById(id);
  if (!existing) {
    return NextResponse.json({ error: "Промо кодът не е намерен." }, { status: 404 });
  }

  const body = await request.json().catch(() => null);
  const parsed = discountCodeBodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Невалидни данни.", issues: parsed.error.flatten() }, { status: 400 });
  }

  const other = await discountCodeRepository.findByCode(parsed.data.code);
  if (other && other.id !== id) {
    return NextResponse.json(
      { error: "Невалидни данни.", issues: { fieldErrors: { code: ["Вече съществува код с това име."] } } },
      { status: 400 },
    );
  }

  // Lowering maxUses below what's already been redeemed would make the code
  // permanently unredeemable with no visible reason — reject outright
  // instead of silently bricking an existing code.
  if (parsed.data.maxUses < existing.usedCount) {
    return NextResponse.json(
      {
        error: "Невалидни данни.",
        issues: {
          fieldErrors: {
            maxUses: [`Не може да е по-малко от ${existing.usedCount} — толкова пъти вече е използван кодът.`],
          },
        },
      },
      { status: 400 },
    );
  }

  const updated = await discountCodeRepository.update(id, parsed.data);
  return NextResponse.json({ discountCode: updated });
}

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await discountCodeRepository.delete(id);
  return NextResponse.json({ success: true });
}
