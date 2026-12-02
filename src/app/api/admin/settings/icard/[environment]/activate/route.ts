import { NextResponse } from "next/server";
import { activateICardEnvironment, getICardProfilesForAdmin } from "@/infrastructure/settings/icardSettingsService";
import type { ICardEnvironment } from "@/domain/settings/types";

function isICardEnvironment(value: string): value is ICardEnvironment {
  return value === "sandbox" || value === "production";
}

/** Gated by proxy.ts — only reachable with a valid admin session cookie. */
export async function POST(_request: Request, { params }: { params: Promise<{ environment: string }> }) {
  const { environment } = await params;
  if (!isICardEnvironment(environment)) {
    return NextResponse.json({ error: "Невалидна среда." }, { status: 404 });
  }

  await activateICardEnvironment(environment);
  return NextResponse.json({ data: await getICardProfilesForAdmin() });
}
