import { renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useKits } from "@/lib/useKits";
import { KitsProvider } from "@/lib/KitsContext";
import { defaultKitDetails } from "@/domain/kit/types";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("useKits — outside a KitsProvider", () => {
  it("starts loading and fetches /api/kits for itself", async () => {
    const seededKit = defaultKitDetails("christmas-magic");
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response(JSON.stringify({ kits: [seededKit] }), { status: 200 })),
    );

    const { result } = renderHook(() => useKits());

    expect(result.current.isLoading).toBe(true);
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.kits).toEqual([seededKit]);
  });
});

describe("useKits — inside a KitsProvider", () => {
  it("returns the server-seeded kits immediately, with isLoading already false", () => {
    const seededKit = defaultKitDetails("christmas-magic");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ kits: [seededKit] }), { status: 200 })));

    const { result } = renderHook(() => useKits(), {
      wrapper: ({ children }) => <KitsProvider initialKits={[seededKit]}>{children}</KitsProvider>,
    });

    expect(result.current.isLoading).toBe(false);
    expect(result.current.kits).toEqual([seededKit]);
  });

  it("never calls /api/kits itself — the seed is already as fresh as a reload would be", async () => {
    const seededKit = defaultKitDetails("christmas-magic");
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);

    renderHook(() => useKits(), {
      wrapper: ({ children }) => <KitsProvider initialKits={[seededKit]}>{children}</KitsProvider>,
    });

    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
