import type { Pool } from "pg";
import type { PaymentWebhookLogEntry, PaymentWebhookLogRepository } from "@/infrastructure/payments/paymentWebhookLogRepository";
import { getPool, isPostgresConfigured } from "@/infrastructure/db/pool";

const SCHEMA_SQL = `
  CREATE TABLE IF NOT EXISTS payment_webhook_logs (
    id UUID PRIMARY KEY,
    order_id TEXT,
    provider TEXT NOT NULL,
    event_type TEXT,
    provider_reference TEXT,
    idempotency_key TEXT NOT NULL UNIQUE,
    signature_valid BOOLEAN NOT NULL,
    payload JSONB NOT NULL,
    error_message TEXT,
    created_at TIMESTAMPTZ NOT NULL,
    processed_at TIMESTAMPTZ
  );
`;

declare global {
  var __zabaviPaymentWebhookLogsSchemaReady: Promise<void> | undefined;
}

function ensureSchema(pool: Pool): Promise<void> {
  if (!globalThis.__zabaviPaymentWebhookLogsSchemaReady) {
    globalThis.__zabaviPaymentWebhookLogsSchemaReady = pool.query(SCHEMA_SQL).then(() => undefined);
  }
  return globalThis.__zabaviPaymentWebhookLogsSchemaReady;
}

interface Row {
  id: string;
  order_id: string | null;
  provider: string;
  event_type: string | null;
  provider_reference: string | null;
  idempotency_key: string;
  signature_valid: boolean;
  payload: unknown;
  error_message: string | null;
  created_at: string;
  processed_at: string | null;
}

function rowToEntry(row: Row): PaymentWebhookLogEntry {
  return {
    id: row.id,
    orderId: row.order_id,
    provider: row.provider,
    eventType: row.event_type,
    providerReference: row.provider_reference,
    idempotencyKey: row.idempotency_key,
    signatureValid: row.signature_valid,
    payload: row.payload,
    errorMessage: row.error_message,
    createdAt: row.created_at,
    processedAt: row.processed_at,
  };
}

export class PostgresPaymentWebhookLogRepository implements PaymentWebhookLogRepository {
  async findByIdempotencyKey(idempotencyKey: string): Promise<PaymentWebhookLogEntry | undefined> {
    const pool = getPool();
    await ensureSchema(pool);
    const result = await pool.query<Row>("SELECT * FROM payment_webhook_logs WHERE idempotency_key = $1", [idempotencyKey]);
    const row = result.rows[0];
    return row ? rowToEntry(row) : undefined;
  }

  async create(entry: Omit<PaymentWebhookLogEntry, "id" | "createdAt">): Promise<void> {
    const pool = getPool();
    await ensureSchema(pool);
    await pool.query(
      `INSERT INTO payment_webhook_logs
         (id, order_id, provider, event_type, provider_reference, idempotency_key, signature_valid, payload, error_message, created_at, processed_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, now(), $10)
       ON CONFLICT (idempotency_key) DO NOTHING`,
      [
        crypto.randomUUID(),
        entry.orderId,
        entry.provider,
        entry.eventType,
        entry.providerReference,
        entry.idempotencyKey,
        entry.signatureValid,
        JSON.stringify(entry.payload),
        entry.errorMessage,
        entry.processedAt,
      ],
    );
  }
}

export { isPostgresConfigured };
