import { afterEach, describe, expect, it } from "vitest";
import { DELETE, PATCH } from "@/app/api/admin/discount-codes/[id]/route";
import { discountCodeRepository } from "@/infrastructure/repositories/discountCodeRepository";

const createdIds: string[] = [];

afterEach(async () => {
  while (createdIds.length) {
    await discountCodeRepository.delete(createdIds.pop()!);
  }
});

function patchRequest(body: unknown): Request {
  return new Request("http://localhost/api/admin/discount-codes/x", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

const VALID_BODY = {
  code: "WINTER20",
  discountPercent: 20,
  maxUses: 10,
  startsAt: null,
  expiresAt: null,
  isActive: true,
};

describe("PATCH /api/admin/discount-codes/[id]", () => {
  it("updates an existing discount code", async () => {
    const created = await discountCodeRepository.create(VALID_BODY);
    createdIds.push(created.id);

    const response = await PATCH(patchRequest({ ...VALID_BODY, discountPercent: 25 }), {
      params: Promise.resolve({ id: created.id }),
    });
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.discountCode.discountPercent).toBe(25);
  });

  it("returns 404 for an unknown id", async () => {
    const response = await PATCH(patchRequest(VALID_BODY), { params: Promise.resolve({ id: "missing" }) });
    expect(response.status).toBe(404);
  });

  it("rejects renaming to a code another discount code already uses", async () => {
    const first = await discountCodeRepository.create(VALID_BODY);
    const second = await discountCodeRepository.create({ ...VALID_BODY, code: "SPRING5", discountPercent: 5 });
    createdIds.push(first.id, second.id);

    const response = await PATCH(patchRequest({ ...VALID_BODY, code: "winter20" }), {
      params: Promise.resolve({ id: second.id }),
    });
    expect(response.status).toBe(400);
  });

  it("allows keeping its own code unchanged (not a false 'duplicate' against itself)", async () => {
    const created = await discountCodeRepository.create(VALID_BODY);
    createdIds.push(created.id);

    const response = await PATCH(patchRequest(VALID_BODY), { params: Promise.resolve({ id: created.id }) });
    expect(response.status).toBe(200);
  });

  it("rejects lowering maxUses below the current usedCount", async () => {
    const created = await discountCodeRepository.create(VALID_BODY);
    createdIds.push(created.id);
    await discountCodeRepository.redeemIfValid("WINTER20", new Date());
    await discountCodeRepository.redeemIfValid("WINTER20", new Date());

    const response = await PATCH(patchRequest({ ...VALID_BODY, maxUses: 1 }), {
      params: Promise.resolve({ id: created.id }),
    });
    expect(response.status).toBe(400);
  });
});

describe("DELETE /api/admin/discount-codes/[id]", () => {
  it("deletes the discount code", async () => {
    const created = await discountCodeRepository.create(VALID_BODY);

    const response = await DELETE(new Request("http://localhost/api/admin/discount-codes/x", { method: "DELETE" }), {
      params: Promise.resolve({ id: created.id }),
    });

    expect(response.status).toBe(200);
    expect(await discountCodeRepository.findById(created.id)).toBeUndefined();
  });
});
