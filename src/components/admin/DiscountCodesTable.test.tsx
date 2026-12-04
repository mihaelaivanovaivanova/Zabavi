import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DiscountCodesTable } from "@/components/admin/DiscountCodesTable";
import type { DiscountCode } from "@/domain/discountCode/types";

const mockRefresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: mockRefresh }) }));

afterEach(() => {
  vi.unstubAllGlobals();
  mockRefresh.mockClear();
});

function makeCode(overrides: Partial<DiscountCode> = {}): DiscountCode {
  return {
    id: "code-1",
    code: "SPRING10",
    discountPercent: 10,
    maxUses: 50,
    usedCount: 5,
    startsAt: null,
    expiresAt: null,
    isActive: true,
    createdAt: new Date().toISOString(),
    ...overrides,
  };
}

describe("DiscountCodesTable", () => {
  it("lists existing codes with their usage and status", () => {
    render(<DiscountCodesTable initialDiscountCodes={[makeCode()]} />);

    expect(screen.getByText("SPRING10")).toBeInTheDocument();
    expect(screen.getByText("10%")).toBeInTheDocument();
    expect(screen.getByText("5 / 50")).toBeInTheDocument();
    expect(screen.getByText("Активен сега")).toBeInTheDocument();
  });

  it("shows an empty state when there are no codes", () => {
    render(<DiscountCodesTable initialDiscountCodes={[]} />);
    expect(screen.getByText("Няма създадени промо кодове.")).toBeInTheDocument();
  });

  it("creates a new code and refreshes on success", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: true, status: 201, json: async () => ({ discountCode: makeCode() }) }),
    );

    render(<DiscountCodesTable initialDiscountCodes={[]} />);

    fireEvent.click(screen.getByRole("button", { name: "Нов код" }));
    fireEvent.change(screen.getByLabelText("Код"), { target: { value: "NEW20" } });
    fireEvent.click(screen.getByRole("button", { name: "Запази" }));

    await waitFor(() => expect(mockRefresh).toHaveBeenCalled());
    expect(fetch).toHaveBeenCalledWith(
      "/api/admin/discount-codes",
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("shows field-level errors returned by the API instead of refreshing", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        json: async () => ({ error: "Невалидни данни.", issues: { fieldErrors: { code: ["Вече съществува код с това име."] } } }),
      }),
    );

    render(<DiscountCodesTable initialDiscountCodes={[]} />);

    fireEvent.click(screen.getByRole("button", { name: "Нов код" }));
    fireEvent.change(screen.getByLabelText("Код"), { target: { value: "SPRING10" } });
    fireEvent.click(screen.getByRole("button", { name: "Запази" }));

    await waitFor(() => expect(screen.getByText("Вече съществува код с това име.")).toBeInTheDocument());
    expect(mockRefresh).not.toHaveBeenCalled();
  });

  it("opens the edit form pre-filled with the row's data and PATCHes on submit", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ discountCode: makeCode() }) }),
    );

    render(<DiscountCodesTable initialDiscountCodes={[makeCode()]} />);

    fireEvent.click(screen.getByRole("button", { name: "Редактирай" }));
    expect(screen.getByDisplayValue("SPRING10")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Запази" }));

    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith("/api/admin/discount-codes/code-1", expect.objectContaining({ method: "PATCH" })),
    );
  });

  it("asks for confirmation before deleting, and skips the request when cancelled", () => {
    vi.stubGlobal("fetch", vi.fn());
    vi.spyOn(window, "confirm").mockReturnValue(false);

    render(<DiscountCodesTable initialDiscountCodes={[makeCode()]} />);
    fireEvent.click(screen.getByRole("button", { name: "Изтрий" }));

    expect(window.confirm).toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("deletes the code and refreshes once confirmed", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({ success: true }) }));
    vi.spyOn(window, "confirm").mockReturnValue(true);

    render(<DiscountCodesTable initialDiscountCodes={[makeCode()]} />);
    fireEvent.click(screen.getByRole("button", { name: "Изтрий" }));

    await waitFor(() => expect(mockRefresh).toHaveBeenCalled());
    expect(fetch).toHaveBeenCalledWith("/api/admin/discount-codes/code-1", expect.objectContaining({ method: "DELETE" }));
  });
});
