import { describe, expect, it } from "vitest";
import { redactIcardPayload } from "@/infrastructure/payments/icard/redactIcardPayload";

describe("redactIcardPayload", () => {
  it("redacts card tokens, CVC and expiry fields regardless of nesting depth", () => {
    const result = redactIcardPayload({
      Signature: "abc123",
      CardData: { Pan: "4111111111111234", CVV: "123", ExpMonth: "12", ExpYear: "2030", Type: "Visa" },
      Operation: { StoreCard: { CardToken: "secret-token" } },
    }) as Record<string, unknown>;

    expect(result.Signature).toBe("[REDACTED]");
    const cardData = result.CardData as Record<string, unknown>;
    expect(cardData.CVV).toBe("[REDACTED]");
    expect(cardData.ExpMonth).toBe("[REDACTED]");
    expect(cardData.ExpYear).toBe("[REDACTED]");
    expect(cardData.Type).toBe("Visa");
    const operation = (result.Operation as Record<string, unknown>).StoreCard as Record<string, unknown>;
    expect(operation.CardToken).toBe("[REDACTED]");
  });

  it("masks a PAN down to its last 4 digits instead of redacting it fully", () => {
    const result = redactIcardPayload({ CardData: { Pan: "4111 1111 1111 1234" } }) as Record<string, unknown>;
    const cardData = result.CardData as Record<string, unknown>;
    expect(cardData.Pan).toBe("************1234");
  });

  it("leaves ordinary fields (order id, status, amounts) untouched", () => {
    const result = redactIcardPayload({
      Payment: { OrderId: "order-1", Status: "success", Sum: { Amount: "25.50", Currency: "978" } },
    });
    expect(result).toEqual({
      Payment: { OrderId: "order-1", Status: "success", Sum: { Amount: "25.50", Currency: "978" } },
    });
  });

  it("passes through non-object payloads unchanged", () => {
    expect(redactIcardPayload(null)).toBeNull();
    expect(redactIcardPayload("plain string")).toBe("plain string");
  });
});
