import { createHash } from "node:crypto";
import { getClientIp } from "@/lib/http";
import { getICardCallbackIps, getICardCurrencyNumeric, getICardPublicKey } from "@/infrastructure/payments/icard/icardApiClient";
import { parseFormUrlEncodedFlat, verifyIcardFields } from "@/infrastructure/payments/icard/icardSignature";
import { redactIcardPayload } from "@/infrastructure/payments/icard/redactIcardPayload";
import { paymentWebhookLogRepository } from "@/infrastructure/payments/paymentWebhookLogRepository";
import { getActiveICardEnvironment } from "@/infrastructure/settings/icardSettingsService";
import { orderRepository } from "@/infrastructure/repositories/orderRepository";
import { transitionOrderStatus } from "@/domain/order/orderStatusService";
import type { PaymentStatus } from "@/domain/payment/types";
import type { PaymentTransactionEntry } from "@/domain/order/types";

const PROVIDER = "icard";

function findKeyCaseInsensitive(obj: Record<string, unknown>, key: string): string | undefined {
  return Object.keys(obj).find((candidate) => candidate.toLowerCase() === key.toLowerCase());
}

function getPath(data: unknown, path: string[]): unknown {
  let current = data;
  for (const segment of path) {
    if (typeof current !== "object" || current === null) return undefined;
    const key = findKeyCaseInsensitive(current as Record<string, unknown>, segment);
    if (key === undefined) return undefined;
    current = (current as Record<string, unknown>)[key];
  }
  return current;
}

function asString(value: unknown): string | undefined {
  return value === null || value === undefined ? undefined : String(value);
}

/**
 * Payment.Status is success/error/declined, but "success" alone isn't
 * necessarily final — the same callback shape is reused for intermediate
 * steps (3DS challenge, validation) via Operation.Status. Only a successful
 * "authorization" operation confirms the payment; anything else is left
 * non-final so the order isn't touched until the real terminal callback
 * arrives. Ported from smisul.bg's `ICardPaymentGateway::mapCallbackToStatus`.
 */
function mapCallbackToStatus(paymentStatus: string, operationStatus: string | undefined): PaymentStatus {
  const status = paymentStatus.toLowerCase();
  if (status === "declined" || status === "error") return "failed";

  const opStatus = (operationStatus ?? "").toLowerCase();
  if (status === "success" && opStatus === "success") return "paid";

  return "authorized";
}

function isFinalPaymentStatus(status: PaymentStatus | undefined): boolean {
  return status === "paid" || status === "failed" || status === "refunded";
}

/**
 * iCard calls this URL (set as `URL_Notify` on the modal session request)
 * asynchronously after a payment attempt. Protocol v4.5 — ported from
 * smisul.bg's `ICardWebhookController`/`PaymentService::handleWebhook()` /
 * `ICardPaymentGateway::parseWebhook()`. Every delivery is logged —
 * including ones that fail signature verification or can't be matched to a
 * known order — since the webhook log is the audit trail of record for
 * "what did the gateway ever tell us", not just "what did we act on".
 */
