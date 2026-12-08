import { randomBytes } from "node:crypto";
import { PaymentProviderError } from "@/domain/payment/types";
import type { ICardEnvironment, ICardEnvironmentSettings } from "@/domain/settings/types";
import { parseFormUrlEncodedFlat, signIcardFields, verifyIcardFields } from "@/infrastructure/payments/icard/icardSignature";
import { getICardSettings, isICardConfigured } from "@/infrastructure/settings/icardSettingsService";
import { normalizePhone } from "@/lib/phone";

/**
 * Low-level client for iCard's IPG API v4.5 ("IPG API BM ECommerce" manual),
 * ported from smisul.bg's `ICardPaymentGateway`. Every request is RSA-signed
 * and every response's signature is verified before it's trusted. Read from
 * the admin-editable, per-environment settings (see `icardSettingsService.ts`),
 * which itself falls back to env vars for local use without a database.
 */

async function readConfig(environment?: ICardEnvironment): Promise<ICardEnvironmentSettings | null> {
  if (!(await isICardConfigured(environment))) return null;
  return getICardSettings(environment);
}

export async function isICardApiConfigured(environment?: ICardEnvironment): Promise<boolean> {
  return isICardConfigured(environment);
}

export async function getICardPublicKey(environment?: ICardEnvironment): Promise<string | null> {
  const config = await readConfig(environment);
  return config?.icardPublicKey ?? null;
}

export async function getICardCallbackIps(environment?: ICardEnvironment): Promise<string[]> {
  const config = await readConfig(environment);
  return config?.callbackIps ?? [];
}

export async function getICardCurrencyNumeric(environment?: ICardEnvironment): Promise<string | null> {
  const config = await readConfig(environment);
  return config?.currencyNumeric ?? null;
}

/** ISO 3166-1 numeric country code for Bulgaria — the site is BG-only. */
const BULGARIA_NUMERIC_COUNTRY_CODE = "100";

function baseFields(ipgMethod: string, config: ICardEnvironmentSettings): Record<string, string> {
  return {
    IPGmethod: ipgMethod,
    KeyIndex: config.keyIndex,
    KeyIndexResp: config.keyIndexResp,
    IPGVersion: config.ipgVersion,
    Originator: config.originator,
    OutputFormat: "json",
    MID: config.mid,
  };
}

/**
 * Signs `fields` and POSTs them to iCard's IPG API, returning the parsed
 * response. Every server-to-server call (modal token creation, reversal,
 * refund) goes through this single path.
 */
async function callIcard(
  fields: Record<string, string>,
  config: ICardEnvironmentSettings,
): Promise<Record<string, unknown>> {
  const signed = { ...fields, Signature: signIcardFields(fields, config.privateKey) };
  const body = new URLSearchParams(signed).toString();

  const requestUrl = config.baseUrl.endsWith("/") ? config.baseUrl : `${config.baseUrl}/`;
  let response: Response;
  try {
    response = await fetch(requestUrl, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
      signal: AbortSignal.timeout(35_000),
    });
  } catch (error) {
    const reason =
      typeof error === "object" && error !== null && "name" in error && error.name === "TimeoutError"
        ? "заявката изтече (no response from iCard)"
        : String(error);
    throw new PaymentProviderError(`iCard request to ${config.baseUrl} failed: ${reason}`);
  }

  if (!response.ok) {
    throw new PaymentProviderError(
      `iCard ${fields.IPGmethod} failed with status ${response.status}: ${await response.text().catch(() => "")}`,
    );
  }

  const rawBody = await response.text();
  const parsed = parseIcardResponse(rawBody);

  if (!verifyResponseSignature(parsed, config.icardPublicKey)) {
    throw new PaymentProviderError("iCard response signature verification failed.");
  }

  const status = findField(parsed, "Status");
  if (status !== undefined && String(status) !== "0") {
    const message = findField(parsed, "StatusMsg") ?? findField(parsed, "Message") ?? "Unknown gateway error";
    const errors = parsed.Errors ?? parsed.errors;
    const errorsSuffix = errors !== undefined ? ` ${JSON.stringify(errors)}` : "";
    throw new PaymentProviderError(`iCard ${fields.IPGmethod} returned an error: ${status} ${message}${errorsSuffix}`);
  }

  return parsed;
}

function parseIcardResponse(body: string): Record<string, unknown> {
  try {
    const decoded: unknown = JSON.parse(body);
    if (decoded !== null && typeof decoded === "object" && !Array.isArray(decoded)) {
      return decoded as Record<string, unknown>;
    }
  } catch {
    // fall through to form-encoded parsing
  }
  return parseFormUrlEncodedFlat(body);
}

/**
 * Protocol 4.5 requires every response to be signed; an unsigned response
 * (no `Signature`/`signature` key at all) is accepted as-is, matching
 * `ICardPaymentGateway::verifyResponseSignature()`'s own leniency.
 */
function verifyResponseSignature(response: Record<string, unknown>, publicKey: string): boolean {
  const signatureKey = Object.keys(response).find((key) => key.toLowerCase() === "signature");
  if (!signatureKey) return true;

  const signature = response[signatureKey];
  if (typeof signature !== "string") return false;

  const withoutSignature = { ...response };
  delete withoutSignature[signatureKey];
  return verifyIcardFields(withoutSignature, signature, publicKey);
}

