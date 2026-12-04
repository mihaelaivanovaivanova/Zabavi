import { afterEach, describe, expect, it } from "vitest";
import { GET, POST } from "@/app/api/admin/discount-codes/route";
import { discountCodeRepository } from "@/infrastructure/repositories/discountCodeRepository";

const createdIds: string[] = [];

afterEach(async () => {
  while (createdIds.length) {
    await discountCodeRepository.delete(createdIds.pop()!);
  }
});

function postRequest(body: unknown): Request {
  return new Request("http://localhost/api/admin/discount-codes", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

const VALID_BODY = {
  code: "AUTUMN15",
  discountPercent: 15,
  maxUses: 50,
  startsAt: null,
  expiresAt: null,
  isActive: true,
};

describe("GET /api/admin/discount-codes", () => {
  it("lists every discount code", async () => {
    const created = await discountCodeRepository.create(VALID_BODY);
    createdIds.push(created.id);

    const response = await GET();
    const body = await response.json();

    expect(body.discountCodes).toContainEqual(expect.objectContaining({ code: "AUTUMN15" }));
  });
});

describe("POST /api/admin/discount-codes", () => {
  it("creates a discount code with usedCount starting at 0", async () => {
    const response = await POST(postRequest(VALID_BODY));
    const body = await response.json();
    createdIds.push(body.discountCode.id);

    expect(response.status).toBe(201);
    expect(body.discountCode).toMatchObject({ code: "AUTUMN15", discountPercent: 15, maxUses: 50, usedCount: 0 });
  });

  it("rejects a duplicate code, case-insensitively", async () => {
    const created = await discountCodeRepository.create(VALID_BODY);
    createdIds.push(created.id);

    const response = await POST(postRequest({ ...VALID_BODY, code: "autumn15" }));
    expect(response.status).toBe(400);
  });

  it("rejects a discount percent outside 0.01–100", async () => {
    const response = await POST(postRequest({ ...VALID_BODY, code: "BAD1", discountPercent: 150 }));
    expect(response.status).toBe(400);
  });

  it("rejects maxUses below 1", async () => {
    const response = await POST(postRequest({ ...VALID_BODY, code: "BAD2", maxUses: 0 }));
    expect(response.status).toBe(400);
  });

  it("rejects an expiresAt before startsAt", async () => {
    const response = await POST(
      postRequest({ ...VALID_BODY, code: "BAD3", startsAt: "2026-06-01", expiresAt: "2026-01-01" }),
    );
    expect(response.status).toBe(400);
  });
});
