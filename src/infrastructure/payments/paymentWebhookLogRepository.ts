/**
 * Append-only audit trail of every iCard webhook delivery — ported from
 * smisul.bg's `PaymentWebhookLog`. Needs its own table (unlike the
 * order-scoped `paymentTransactions` log on `OrderDraft`): a webhook can
 * reference an `orderId` we don't recognize at all (bad actor, stale test
 * data, gateway bug), so there's no order record to attach it to.
 */
export interface PaymentWebhookLogEntry {
  id: string;
  orderId: string | null;
  provider: string;
  eventType: string | null;
  providerReference: string | null;
  idempotencyKey: string;
  signatureValid: boolean;
  payload: unknown;
  errorMessage: string | null;
  createdAt: string;
  processedAt: string | null;
}

export interface PaymentWebhookLogRepository {
  findByIdempotencyKey(idempotencyKey: string): Promise<PaymentWebhookLogEntry | undefined>;
  create(entry: Omit<PaymentWebhookLogEntry, "id" | "createdAt">): Promise<void>;
}

/** In-memory fallback for whenever `DATABASE_URL` isn't set. State resets on every server restart. */
export class InMemoryPaymentWebhookLogRepository implements PaymentWebhookLogRepository {
  private readonly entries = new Map<string, PaymentWebhookLogEntry>();

  async findByIdempotencyKey(idempotencyKey: string): Promise<PaymentWebhookLogEntry | undefined> {
    return this.entries.get(idempotencyKey);
  }

  async create(entry: Omit<PaymentWebhookLogEntry, "id" | "createdAt">): Promise<void> {
    this.entries.set(entry.idempotencyKey, {
      ...entry,
      id: crypto.randomUUID(),
      createdAt: new Date().toISOString(),
    });
  }
}

declare global {
  var __zabaviPaymentWebhookLogRepository: PaymentWebhookLogRepository | undefined;
}

async function createPaymentWebhookLogRepository(): Promise<PaymentWebhookLogRepository> {
  const { isPostgresConfigured, PostgresPaymentWebhookLogRepository } = await import(
    "@/infrastructure/payments/postgresPaymentWebhookLogRepository"
  );
  return isPostgresConfigured() ? new PostgresPaymentWebhookLogRepository() : new InMemoryPaymentWebhookLogRepository();
}

/** Stashed on `globalThis` — see `orderRepository.ts` for why. */
let repositoryPromise: Promise<PaymentWebhookLogRepository> | undefined;

function getPaymentWebhookLogRepositoryPromise(): Promise<PaymentWebhookLogRepository> {
  if (!globalThis.__zabaviPaymentWebhookLogRepository) {
    if (!repositoryPromise) {
      repositoryPromise = createPaymentWebhookLogRepository().then((repo) => {
        globalThis.__zabaviPaymentWebhookLogRepository = repo;
        return repo;
      });
    }
    return repositoryPromise;
  }
  return Promise.resolve(globalThis.__zabaviPaymentWebhookLogRepository);
}

export const paymentWebhookLogRepository: PaymentWebhookLogRepository = {
  async findByIdempotencyKey(idempotencyKey) {
    const repo = await getPaymentWebhookLogRepositoryPromise();
    return repo.findByIdempotencyKey(idempotencyKey);
  },
  async create(entry) {
    const repo = await getPaymentWebhookLogRepositoryPromise();
    return repo.create(entry);
  },
};