function findField(response: Record<string, unknown>, key: string): string | undefined {
  const matchKey = Object.keys(response).find((candidate) => candidate.toLowerCase() === key.toLowerCase());
  if (matchKey === undefined) return undefined;
  const value = response[matchKey];
  return value === null || value === undefined ? undefined : String(value);
}

export interface ModalSessionInput {
  orderId: string;
  orderNumber: string;
  amountEur: number;
  customerIp: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  billingCity: string;
  billingPostCode: string;
  billingAddressLine1: string;
}

export interface ModalSessionResult {
  token: string;
  modalJsUrl: string;
}

/**
 * IPGPaymentToken + ModalType=IPGPurchase — the back-end step that precedes
 * loading iCard's own hosted JS (modalJsUrl?token=...), which renders a
 * payment overlay directly on the checkout page. Field set ported 1:1 from
 * `ICardPaymentGateway::createModalSession()`.
 */
export async function createModalSession(
  input: ModalSessionInput,
  environment?: ICardEnvironment,
): Promise<ModalSessionResult> {
  const config = await readConfig(environment);
  if (!config) {
    throw new PaymentProviderError("iCard IPG API credentials are not configured.");
  }

  const amount = input.amountEur.toFixed(2);
  const addressLine = Buffer.from(input.billingAddressLine1.slice(0, 50), "utf8").toString("base64");

  const fields: Record<string, string> = {
    ...baseFields("IPGPaymentToken", config),
    ModalType: "IPGPurchase",
    BannerIndex: "1",
    Language: "BG",
    MIDName: config.midName,
    Amount: amount,
    Currency: config.currencyNumeric,
    CustomerIP: input.customerIp,
    OrderID: input.orderId,
    CustomerIdentifier: input.customerEmail,
    Email: input.customerEmail,
    URL_Notify: config.webhookUrl,
    Note: input.orderNumber,
    MobileNumber: normalizePhone(input.customerPhone),
    BillAddrCountry: BULGARIA_NUMERIC_COUNTRY_CODE,
    BillAddrCity: input.billingCity.slice(0, 50),
    BillAddrPostCode: input.billingPostCode.slice(0, 16),
    BillAddrLine1: addressLine,
    ShipAddrCountry: BULGARIA_NUMERIC_COUNTRY_CODE,
    ShipAddrCity: input.billingCity.slice(0, 50),
    ShipAddrPostCode: input.billingPostCode.slice(0, 16),
    ShipAddrLine1: addressLine,
  };

  const response = await callIcard(fields, config);
  const token = findField(response, "Token") ?? findField(response, "PaymentToken") ?? findField(response, "PaymentTokenID");
  if (!token) {
    throw new PaymentProviderError("iCard IPGPaymentToken response did not include a Token.");
  }

  return { token, modalJsUrl: config.modalJsUrl };
}

/**
 * iCard rejects any resubmission of an already-seen (MID, OrderID) pair with
 * "9019 Duplicated transaction" — including on follow-up calls like
 * Reversal/Refund, not just the original Purchase. `baseId` (the order's own
 * id/number) was already submitted once as the OrderID for the original
 * IPGPaymentToken call, so reusing it here would always be rejected; each
 * operation needs its own fresh OrderID. IPG_Trnref (iCard's own reference
 * for the original transaction) is what actually tells iCard which
 * transaction to act on. Ported from smisul.bg's
 * `ICardPaymentGateway::operationOrderId()`.
 */
function operationOrderId(baseId: string, suffix: "REV" | "RFD"): string {
  const safe = baseId.replace(/[^A-Za-z0-9-]/g, "") || "ZAB";
  const unique = Math.floor(Date.now() / 1000).toString(36) + randomBytes(3).toString("hex").slice(0, 6);
  return `${safe}-${suffix}-${unique}`.slice(0, 50);
}

export async function reverseIcardPayment(
  baseOrderId: string,
  gatewayTransactionReference: string,
  environment?: ICardEnvironment,
): Promise<Record<string, unknown>> {
  const config = await readConfig(environment);
  if (!config) {
    throw new PaymentProviderError("iCard IPG API credentials are not configured.");
  }

  return callIcard(
    {
      ...baseFields("IPGReversal", config),
      OrderID: operationOrderId(baseOrderId, "REV"),
      IPG_Trnref: gatewayTransactionReference,
    },
    config,
  );
}

export async function refundIcardPayment(
  baseOrderId: string,
  gatewayTransactionReference: string,
  amountEur: number,
  customerEmail: string,
  environment?: ICardEnvironment,
): Promise<Record<string, unknown>> {
  const config = await readConfig(environment);
  if (!config) {
    throw new PaymentProviderError("iCard IPG API credentials are not configured.");
  }

  return callIcard(
    {
      ...baseFields("IPGRefund", config),
      OrderID: operationOrderId(baseOrderId, "RFD"),
      IPG_Trnref: gatewayTransactionReference,
      Amount: amountEur.toFixed(2),
      Currency: config.currencyNumeric,
      Email: customerEmail,
    },
    config,
  );
}
