import { NextResponse, connection } from "next/server";
import { z } from "zod";
import {
  getIllustrationsSectionContentForAdmin,
  saveIllustrationsSectionContent,
} from "@/infrastructure/content/illustrationsSectionService";

const updateSchema = z.object({
  heading: z.string().trim().min(1, "Заглавието е задължително."),
  intro: z.string(),
});

/** Gated by proxy.ts — only reachable with a valid admin session cookie. */
export async function GET() {
  await connection();
  return NextResponse.json({ data: await getIllustrationsSectionContentForAdmin() });
}

export async function PUT(request: Request) {
  const body = await request.json().catch(() => null);
  const parsed = updateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Невалидни данни.", issues: parsed.error.flatten() }, { status: 400 });
  }

  await saveIllustrationsSectionContent(parsed.data);
  return NextResponse.json({ data: await getIllustrationsSectionContentForAdmin() });
}
