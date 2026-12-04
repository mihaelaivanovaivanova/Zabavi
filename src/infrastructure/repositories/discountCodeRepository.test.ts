import { describe, expect, it } from "vitest";
import { InMemoryDiscountCodeRepository } from "@/infrastructure/repositories/discountCodeRepository";
import type { DiscountCodeDraft } from "@/domain/discountCode/types";

function makeDraft(overrides: Partial<DiscountCodeDraft> = {}): DiscountCodeDraft {
  return {
    code: "SPRING10",
    discountPercent: 10,
    maxUses: 2,
    startsAt: null,
    expiresAt: null,
    isActive: true,
    ...overrides,
  };
}

describe("InMemoryDiscountCodeRepository", () => {
  it("finds a code case-insensitively", async () => {
    const repo = new InMemoryDiscountCodeRepository();
    await repo.create(makeDraft({ code: "Spring10" }));

    expect(await repo.findByCode("spring10")).toMatchObject({ code: "Spring10" });
    expect(await repo.findByCode("SPRING10")).toMatchObject({ code: "Spring10" });
  });

  it("redeemIfValid increments usedCount and returns the updated code", async () => {
    const repo = new InMemoryDiscountCodeRepository();
    const created = await repo.create(makeDraft());

    const redeemed = await repo.redeemIfValid("SPRING10", new Date());

    expect(redeemed?.usedCount).toBe(1);
    expect(await repo.findById(created.id)).toMatchObject({ usedCount: 1 });
  });

  it("redeemIfValid refuses once maxUses is reached, even on the exact last valid attempt", async () => {
    const repo = new InMemoryDiscountCodeRepository();
    await repo.create(makeDraft({ maxUses: 1 }));

    const first = await repo.redeemIfValid("SPRING10", new Date());
    expect(first?.usedCount).toBe(1);

    const second = await repo.redeemIfValid("SPRING10", new Date());
    expect(second).toBeUndefined();
  });

  it("redeemIfValid refuses an inactive code", async () => {
    const repo = new InMemoryDiscountCodeRepository();
    await repo.create(makeDraft({ isActive: false }));

    expect(await repo.redeemIfValid("SPRING10", new Date())).toBeUndefined();
  });

  it("redeemIfValid refuses a code outside its date window", async () => {
    const repo = new InMemoryDiscountCodeRepository();
    await repo.create(makeDraft({ expiresAt: "2020-01-01" }));

    expect(await repo.redeemIfValid("SPRING10", new Date("2026-06-01"))).toBeUndefined();
  });

  it("redeemIfValid returns undefined for an unknown code", async () => {
    const repo = new InMemoryDiscountCodeRepository();
    expect(await repo.redeemIfValid("DOES-NOT-EXIST", new Date())).toBeUndefined();
  });

  it("update refuses nothing itself — callers (API routes) enforce maxUses >= usedCount", async () => {
    const repo = new InMemoryDiscountCodeRepository();
    const created = await repo.create(makeDraft());
    await repo.redeemIfValid("SPRING10", new Date());

    const updated = await repo.update(created.id, makeDraft({ maxUses: 5 }));

    expect(updated?.usedCount).toBe(1);
    expect(updated?.maxUses).toBe(5);
  });

  it("delete removes the code so findById/findByCode no longer see it", async () => {
    const repo = new InMemoryDiscountCodeRepository();
    const created = await repo.create(makeDraft());

    await repo.delete(created.id);

    expect(await repo.findById(created.id)).toBeUndefined();
    expect(await repo.findByCode("SPRING10")).toBeUndefined();
  });
});
