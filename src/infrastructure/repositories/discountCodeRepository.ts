import type { DiscountCode, DiscountCodeDraft } from "@/domain/discountCode/types";

export interface DiscountCodeRepository {
  findAll(): Promise<DiscountCode[]>;
  findById(id: string): Promise<DiscountCode | undefined>;
  findByCode(code: string): Promise<DiscountCode | undefined>;
  create(draft: DiscountCodeDraft): Promise<DiscountCode>;
  update(id: string, draft: DiscountCodeDraft): Promise<DiscountCode | undefined>;
  delete(id: string): Promise<void>;
  /**
   * Atomically claims one use, or returns `undefined` if the code doesn't
   * exist or is no longer redeemable at `now` — the only operation here that
   * must be race-safe against two concurrent checkouts both trying to spend
   * the last remaining use of the same code.
   */
  redeemIfValid(code: string, now: Date): Promise<DiscountCode | undefined>;
}

function normalizeCode(code: string): string {
  return code.trim().toUpperCase();
}

/**
 * In-memory fallback for whenever `DATABASE_URL` isn't set. State resets on
 * every server restart — only meant for local/demo use before a real
 * database is configured. Single-threaded Node means a plain read-then-write
 * is already atomic enough for `redeemIfValid` here (unlike the real
 * Postgres implementation, which needs an actual guarded UPDATE).
 */
export class InMemoryDiscountCodeRepository implements DiscountCodeRepository {
  private readonly codes = new Map<string, DiscountCode>();

  async findAll(): Promise<DiscountCode[]> {
    return [...this.codes.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async findById(id: string): Promise<DiscountCode | undefined> {
    return this.codes.get(id);
  }

  async findByCode(code: string): Promise<DiscountCode | undefined> {
    const normalized = normalizeCode(code);
    return [...this.codes.values()].find((entry) => normalizeCode(entry.code) === normalized);
  }

  async create(draft: DiscountCodeDraft): Promise<DiscountCode> {
    const discountCode: DiscountCode = { ...draft, id: crypto.randomUUID(), usedCount: 0, createdAt: new Date().toISOString() };
    this.codes.set(discountCode.id, discountCode);
    return discountCode;
  }

  async update(id: string, draft: DiscountCodeDraft): Promise<DiscountCode | undefined> {
    const existing = this.codes.get(id);
    if (!existing) return undefined;
    const updated: DiscountCode = { ...existing, ...draft };
    this.codes.set(id, updated);
    return updated;
  }

  async delete(id: string): Promise<void> {
    this.codes.delete(id);
  }

  async redeemIfValid(code: string, now: Date): Promise<DiscountCode | undefined> {
    const { isDiscountCodeRedeemable } = await import("@/domain/discountCode/types");
    const existing = await this.findByCode(code);
    if (!existing || !isDiscountCodeRedeemable(existing, now)) return undefined;
    const updated: DiscountCode = { ...existing, usedCount: existing.usedCount + 1 };
    this.codes.set(existing.id, updated);
    return updated;
  }
}

declare global {
  var __zabaviDiscountCodeRepository: DiscountCodeRepository | undefined;
}

async function createDiscountCodeRepository(): Promise<DiscountCodeRepository> {
  const { isPostgresConfigured, PostgresDiscountCodeRepository } = await import(
    "@/infrastructure/repositories/postgresDiscountCodeRepository"
  );
  return isPostgresConfigured() ? new PostgresDiscountCodeRepository() : new InMemoryDiscountCodeRepository();
}

/** Stashed on `globalThis` — see `orderRepository.ts` for why. */
let repositoryPromise: Promise<DiscountCodeRepository> | undefined;

function getDiscountCodeRepositoryPromise(): Promise<DiscountCodeRepository> {
  if (!globalThis.__zabaviDiscountCodeRepository) {
    if (!repositoryPromise) {
      repositoryPromise = createDiscountCodeRepository().then((repo) => {
        globalThis.__zabaviDiscountCodeRepository = repo;
        return repo;
      });
    }
    return repositoryPromise;
  }
  return Promise.resolve(globalThis.__zabaviDiscountCodeRepository);
}

export const discountCodeRepository: DiscountCodeRepository = {
  async findAll() {
    const repo = await getDiscountCodeRepositoryPromise();
    return repo.findAll();
  },
  async findById(id) {
    const repo = await getDiscountCodeRepositoryPromise();
    return repo.findById(id);
  },
  async findByCode(code) {
    const repo = await getDiscountCodeRepositoryPromise();
    return repo.findByCode(code);
  },
  async create(draft) {
    const repo = await getDiscountCodeRepositoryPromise();
    return repo.create(draft);
  },
  async update(id, draft) {
    const repo = await getDiscountCodeRepositoryPromise();
    return repo.update(id, draft);
  },
  async delete(id) {
    const repo = await getDiscountCodeRepositoryPromise();
    return repo.delete(id);
  },
  async redeemIfValid(code, now) {
    const repo = await getDiscountCodeRepositoryPromise();
    return repo.redeemIfValid(code, now);
  },
};
