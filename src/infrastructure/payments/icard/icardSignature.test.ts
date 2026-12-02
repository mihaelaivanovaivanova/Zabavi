import { generateKeyPairSync } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  canonicalizeIcardFields,
  parseFormUrlEncodedFlat,
  signIcardFields,
  verifyIcardFields,
} from "@/infrastructure/payments/icard/icardSignature";

describe("canonicalizeIcardFields", () => {
  it("lower-cases keys, sorts naturally, and joins with ;", () => {
    expect(canonicalizeIcardFields({ MID: "123", Amount: "23.45", IPGmethod: "IPGPurchase" })).toBe(
      "amount:23.45;ipgmethod:IPGPurchase;mid:123",
    );
  });

  it("flattens nested objects into parent:key:value paths", () => {
    expect(canonicalizeIcardFields({ Payment: { OrderId: "abc", Status: "success" } })).toBe(
      "payment:orderid:abc;payment:status:success",
    );
  });

  it("turns booleans into '0'/'1'", () => {
    expect(canonicalizeIcardFields({ Flag: true, Other: false })).toBe("flag:1;other:0");
  });

  it("skips a signature key at any nesting level", () => {
    expect(canonicalizeIcardFields({ Amount: "1", Signature: "x", Nested: { signature: "y", A: "1" } })).toBe(
      "amount:1;nested:a:1",
    );
  });

  it("skips empty arrays/objects entirely", () => {
    expect(canonicalizeIcardFields({ Amount: "1", Empty: {}, EmptyList: [] })).toBe("amount:1");
  });

  it("sorts digit runs numerically (natural order)", () => {
    expect(canonicalizeIcardFields({ a2: "x", a10: "y", a1: "z" })).toBe("a1:z;a2:x;a10:y");
  });
});

describe("signIcardFields / verifyIcardFields", () => {
  const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 1024 });
  const privateKeyPem = privateKey.export({ type: "pkcs1", format: "pem" }).toString();
  const publicKeyPem = publicKey.export({ type: "spki", format: "pem" }).toString();

  const fields = { IPGmethod: "IPGPurchase", MID: "000000000000123", Amount: "23.45" };

  it("round-trips: a signature produced by signIcardFields verifies with the matching public key", () => {
    const signature = signIcardFields(fields, privateKeyPem);
    expect(verifyIcardFields(fields, signature, publicKeyPem)).toBe(true);
  });

  it("fails verification when any signed value is tampered with", () => {
    const signature = signIcardFields(fields, privateKeyPem);
    expect(verifyIcardFields({ ...fields, Amount: "99.99" }, signature, publicKeyPem)).toBe(false);
  });

  it("is insensitive to key order (canonicalization sorts them)", () => {
    const signature = signIcardFields(fields, privateKeyPem);
    const reordered = { MID: fields.MID, Amount: fields.Amount, IPGmethod: fields.IPGmethod };
    expect(verifyIcardFields(reordered, signature, publicKeyPem)).toBe(true);
  });

  it("fails verification against a non-matching public key instead of throwing", () => {
    const otherKeyPair = generateKeyPairSync("rsa", { modulusLength: 1024 });
    const otherPublicKeyPem = otherKeyPair.publicKey.export({ type: "spki", format: "pem" }).toString();
    const signature = signIcardFields(fields, privateKeyPem);
    expect(verifyIcardFields(fields, signature, otherPublicKeyPem)).toBe(false);
  });

  it("verifies nested webhook-shaped payloads the same way", () => {
    const payload = { Payment: { OrderId: "abc-123", Status: "success" }, Operation: { Type: "authorization" } };
    const signature = signIcardFields(payload, privateKeyPem);
    expect(verifyIcardFields(payload, signature, publicKeyPem)).toBe(true);
    expect(verifyIcardFields({ ...payload, Payment: { ...payload.Payment, Status: "declined" } }, signature, publicKeyPem)).toBe(
      false,
    );
  });
});

describe("parseFormUrlEncodedFlat", () => {
  it("decodes a flat form body into an object, treating + as space", () => {
    expect(parseFormUrlEncodedFlat("IPGmethod=IPGPurchase&CardholderName=John+Smith&Amount=23.45")).toEqual({
      IPGmethod: "IPGPurchase",
      CardholderName: "John Smith",
      Amount: "23.45",
    });
  });

  it("returns an empty object for an empty body", () => {
    expect(parseFormUrlEncodedFlat("")).toEqual({});
  });
});
