import { NextResponse } from "next/server";
import { z } from "zod";
import { discountCodeRepository } from "@/infrastructure/repositories/discountCodeRepository";

const dateOnly = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Невалидна дата.")
  .nullable();

export const discountCodeBodySchema = z
  .object({
    code: z.string().trim().min(1, "Кодът е задължителен.").max(50, "Кодът е твърде дълъг."),
    discountPercent: z.number().min(0.01, "Трябва да е поне 0.01%.").max(100, "Не може да надвишава 100%."),
    maxUses: z.number().int("Трябва да е цяло число.").min(1, "Трябва да е поне 1."),
    startsAt: dateOnly,
    expiresAt: dateOnly,
    isActive: z.boolean(),
  })
  .refine((data) => !data.startsAt || !data.expiresAt || data.expiresAt >= data.startsAt, {
    message: "Крайната дата трябва да е на или след началната.",
    path: ["expiresAt"],
  });

/** Gated by proxy.ts — only reachable with a valid admin session cookie. */
export async function GET() {
  const discountCodes = await discountCodeRepository.findAll();
  return NextResponse.json({ discountCodes });
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const parsed = discountCodeBodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Невалидни данни.", issues: parsed.error.flatten() }, { status: 400 });
  }

  // Case-insensitive uniqueness — redemption always compares via UPPER(code),
  // so "spring10" and "SPRING10" would otherwise both insert and become
  // ambiguous at checkout.
  if (await discountCodeRepository.findByCode(parsed.data.code)) {
    return NextResponse.json(
      { error: "Невалидни данни.", issues: { fieldErrors: { code: ["Вече съществува код с това име."] } } },
      { status: 400 },
    );
  }

  const created = await discountCodeRepository.create(parsed.data);
  return NextResponse.json({ discountCode: created }, { status: 201 });
}