export async function POST(request: Request) {
  const rawBody = await request.text();
  const idempotencyKey = createHash("sha256").update(rawBody).digest("hex");

  const existingDelivery = await paymentWebhookLogRepository.findByIdempotencyKey(idempotencyKey);
  if (existingDelivery) {
    return existingDelivery.signatureValid
      ? new Response("OK", { status: 200 })
      : new Response("Invalid signature", { status: 401 });
  }

  let payload: unknown;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    payload = parseFormUrlEncodedFlat(rawBody);
  }
  if (typeof payload !== "object" || payload === null) {
    return new Response("Bad Request", { status: 400 });
  }

  // iCard's Payment.OrderId is the per-attempt id generatePaymentAttemptId()
  // mints fresh on every createPayment() call (first try and every retry on
  // the same order alike) — never `order.id` itself (see
  // OrderDraft.paymentAttemptId's own doc comment for why).
  const paymentOrderId = asString(getPath(payload, ["Payment", "OrderId"]));
  const order = paymentOrderId ? await orderRepository.findByPaymentAttemptId(paymentOrderId) : undefined;
  const environment = order?.paymentGatewayEnvironment ?? (await getActiveICardEnvironment());

  const payloadRecord = payload as Record<string, unknown>;
  const signatureKey = findKeyCaseInsensitive(payloadRecord, "signature");
  const signature = signatureKey ? payloadRecord[signatureKey] : undefined;

  let signatureValid = false;
  if (typeof signature === "string") {
    const allowedIps = await getICardCallbackIps(environment);
    const requestIp = getClientIp(request);
    const ipAllowed = allowedIps.length === 0 || (requestIp !== undefined && allowedIps.includes(requestIp));

    if (ipAllowed) {
      const publicKey = await getICardPublicKey(environment);
      if (publicKey) {
        const withoutSignature = { ...payloadRecord };
        delete withoutSignature[signatureKey as string];
        signatureValid = verifyIcardFields(withoutSignature, signature, publicKey);
      }
    }
  }

  const eventType = asString(getPath(payload, ["Operation", "Type"])) ?? asString(getPath(payload, ["Payment", "Status"]));

  await paymentWebhookLogRepository.create({
    orderId: order?.id ?? null,
    provider: PROVIDER,
    eventType: eventType ?? null,
    providerReference: paymentOrderId ?? null,
    idempotencyKey,
    signatureValid,
    payload: redactIcardPayload(payload),
    errorMessage: signatureValid
      ? order
        ? null
        : "No order matched the iCard callback OrderID."
      : "Invalid iCard callback signature or source IP.",
    processedAt: signatureValid ? new Date().toISOString() : null,
  });

  if (!signatureValid) {
    return new Response("Invalid signature", { status: 401 });
  }

  if (!order) {
    return new Response("OK", { status: 200 });
  }

  // Idempotent-safety: once this order's payment has reached a final state,
  // ignore any further webhook deliveries for it (a retried/duplicate
  // delivery with a different idempotency key, a stray late callback, etc).
  if (isFinalPaymentStatus(order.paymentStatus)) {
    return new Response("OK", { status: 200 });
  }

  const paymentStatusRaw = asString(getPath(payload, ["Payment", "Status"]));
  const operationStatusRaw = asString(getPath(payload, ["Operation", "Status"]));
  if (!paymentStatusRaw) {
    return new Response("Missing Payment.Status", { status: 400 });
  }
  const mappedStatus = mapCallbackToStatus(paymentStatusRaw, operationStatusRaw);

  const providerTrn = asString(getPath(payload, ["Operation", "Provider", "Trn"]));
  if (providerTrn) {
    order.gatewayTransactionReference = providerTrn;
  }

  const transactionEntry: PaymentTransactionEntry = {
    type: "webhook",
    status: mappedStatus,
    rawPayload: redactIcardPayload(payload),
    occurredAt: new Date().toISOString(),
  };
  order.paymentTransactions = [...(order.paymentTransactions ?? []), transactionEntry];

  // Amount/currency tampering guard: a webhook claiming a different amount
  // or currency than what this order was actually created for is never
  // trusted to confirm it, regardless of what status it reports. Ported
  // from smisul.bg's `PaymentService::handleWebhook()`.
  const webhookAmount = getPath(payload, ["Payment", "Sum", "Amount"]);
  if (
    mappedStatus === "paid" &&
    typeof webhookAmount !== "undefined" &&
    order.totalEur !== null &&
    Math.abs(Number(webhookAmount) - order.totalEur) > 0.005
  ) {
    await orderRepository.save(order);
    return new Response("OK", { status: 200 });
  }

  const webhookCurrency = asString(getPath(payload, ["Payment", "Sum", "Currency"]));
  const expectedCurrency = await getICardCurrencyNumeric(environment);
  if (mappedStatus === "paid" && webhookCurrency && expectedCurrency && webhookCurrency !== expectedCurrency) {
    await orderRepository.save(order);
    return new Response("OK", { status: 200 });
  }

  if (mappedStatus === "paid") {
    order.paymentStatus = "paid";
    await transitionOrderStatus(order, "paid", "Плащането с карта е потвърдено.");
    return new Response("OK", { status: 200 });
  }

  if (mappedStatus === "failed") {
    order.paymentStatus = "failed";
    await transitionOrderStatus(order, "failed", "Плащането с карта е отхвърлено.");
    return new Response("OK", { status: 200 });
  }

  // authorized — non-final, no order-status transition yet.
  order.paymentStatus = "authorized";
  await orderRepository.save(order);
  return new Response("OK", { status: 200 });
}
