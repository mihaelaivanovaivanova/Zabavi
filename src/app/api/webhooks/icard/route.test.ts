import { generateKeyPairSync } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { OrderDraft, OrderStatus } from "@/domain/order/types";
import { signIcardFields } from "@/infrastructure/payments/icard/icardSignature";

const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 1024 });
const ICARD_PRIVATE_KEY_PEM = privateKey.export({ type: "pkcs1", format: "pem" }).toString(); // stands in for iCard's own key
const ICARD_PUBLIC_KEY_PEM = publicKey.export({ type: "spki", format: "pem" }).toString();

function makeOrder(overrides: Partial<OrderDraft> = {}): OrderDraft {
  return {
    id: "order-1",
    // The webhook matches on this, not `id` — see OrderDraft.paymentAttemptId's
    // own doc comment for why (a fresh id per payment attempt, not the
    // order's stable identity). The fixture below just reuses "order-1" as
    // both for simplicity, since these tests only exercise one attempt.
    paymentAttemptId: "order-1",
    customer: { fullName: "Иван Иванов", phone: "0888123456", email: "ivan@example.bg" },
    shippingDetails: { method: "courier", address: "ул. Примерна 1", city: "София", postalCode: "1000" },
    items: [{ productSlug: "akvarelen-nabor", variantId: "standard", quantity: 1 }],
    paymentMethod: "card_icard",
    status: "awaiting_payment",
    paymentStatus: "pending",
    paymentGatewayEnvironment: "sandbox",
    totalEur: 25.5,
    statusHistory: [],
    createdAt: new Date().toISOString(),
    ...overrides,
  };
}

function buildWebhookBody(fields: Record<string, unknown>) {
  const signature = signIcardFields(fields, ICARD_PRIVATE_KEY_PEM);
  return JSON.stringify({ ...fields, Signature: signature });
}

function setUpMocks({ order, callbackIps = [] }: { order?: OrderDraft; callbackIps?: string[] }) {
  const savedOrders: OrderDraft[] = [];
  const findById = vi.fn().mockResolvedValue(order);
  const findByPaymentAttemptId = vi.fn().mockResolvedValue(order);
  const save = vi.fn().mockImplementation(async (o: OrderDraft) => {
    savedOrders.push(o);
  });
  vi.doMock("@/infrastructure/repositories/orderRepository", () => ({
    orderRepository: { findById, findByPaymentAttemptId, save },
  }));

  const transitionOrderStatus = vi.fn().mockImplementation(async (o: OrderDraft, to: OrderStatus) => {
    o.status = to;
    await save(o);
    return { order: o, shipmentResult: null };
  });
  vi.doMock("@/domain/order/orderStatusService", () => ({ transitionOrderStatus }));

  vi.doMock("@/infrastructure/payments/icard/icardApiClient", () => ({
    getICardPublicKey: vi.fn().mockResolvedValue(ICARD_PUBLIC_KEY_PEM),
    getICardCallbackIps: vi.fn().mockResolvedValue(callbackIps),
    getICardCurrencyNumeric: vi.fn().mockResolvedValue("978"),
  }));
  vi.doMock("@/infrastructure/settings/icardSettingsService", () => ({
    getActiveICardEnvironment: vi.fn().mockResolvedValue("sandbox"),
  }));

  const log = new Map<string, { signatureValid: boolean }>();
  vi.doMock("@/infrastructure/payments/paymentWebhookLogRepository", () => ({
    paymentWebhookLogRepository: {
      findByIdempotencyKey: vi.fn().mockImplementation(async (key: string) => log.get(key)),
      create: vi.fn().mockImplementation(async (entry: { idempotencyKey: string; signatureValid: boolean }) => {
        log.set(entry.idempotencyKey, { signatureValid: entry.signatureValid });
      }),
    },
  }));

  return { findById, save, transitionOrderStatus };
}

afterEach(() => {
  vi.resetModules();
  vi.doUnmock("@/infrastructure/repositories/orderRepository");
  vi.doUnmock("@/domain/order/orderStatusService");
  vi.doUnmock("@/infrastructure/payments/icard/icardApiClient");
  vi.doUnmock("@/infrastructure/settings/icardSettingsService");
  vi.doUnmock("@/infrastructure/payments/paymentWebhookLogRepository");
});

