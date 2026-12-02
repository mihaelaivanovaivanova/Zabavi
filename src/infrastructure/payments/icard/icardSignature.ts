import { createSign, createVerify } from "node:crypto";

/**
 * iCard's IPG API v4.5 signing algorithm (per the "IPG API BM ECommerce"
 * integration guide, ported 1:1 from Smisul's
 * `ICardPaymentGateway::canonicalize/flatten`): lower-case every key, turn
 * booleans into '0'/'1', flatten every value (however deeply nested —
 * request bodies are flat, callback bodies are nested objects) into
 * "parent:...:key:value" path strings, sort them in natural order, and join
 * with ";". Empty arrays/objects are skipped entirely; empty string values
 * are kept as an empty trailing segment. A `signature`/`Signature` key is
 * skipped at any nesting level — it's never part of what it signs.
 */
type Signable = Record<string, unknown> | unknown[];

function isPlainObjectOrArray(value: unknown): value is Signable {
  return typeof value === "object" && value !== null;
}

function flatten(data: Signable, parents: string[]): string[] {
  const lines: string[] = [];
  const entries: [string, unknown][] = Array.isArray(data)
    ? data.map((value, index) => [String(index), value])
    : Object.entries(data);

  for (const [key, rawValue] of entries) {
    const keySegment = /^\d+$/.test(key) ? key : key.toLowerCase();
    if (keySegment === "signature") continue;

    let value = rawValue;
    if (isPlainObjectOrArray(value)) {
      const isEmptyArray = Array.isArray(value) && value.length === 0;
      const isEmptyObject = !Array.isArray(value) && Object.keys(value).length === 0;
      if (isEmptyArray || isEmptyObject) continue;
      lines.push(...flatten(value, [...parents, keySegment]));
      continue;
    }

    if (typeof value === "boolean") {
      value = value ? "1" : "0";
    }

    lines.push([...parents, keySegment, String(value ?? "")].join(":"));
  }

  return lines;
}

/**
 * PHP's `SORT_NATURAL` comparator: splits each string into runs of digits
 * and non-digits, comparing digit runs numerically and everything else by
 * code point — so "a2" sorts before "a10".
 */
function naturalCompare(a: string, b: string): number {
  const chunk = (value: string) => value.match(/\d+|\D+/g) ?? [];
  const aChunks = chunk(a);
  const bChunks = chunk(b);
  const length = Math.max(aChunks.length, bChunks.length);

  for (let i = 0; i < length; i++) {
    const aPart = aChunks[i];
    const bPart = bChunks[i];
    if (aPart === undefined) return -1;
    if (bPart === undefined) return 1;
    if (aPart === bPart) continue;

    const bothNumeric = /^\d+$/.test(aPart) && /^\d+$/.test(bPart);
    if (bothNumeric) {
      const diff = Number(aPart) - Number(bPart);
      if (diff !== 0) return diff;
    } else if (aPart < bPart) {
      return -1;
    } else {
      return 1;
    }
  }

  return 0;
}

export function canonicalizeIcardFields(data: Signable): string {
  return flatten(data, []).sort(naturalCompare).join(";");
}

export function signIcardFields(data: Signable, privateKeyPem: string): string {
  const signer = createSign("RSA-SHA256");
  signer.update(canonicalizeIcardFields(data));
  return signer.sign(privateKeyPem, "base64");
}

export function verifyIcardFields(data: Signable, signatureBase64: string, publicKeyPem: string): boolean {
  try {
    const verifier = createVerify("RSA-SHA256");
    verifier.update(canonicalizeIcardFields(data));
    return verifier.verify(publicKeyPem, signatureBase64, "base64");
  } catch {
    return false;
  }
}

/**
 * Fallback-only parser for the rare case iCard posts the webhook body as
 * `application/x-www-form-urlencoded` instead of JSON. Returns a flat
 * object (iCard's JSON callback shape is the real, nested one — see
 * `icardApiClient.ts`'s response parsing for the same JSON-first/form-
 * fallback order on the request side).
 */
export function parseFormUrlEncodedFlat(raw: string): Record<string, string> {
  const result: Record<string, string> = {};
  if (!raw) return result;

  for (const pair of raw.split("&")) {
    if (!pair) continue;
    const eqIndex = pair.indexOf("=");
    const rawKey = eqIndex === -1 ? pair : pair.slice(0, eqIndex);
    const rawValue = eqIndex === -1 ? "" : pair.slice(eqIndex + 1);
    const key = decodeURIComponent(rawKey.replace(/\+/g, " "));
    const value = decodeURIComponent(rawValue.replace(/\+/g, " "));
    result[key] = value;
  }

  return result;
}
