"use client";

import { createContext, useContext, type ReactNode } from "react";
import type { KitDetails } from "@/domain/kit/types";

interface KitsContextValue {
  kits: KitDetails[];
}

const KitsContext = createContext<KitsContextValue | null>(null);

/**
 * Seeds `useKits()` with kit data already fetched server-side, fresh, on
 * every request (see `src/app/page.tsx` — the page itself has no caching,
 * so this is never a stale build-time snapshot). The very first HTML
 * response then already carries the real hero photo URL, so the browser's
 * preload scanner can discover and start fetching it immediately. Without
 * this, every consumer rendered `PlaceholderImage` through the entire
 * initial render and only requested the real photo after hydration
 * finished AND its own client-side `/api/kits` round trip resolved —
 * measured as ~1.3s of pure "resource load delay" before the LCP image
 * even started downloading.
 *
 * Deliberately does not also refetch `/api/kits` on mount: the seed is
 * already as fresh as a reload would be, so doing that would just double
 * the DB load behind every single home-page view for no real benefit.
 */
export function KitsProvider({ initialKits, children }: { initialKits: KitDetails[]; children: ReactNode }) {
  return <KitsContext.Provider value={{ kits: initialKits }}>{children}</KitsContext.Provider>;
}

/** Null outside a `KitsProvider` — `useKits()` falls back to fetching for itself in that case. */
export function useKitsContext(): KitsContextValue | null {
  return useContext(KitsContext);
}
