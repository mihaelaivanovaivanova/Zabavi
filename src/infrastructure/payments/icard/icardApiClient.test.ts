import { generateKeyPairSync } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { signIcardFields } from "@/infrastructure/payments/icard/icardSignature";

const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 1024 });
const OUR_PRIVATE_KEY_PEM = privateKey.export({ type: "pkcs1", format: "pem" }).toString();
const ICARD_PUBLIC_KEY_PEM = publicKey.export({ type: "spki", format: "pem" }).toString();

const REQUIRED_ENV = {
  ICARD_SANDBOX_ORIGINATOR: "33",
  ICARD_SANDBOX_MID: "000000000000123",
  ICARD_SANDBOX_MID_NAME: "ЗАБАВЍ",
  ICARD_SANDBOX_KEY_INDEX: "1",
  ICARD_SANDBOX_KEY_INDEX_RESP: "2",
  ICARD_SANDBOX_PRIVATE_KEY: OUR_PRIVATE_KEY_PEM,
  ICARD_SANDBOX_PUBLIC_KEY: ICARD_PUBLIC_KEY_PEM,
  ICARD_SANDBOX_BASE_URL: "https://dev-ipg.icards.eu/sandbox/",
};

function stubRequiredEnv() {
  for (const [key, value] of Object.entries(REQUIRED_ENV)) {
    vi.stubEnv(key, value);
  }
}

function buildSignedResponseJson(fields: Record<string, string>) {
  // iCard would sign with ITS OWN private key; our test key pair stands in for both sides.
  const signature = signIcardFields(fields, OUR_PRIVATE_KEY_PEM);
  return JSON.stringify({ ...fields, Signature: signature });
}

const baseInput = {
  orderId: "order-1",
  orderNumber: "ZB-1",
  amountEur: 23.45,
  customerIp: "82.119.81.30",
  customerName: "Иван Иванов",
  customerEmail: "ivan@example.bg",
  customerPhone: "0888123456",
  billingCity: "София",
  billingPostCode: "1000",
  billingAddressLine1: "ул. Примерна 1",
};

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe("isICardApiConfigured", () => {
  it("returns false when no credentials are set", async () => {
    const { isICardApiConfigured } = await import("@/infrastructure/payments/icard/icardApiClient");
    expect(await isICardApiConfigured("sandbox")).toBe(false);
  });

  it("returns true once every required env var is set", async () => {
    stubRequiredEnv();
    const { isICardApiConfigured } = await import("@/infrastructure/payments/icard/icardApiClient");
    expect(await isICardApiConfigured("sandbox")).toBe(true);
  });
});

describe("createModalSession", () => {
  it("signs the request and returns the token + modalJsUrl once the response signature verifies", async () => {
    stubRequiredEnv();
    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response(buildSignedResponseJson({ Status: "0", StatusMsg: "Success", Token: "token-abc" }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const { createModalSession } = await import("@/infrastructure/payments/icard/icardApiClient");
    const result = await createModalSession(baseInput, "sandbox");

    expect(result).toEqual({ token: "token-abc", modalJsUrl: "https://dev-ipg.icards.eu/sandbox/js/payment-modal.js" });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://dev-ipg.icards.eu/sandbox/");
    expect(init.headers["Content-Type"]).toBe("application/x-www-form-urlencoded");
    expect(init.body).toContain("IPGmethod=IPGPaymentToken");
    expect(init.body).toContain("ModalType=IPGPurchase");
    expect(init.body).toContain("MID=000000000000123");
    expect(init.body).toContain("OrderID=order-1");
    expect(init.body).toContain("MobileNumber=%2B359888123456");
    expect(init.body).toMatch(/Signature=/);
  });

  it("throws when the response signature does not verify", async () => {
    stubRequiredEnv();
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ Status: "0", StatusMsg: "Success", Token: "token-abc", Signature: "bm90LXZhbGlk" }), {
        status: 200,
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const { createModalSession } = await import("@/infrastructure/payments/icard/icardApiClient");
    await expect(createModalSession(baseInput, "sandbox")).rejects.toThrow(/signature verification failed/);
  });

  it("throws when iCard returns a non-zero status", async () => {
    stubRequiredEnv();
    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response(buildSignedResponseJson({ Status: "5", StatusMsg: "Invalid MID" }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const { createModalSession } = await import("@/infrastructure/payments/icard/icardApiClient");
    await expect(createModalSession(baseInput, "sandbox")).rejects.toThrow(/Invalid MID/);
  });

  it("throws when credentials are not configured", async () => {
    const { createModalSession } = await import("@/infrastructure/payments/icard/icardApiClient");
    await expect(createModalSession(baseInput, "sandbox")).rejects.toThrow(/not configured/);
  });
});

describe("reverseIcardPayment / refundIcardPayment", () => {
  function captureOrderId(fetchMock: ReturnType<typeof vi.fn>): string {
    const body = fetchMock.mock.calls[0][1].body as string;
    return new URLSearchParams(body).get("OrderID") ?? "";
  }

  it("sends a fresh OrderID, not the one already used for the original purchase", async () => {
    // Regression test: iCard rejects any resubmission of an already-seen
    // (MID, OrderID) pair with "9019 Duplicated transaction" — this order id
    // was already submitted once as the OrderID for the original
    // IPGPaymentToken call (see icardApiProvider.ts), so reusing it here
    // would always be rejected. Matches smisul.bg's own
    // ICardPaymentGateway::operationOrderId().
    stubRequiredEnv();
    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response(buildSignedResponseJson({ Status: "0", StatusMsg: "Success" }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const { reverseIcardPayment } = await import("@/infrastructure/payments/icard/icardApiClient");
    await reverseIcardPayment("ZB-1", "trn-1", "sandbox");

    const sentOrderId = captureOrderId(fetchMock);
    expect(sentOrderId).not.toBe("ZB-1");
    expect(sentOrderId).toMatch(/^ZB-1-REV-/);
    expect(sentOrderId.length).toBeLessThanOrEqual(50);
  });

  it("sends a different OrderID on every call, so a retried reversal never collides with the first attempt", async () => {
    stubRequiredEnv();
    const fetchMock = vi
      .fn()
      .mockImplementation(async () => new Response(buildSignedResponseJson({ Status: "0", StatusMsg: "Success" }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const { reverseIcardPayment } = await import("@/infrastructure/payments/icard/icardApiClient");
    await reverseIcardPayment("ZB-1", "trn-1", "sandbox");
    await reverseIcardPayment("ZB-1", "trn-1", "sandbox");

    const firstOrderId = new URLSearchParams(fetchMock.mock.calls[0][1].body as string).get("OrderID");
    const secondOrderId = new URLSearchParams(fetchMock.mock.calls[1][1].body as string).get("OrderID");
    expect(firstOrderId).not.toBe(secondOrderId);
  });

  it("uses the RFD suffix (not REV) for a refund's OrderID", async () => {
    stubRequiredEnv();
    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response(buildSignedResponseJson({ Status: "0", StatusMsg: "Success" }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const { refundIcardPayment } = await import("@/infrastructure/payments/icard/icardApiClient");
    await refundIcardPayment("ZB-1", "trn-1", 10, "ivan@example.bg", "sandbox");

    expect(captureOrderId(fetchMock)).toMatch(/^ZB-1-RFD-/);
  });
});
