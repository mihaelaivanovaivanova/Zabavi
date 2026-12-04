import type { Pool } from "pg";
import type { DiscountCode, DiscountCodeDraft } from "@/domain/discountCode/types";
import type { DiscountCodeRepository } from "@/infrastructure/repositories/discountCodeRepository";
import { getPool, isPostgresConfigured } from "@/infrastructure/db/pool";

const SCHEMA_SQL = `
  CREATE TABLE IF NOT EXISTS discount_codes (
    id UUID PRIMARY KEY,
    code TEXT UNIQUE NOT NULL,
    discount_percent NUMERIC NOT NULL,
    max_uses INTEGER NOT NULL,
    used_count INTEGER NOT NULL DEFAULT 0,
    starts_at DATE,
    expires_at DATE,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL
  );
`;

declare global {
  var __zabaviDiscountCodesSchemaReady: Promise<void> | undefined;
}

function ensureSchema(pool: Pool): Promise<void> {
  if (!globalThis.__zabaviDiscountCodesSchemaReady) {
    globalThis.__zabaviDiscountCodesSchemaReady = pool.query(SCHEMA_SQL).then(() => undefined);
  }
  return globalThis.__zabaviDiscountCodesSchemaReady;
}

interface Row {
  id: string;
  code: string;
  discount_percent: string;
  max_uses: number;
  used_count: number;
  starts_at: string | null;
  expires_at: string | null;
  is_active: boolean;
  created_at: string;
}

function rowToDiscountCode(row: Row): DiscountCode {
  return {
    id: row.id,
    code: row.code,
    discountPercent: Number(row.discount_percent),
    maxUses: row.max_uses,
    usedCount: row.used_count,
    startsAt: row.starts_at,
    expiresAt: row.expires_at,
    isActive: row.is_active,
    createdAt: row.created_at,
  };
}

export class PostgresDiscountCodeRepository implements DiscountCodeRepository {
  async findAll(): Promise<DiscountCode[]> {
    const pool = getPool();
    await ensureSchema(pool);
    const result = await pool.query<Row>("SELECT * FROM discount_codes ORDER BY created_at DESC");
    return result.rows.map(rowToDiscountCode);
  }

  async findById(id: string): Promise<DiscountCode | undefined> {
    const pool = getPool();
    await ensureSchema(pool);
    const result = await pool.query<Row>("SELECT * FROM discount_codes WHERE id = $1", [id]);
    return result.rows[0] ? rowToDiscountCode(result.rows[0]) : undefined;
  }

  async findByCode(code: string): Promise<DiscountCode | undefined> {
    const pool = getPool();
    await ensureSchema(pool);
    const result = await pool.query<Row>("SELECT * FROM discount_codes WHERE UPPER(code) = UPPER($1)", [code.trim()]);
    return result.rows[0] ? rowToDiscountCode(result.rows[0]) : undefined;
  }

  async create(draft: DiscountCodeDraft): Promise<DiscountCode> {
    const pool = getPool();
    await ensureSchema(pool);
    const result = await pool.query<Row>(
      `INSERT INTO discount_codes (id, code, discount_percent, max_uses, used_count, starts_at, expires_at, is_active, created_at)
       VALUES ($1, $2, $3, $4, 0, $5, $6, $7, now())
       RETURNING *`,
      [crypto.randomUUID(), draft.code, draft.discountPercent, draft.maxUses, draft.startsAt, draft.expiresAt, draft.isActive],
    );
    return rowToDiscountCode(result.rows[0]);
  }

  async update(id: string, draft: DiscountCodeDraft): Promise<DiscountCode | undefined> {
    const pool = getPool();
    await ensureSchema(pool);
    const result = await pool.query<Row>(
      `UPDATE discount_codes
       SET code = $2, discount_percent = $3, max_uses = $4, starts_at = $5, expires_at = $6, is_active = $7
       WHERE id = $1
       RETURNING *`,
      [id, draft.code, draft.discountPercent, draft.maxUses, draft.startsAt, draft.expiresAt, draft.isActive],
    );
    return result.rows[0] ? rowToDiscountCode(result.rows[0]) : undefined;
  }

  async delete(id: string): Promise<void> {
    const pool = getPool();
    await ensureSchema(pool);
    await pool.query("DELETE FROM discount_codes WHERE id = $1", [id]);
  }

  async redeemIfValid(code: string, now: Date): Promise<DiscountCode | undefined> {
    const pool = getPool();
    await ensureSchema(pool);
    const today = now.toISOString().slice(0, 10);
    const result = await pool.query<Row>(
      `UPDATE discount_codes
       SET used_count = used_count + 1
       WHERE UPPER(code) = UPPER($1)
         AND is_active
         AND used_count < max_uses
         AND (starts_at IS NULL OR starts_at <= $2)
         AND (expires_at IS NULL OR expires_at >= $2)
       RETURNING *`,
      [code.trim(), today],
    );
    return result.rows[0] ? rowToDiscountCode(result.rows[0]) : undefined;
  }
}

export { isPostgresConfigured };
