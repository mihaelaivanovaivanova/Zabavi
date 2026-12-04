import { afterEach, describe, expect, it } from "vitest";
import { findValidDiscountCode, redeemDiscountCode } from "@/infrastructure/discountCodes/discountCodeService";
import { discountCodeRepository } from "@/infrastructure/repositories/discountCodeRepository";

const createdIds: string[] = [];

afterEach(async () => {
  while (createdIds.length) {
    await discountCodeRepository.delete(createdIds.pop()!);
  }
});

async function makeCode(overrides: Partial<Parameters<typeof discountCodeRepository.create>[0]> = {}) {
  const created = await discountCodeRepository.create({
    code: "WELCOME5",
    discountPercent: 5,
    maxUses: 1,
    startsAt: null,
    expiresAt: null,
    isActive: true,
    ...overrides,
  });
  createdIds.push(created.id);
  return created;
}

describe("findValidDiscountCode", () => {
  it("returns the code when it's currently redeemable", async () => {
    await makeCode();
    expect(await findValidDiscountCode("welcome5")).toMatchObject({ code: "WELCOME5", discountPercent: 5 });
  });

  it("returns null for an unknown code", async () => {
    expect(await findValidDiscountCode("NOPE")).toBeNull();
  });

  it("returns null without redeeming — usedCount stays untouched", async () => {
    const created = await makeCode();

    await findValidDiscountCode("WELCOME5");
    await findValidDiscountCode("WELCOME5");

    expect(await discountCodeRepository.findById(created.id)).toMatchObject({ usedCount: 0 });
  });

  it("returns null for an inactive code", async () => {
    await makeCode({ isActive: false });
    expect(await findValidDiscountCode("WELCOME5")).toBeNull();
  });
});

describe("redeemDiscountCode", () => {
  it("redeems a valid code exactly once, incrementing usedCount", async () => {
    const created = await makeCode({ maxUses: 2 });

    const redeemed = await redeemDiscountCode("WELCOME5");

    expect(redeemed).toMatchObject({ code: "WELCOME5" });
    expect(await discountCodeRepository.findById(created.id)).toMatchObject({ usedCount: 1 });
  });

  it("returns null once a single-use code has already been spent, instead of re-redeeming it", async () => {
    await makeCode({ maxUses: 1 });

    const first = await redeemDiscountCode("WELCOME5");
    const second = await redeemDiscountCode("WELCOME5");

    expect(first).not.toBeNull();
    expect(second).toBeNull();
  });
});
