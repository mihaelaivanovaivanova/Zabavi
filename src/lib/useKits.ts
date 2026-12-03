"use client";

import { useEffect, useState } from "react";
import type { KitDetails } from "@/domain/kit/types";
import { useKitsContext } from "@/lib/KitsContext";

/**
 * Public, read-only per-kit price/photo data. Inside a `KitsProvider` (see
 * `src/app/page.tsx`), returns its server-seeded data immediately —
 * `isLoading` is never true there. Outside one (e.g. the checkout page),
 * falls back to fetching `/api/kits` for itself, exactly as before.
 */
export function useKits(): { kits: KitDetails[]; isLoading: boolean } {
  const seeded = useKitsContext();
  const [kits, setKits] = useState<KitDetails[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    if (seeded) return;
    let cancelled = false;
    fetch("/api/kits")
      .then((response) => response.json())
      .then((data: { kits?: KitDetails[] }) => {
        if (!cancelled) setKits(data.kits ?? []);
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- deliberately a mount-only effect; `seeded` flips this fetch on/off, it doesn't re-run as its identity changes
  }, []);

  if (seeded) return { kits: seeded.kits, isLoading: false };
  return { kits, isLoading };
}
