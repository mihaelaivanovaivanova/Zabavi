"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { KitDetails } from "@/domain/kit/types";

interface KitsContextValue {
  kits: KitDetails[];
}

const KitsContext = createContext<KitsContextValue | null>(null);

/**
 * Seeds `useKits()` with kit data already fetched server-side (see
 * src/app/page.tsx) — the very first HTML response then already carries the
 * real hero photo URL, so the browser's preload scanner can discover and
 * start fetching it immediately. Without this, every consumer rendered
 * `PlaceholderImage` through the entire initial render and only requested
 * the real photo after hydration finished AND its own client-side
 * `/api/kits` round trip resolved — measured as ~1.3s of pure "resource
 * load delay" before the LCP image even started downloading.
 *
 * Still refetches once on mount, exactly like the un-seeded `useKits()`
 * always has, so an admin edit made after this page was rendered is picked
 * up without requiring a deploy.
 */
export function KitsProvider({ initialKits, children }: { initialKits: KitDetails[]; children: ReactNode }) {
  const [kits, setKits] = useState(initialKits);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/kits")
      .then((response) => response.json())
      .then((data: { kits?: KitDetails[] }) => {
        if (!cancelled && data.kits) setKits(data.kits);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  return <KitsContext.Provider value={{ kits }}>{children}</KitsContext.Provider>;
}

/** Null outside a `KitsProvider` — `useKits()` falls back to fetching for itself in that case. */
export function useKitsContext(): KitsContextValue | null {
  return useContext(KitsContext);
}
