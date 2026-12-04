import { afterEach, describe, expect, it } from "vitest";
import { POST } from "@/app/api/checkout/discount-code/validate/route";
import { discountCodeRepository } from "@/infrastructure/repositories/discountCodeRepository";

const createdIds: string[] = [];

afterEach(async () => {
  while (createdIds.length) {
    await discountCodeRepository.delete(createdIds.pop()!);
  }
});

function validateRequest(body: unknown): Request {
  return new Request("http://localhost/api/checkout/discount-code/validate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("POST /api/checkout/discount-code/validate", () => {
  it("returns the code + percent for a redeemable code, without redeeming it", async () => {
    const created = await discountCodeRepository.create({
      code: "PREVIEW10",
      discountPercent: 10,
      maxUses: 1,
      startsAt: null,
      expiresAt: null,
      isActive: true,
    });
    createdIds.push(created.id);

    const response = await POST(validateRequest({ code: "preview10" }));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body).toEqual({ code: "PREVIEW10", discountPercent: 10 });
    expect(await discountCodeRepository.findById(created.id)).toMatchObject({ usedCount: 0 });
  });

  it("returns 422 for an unknown code", async () => {
    const response = await POST(validateRequest({ code: "NOPE" }));
    expect(response.status).toBe(422);
  });

  it("returns 422 for a malformed body", async () => {
    const response = await POST(validateRequest({}));
    expect(response.status).toBe(422);
  });
});
