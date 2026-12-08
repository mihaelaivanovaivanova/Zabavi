import { generateKeyPairSync } from "node:crypto";
import { describe, expect, it } from "vitest";
import { InvalidICardKeyError, normalizeICardKey } from "@/infrastructure/payments/icard/icardKeyNormalization";

const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 1024 });
const PRIVATE_PEM = privateKey.export({ type: "pkcs1", format: "pem" }).toString();
const PUBLIC_PEM = publicKey.export({ type: "spki", format: "pem" }).toString();
const PRIVATE_PKCS8_PEM = privateKey.export({ type: "pkcs8", format: "pem" }).toString();
const PRIVATE_PKCS8_BODY = PRIVATE_PKCS8_PEM.replace(/-----(BEGIN|END) PRIVATE KEY-----|\s+/g, "");

describe("normalizeICardKey", () => {
  it("accepts an already well-formed PEM unchanged (modulo re-chunking)", () => {
    expect(normalizeICardKey(PRIVATE_PEM, "private").trim()).toBe(PRIVATE_PEM.trim());
  });

  it("turns literal \\n escape sequences (pasted from a one-line env var) into real newlines", () => {
    const oneLine = PRIVATE_PEM.trim().replace(/\n/g, "\\n");
    expect(normalizeICardKey(oneLine, "private").trim()).toBe(PRIVATE_PEM.trim());
  });

  it("wraps a bare Base64 body (no PEM markers at all) in the right BEGIN/END block", () => {
    const result = normalizeICardKey(PRIVATE_PKCS8_BODY, "private");
    expect(result.trim()).toBe(PRIVATE_PKCS8_PEM.trim());
  });

  it("decodes a key that was Base64-encoded a second time on top of a real PEM", () => {
    const doubled = Buffer.from(PRIVATE_PEM.trim()).toString("base64");
    expect(normalizeICardKey(doubled, "private").trim()).toBe(PRIVATE_PEM.trim());
  });

  it("accepts a public key the same way, under the public label", () => {
    const result = normalizeICardKey(PUBLIC_PEM, "public");
    expect(result).toContain("-----BEGIN PUBLIC KEY-----");
  });

  it("throws a clear error for incomplete BEGIN/END markers instead of silently saving garbage", () => {
    expect(() => normalizeICardKey("-----BEGIN PRIVATE KEY-----\nabc", "private")).toThrow(InvalidICardKeyError);
  });

  it("throws for a value that isn't valid PEM or Base64 at all", () => {
    expect(() => normalizeICardKey("not a key, just text!!", "private")).toThrow(InvalidICardKeyError);
  });

  it("throws when the PEM parses structurally but OpenSSL can't read it as the requested key kind", () => {
    // A well-formed PUBLIC KEY block handed in as the "private" kind.
    expect(() => normalizeICardKey(PUBLIC_PEM, "private")).toThrow(/cannot be read by OpenSSL/);
  });
});
