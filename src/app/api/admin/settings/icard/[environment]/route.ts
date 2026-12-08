import { NextResponse } from "next/server";
import { z } from "zod";
import { getICardProfilesForAdmin, saveICardEnvironmentSettings } from "@/infrastructure/settings/icardSettingsService";
import { InvalidICardKeyError, normalizeICardKey } from "@/infrastructure/payments/icard/icardKeyNormalization";
import type { ICardEnvironment } from "@/domain/settings/types";

const updateSchema = z.object({
  enabled: z.boolean(),
  mid: z.string().trim().max(15),
  midName: z.string().trim().min(1, "Името на търговеца е задължително."),
  originator: z.string().trim(),
  keyIndex: z.string().trim(),
  keyIndexResp: z.string().trim(),
  ipgVersion: z.literal("4.5"),
  currencyNumeric: z.string().trim().length(3),
  baseUrl: z.string().url(),
  modalJsUrl: z.string().url(),
  walletJsUrl: z.string().url(),
  webhookUrl: z.string().url(),
  callbackIps: z.array(z.string()),
  applePayEnabled: z.boolean(),
  googlePayEnabled: z.boolean(),
  appleMerchantId: z.string().trim(),
  appleMerchantDomain: z.string().trim(),
  googleMerchantId: z.string().trim(),
  googleEnvironment: z.enum(["TEST", "PRODUCTION"]),
  privateKey: z.string().optional(),
  icardPublicKey: z.string().optional(),
});

function isICardEnvironment(value: string): value is ICardEnvironment {
  return value === "sandbox" || value === "production";
}

/** Gated by proxy.ts — only reachable with a valid admin session cookie. */
export async function PUT(request: Request, { params }: { params: Promise<{ environment: string }> }) {
  const { environment } = await params;
  if (!isICardEnvironment(environment)) {
    return NextResponse.json({ error: "Невалидна среда." }, { status: 404 });
  }

  const body = await request.json().catch(() => null);
  const parsed = updateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Невалидни данни.", issues: parsed.error.flatten() }, { status: 400 });
  }

  const values = { ...parsed.data };
  try {
    if (values.privateKey) {
      values.privateKey = normalizeICardKey(values.privateKey, "private");
    }
    if (values.icardPublicKey) {
      values.icardPublicKey = normalizeICardKey(values.icardPublicKey, "public");
    }
  } catch (error) {
    if (error instanceof InvalidICardKeyError) {
      return NextResponse.json({ error: error.message }, { status: 422 });
    }
    throw error;
  }

  await saveICardEnvironmentSettings(environment, values);
  return NextResponse.json({ data: await getICardProfilesForAdmin() });
}
