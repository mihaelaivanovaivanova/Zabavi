import { NextResponse, connection } from "next/server";
import { getICardProfilesForAdmin } from "@/infrastructure/settings/icardSettingsService";

/** Gated by proxy.ts — only reachable with a valid admin session cookie. */
export async function GET() {
  await connection();
  return NextResponse.json({ data: await getICardProfilesForAdmin() });
}
