import { createPrivateKey, createPublicKey } from "node:crypto";

export class InvalidICardKeyError extends Error {}

function chunk64(body: string): string {
  const lines: string[] = [];
  for (let i = 0; i < body.length; i += 64) {
    lines.push(body.slice(i, i + 64));
  }
  return lines.join("\n");
}

function isReadableByOpenssl(pem: string, kind: "private" | "public"): boolean {
  try {
    if (kind === "private") createPrivateKey(pem);
    else createPublicKey(pem);
    return true;
  } catch {
    return false;
  }
}

/**
 * Accepts the same complete-PEM or Base64 key formats an admin might paste
 * in (a full PEM block, one with literal "\n"/"\r\n" escape sequences
 * instead of real newlines, or a bare Base64 body with no PEM wrapper at
 * all) and normalizes it to a well-formed, 64-column PEM block — or throws a
 * clear, specific error instead of silently saving something that only
 * fails later, at actual payment time. Ported 1:1 from smisul.bg's
 * `ICardConfigurationService::normalizeKey()`.
 */
export function normalizeICardKey(value: string, kind: "private" | "public"): string {
  let normalized = value.replace(/\\r\\n|\\n|\\r/g, "\n").trim();
  normalized = normalized.replace(/\r\n|\r/g, "\n");

  const pemMatch = normalized.match(/-----BEGIN ([A-Z ]+KEY)-----([\s\S]*?)-----END \1-----/);
  if (pemMatch) {
    const label = pemMatch[1].trim();
    const body = pemMatch[2].replace(/[^A-Za-z0-9+/=]/g, "");
    if (body === "") {
      throw new InvalidICardKeyError("The iCard key PEM body is empty.");
    }
    const pem = `-----BEGIN ${label}-----\n${chunk64(body)}\n-----END ${label}-----`;
    if (!isReadableByOpenssl(pem, kind)) {
      throw new InvalidICardKeyError(`The iCard ${kind} key cannot be read by OpenSSL.`);
    }
    return pem;
  }

  if (normalized.includes("-----BEGIN")) {
    throw new InvalidICardKeyError("The iCard PEM key has incomplete BEGIN/END lines.");
  }

  const compact = normalized.replace(/\s+/g, "");
  if (compact === "" || !/^[A-Za-z0-9+/=]+$/.test(compact)) {
    throw new InvalidICardKeyError("The iCard key is not valid PEM or Base64.");
  }

  const decoded = Buffer.from(compact, "base64").toString("utf8");
  if (decoded.includes("-----BEGIN")) {
    return normalizeICardKey(decoded, kind);
  }

  const label = kind === "private" ? "PRIVATE KEY" : "PUBLIC KEY";
  const pem = `-----BEGIN ${label}-----\n${chunk64(compact)}\n-----END ${label}-----`;
  if (!isReadableByOpenssl(pem, kind)) {
    throw new InvalidICardKeyError(`The iCard ${kind} key cannot be read by OpenSSL.`);
  }
  return pem;
}