describe("POST /api/webhooks/icard", () => {
  it("moves the order to paid once a validly signed, final success callback arrives", async () => {
    const order = makeOrder();
    const { transitionOrderStatus } = setUpMocks({ order });
    const { POST } = await import("@/app/api/webhooks/icard/route");

    const body = buildWebhookBody({
      Payment: { OrderId: "order-1", Status: "success", Sum: { Amount: "25.50", Currency: "978" } },
      Operation: { Type: "authorization", Status: "success", Provider: { Trn: "trn-123" } },
    });
    const response = await POST(new Request("https://zabavi.bg/api/webhooks/icard", { method: "POST", body }));

    expect(await response.text()).toBe("OK");
    expect(response.status).toBe(200);
    expect(transitionOrderStatus).toHaveBeenCalledWith(order, "paid", expect.any(String));
    expect(order.gatewayTransactionReference).toBe("trn-123");
  });

  it("rejects an invalid signature with 401 and never touches the order", async () => {
    const order = makeOrder();
    const { save } = setUpMocks({ order });
    const { POST } = await import("@/app/api/webhooks/icard/route");

    const body = JSON.stringify({
      Payment: { OrderId: "order-1", Status: "success" },
      Operation: { Type: "authorization", Status: "success" },
      Signature: "bm90LXZhbGlk",
    });
    const response = await POST(new Request("https://zabavi.bg/api/webhooks/icard", { method: "POST", body }));

    expect(response.status).toBe(401);
    expect(save).not.toHaveBeenCalled();
  });

  it("treats a replayed delivery (identical body) as an idempotent no-op", async () => {
    const order = makeOrder();
    const { transitionOrderStatus } = setUpMocks({ order });
    const { POST } = await import("@/app/api/webhooks/icard/route");

    const body = buildWebhookBody({
      Payment: { OrderId: "order-1", Status: "success", Sum: { Amount: "25.50", Currency: "978" } },
      Operation: { Type: "authorization", Status: "success" },
    });

    const first = await POST(new Request("https://zabavi.bg/api/webhooks/icard", { method: "POST", body }));
    expect(first.status).toBe(200);
    expect(transitionOrderStatus).toHaveBeenCalledTimes(1);

    const second = await POST(new Request("https://zabavi.bg/api/webhooks/icard", { method: "POST", body }));
    expect(second.status).toBe(200);
    expect(transitionOrderStatus).toHaveBeenCalledTimes(1);
  });

  it("rejects a request from an IP outside a non-empty callback allowlist", async () => {
    const order = makeOrder();
    const { save } = setUpMocks({ order, callbackIps: ["203.0.113.10"] });
    const { POST } = await import("@/app/api/webhooks/icard/route");

    const body = buildWebhookBody({ Payment: { OrderId: "order-1", Status: "success" }, Operation: { Status: "success" } });
    const response = await POST(
      new Request("https://zabavi.bg/api/webhooks/icard", {
        method: "POST",
        body,
        headers: { "x-forwarded-for": "198.51.100.5" },
      }),
    );

    expect(response.status).toBe(401);
    expect(save).not.toHaveBeenCalled();
  });

  it("sets paymentStatus to authorized (not paid) for a non-final operation", async () => {
    const order = makeOrder();
    const { save, transitionOrderStatus } = setUpMocks({ order });
    const { POST } = await import("@/app/api/webhooks/icard/route");

    const body = buildWebhookBody({
      Payment: { OrderId: "order-1", Status: "success" },
      Operation: { Type: "validation", Status: "pending" },
    });
    const response = await POST(new Request("https://zabavi.bg/api/webhooks/icard", { method: "POST", body }));

    expect(response.status).toBe(200);
    expect(transitionOrderStatus).not.toHaveBeenCalled();
    expect(order.paymentStatus).toBe("authorized");
    expect(save).toHaveBeenCalledWith(order);
  });

  it("ignores a mismatched-amount callback instead of trusting it as paid", async () => {
    const order = makeOrder({ totalEur: 25.5 });
    const { transitionOrderStatus } = setUpMocks({ order });
    const { POST } = await import("@/app/api/webhooks/icard/route");

    const body = buildWebhookBody({
      Payment: { OrderId: "order-1", Status: "success", Sum: { Amount: "999.00", Currency: "978" } },
      Operation: { Type: "authorization", Status: "success" },
    });
    const response = await POST(new Request("https://zabavi.bg/api/webhooks/icard", { method: "POST", body }));

    expect(response.status).toBe(200);
    expect(transitionOrderStatus).not.toHaveBeenCalled();
    expect(order.paymentStatus).toBe("pending");
  });

  it("ignores a mismatched-currency callback instead of trusting it as paid", async () => {
    // Regression test: same tampering guard as the amount check above, for
    // currency — ported from smisul.bg's PaymentService::handleWebhook(),
    // which checks both independently.
    const order = makeOrder({ totalEur: 25.5 });
    const { transitionOrderStatus } = setUpMocks({ order });
    const { POST } = await import("@/app/api/webhooks/icard/route");

    const body = buildWebhookBody({
      Payment: { OrderId: "order-1", Status: "success", Sum: { Amount: "25.50", Currency: "840" } },
      Operation: { Type: "authorization", Status: "success" },
    });
    const response = await POST(new Request("https://zabavi.bg/api/webhooks/icard", { method: "POST", body }));

    expect(response.status).toBe(200);
    expect(transitionOrderStatus).not.toHaveBeenCalled();
    expect(order.paymentStatus).toBe("pending");
  });

  it("redacts card data out of the stored webhook payload", async () => {
    // Regression test: iCard's real webhook payload includes a CardData
    // object (Pan/CVV/expiry) — stored unredacted, this would put live card
    // data at rest in the database. Ported from smisul.bg's
    // PaymentService::redactSensitivePaymentData().
    const order = makeOrder();
    setUpMocks({ order });
    const createLog = vi.fn();
    vi.doMock("@/infrastructure/payments/paymentWebhookLogRepository", () => ({
      paymentWebhookLogRepository: {
        findByIdempotencyKey: vi.fn().mockResolvedValue(undefined),
        create: createLog,
      },
    }));
    const { POST } = await import("@/app/api/webhooks/icard/route");

    const body = buildWebhookBody({
      Payment: { OrderId: "order-1", Status: "success", Sum: { Amount: "25.50", Currency: "978" } },
      Operation: { Type: "authorization", Status: "success" },
      CardData: { Pan: "4111111111111234", CVV: "123" },
    });
    await POST(new Request("https://zabavi.bg/api/webhooks/icard", { method: "POST", body }));

    const storedPayload = createLog.mock.calls[0][0].payload as { CardData: { Pan: string; CVV: string } };
    expect(storedPayload.CardData.Pan).toBe("************1234");
    expect(storedPayload.CardData.CVV).toBe("[REDACTED]");
    expect(order.paymentTransactions?.[0].rawPayload).toMatchObject({ CardData: { CVV: "[REDACTED]" } });
  });
});
