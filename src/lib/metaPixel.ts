/**
 * Meta Pixel loader — same approach as smisul.bg's `analytics.ts`: a
 * build-time env var (`NEXT_PUBLIC_META_PIXEL_ID`), no admin-panel setting
 * (smisul.bg doesn't have one either, it's purely an env var there too), and
 * the script never loads until the visitor has granted "marketing" cookie
 * consent — see `CookieConsentContext`. Unlike smisul.bg, there is no real
 * pixel ID to fall back to yet, so an unset env var means the pixel simply
 * never loads (a safe no-op), rather than inventing one.
 *
 * It also never loads outside the real production hostname — local dev,
 * Railway preview deploys, etc. all share the same env var, so without this
 * a manual test anywhere but zabavi.bg would still fire real events against
 * the production Pixel ID (this happened: a manually-tested order was
 * attributed to Meta as a genuine Purchase).
 */

import { useSyncExternalStore } from "react";
import { siteConfig } from "@/config/site";

declare global {
  interface Window {
    fbq?: ((...args: unknown[]) => void) & {
      callMethod?: (...args: unknown[]) => void;
      queue?: unknown[];
      push?: unknown;
      loaded?: boolean;
      version?: string;
    };
    _fbq?: unknown;
  }
}

const META_PIXEL_ID = process.env.NEXT_PUBLIC_META_PIXEL_ID?.trim() ?? "";
const PRODUCTION_HOSTNAME = new URL(siteConfig.brand.url).hostname;

/**
 * Manual testing directly on the production site (e.g. a real checkout run
 * to confirm iCard/BOX NOW end to end) must not count as a real ad
 * conversion either. Visiting `https://zabavi.bg/?zabavi_no_pixel=1` once
 * disables the Pixel for the rest of that browser tab's session — no code
 * change or deploy needed, and every other part of the site (cart, order
 * creation, email) behaves completely normally.
 */
const TEST_MODE_QUERY_PARAM = "zabavi_no_pixel";
const TEST_MODE_STORAGE_KEY = "zabavi-pixel-disabled-for-session";

function isTestModeActive(): boolean {
  if (typeof window === "undefined") return false;
  try {
    if (new URLSearchParams(window.location.search).get(TEST_MODE_QUERY_PARAM) === "1") {
      window.sessionStorage.setItem(TEST_MODE_STORAGE_KEY, "1");
    }
    return window.sessionStorage.getItem(TEST_MODE_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

export function isProductionHostname(hostname: string): boolean {
  return hostname === PRODUCTION_HOSTNAME;
}

let loaded = false;

/**
 * Fired on `window` the moment `window.fbq` becomes callable, so anything
 * that needs to react to the Pixel becoming ready (see `usePixelReady`)
 * doesn't have to poll — consent can be granted well after a component that
 * wants to fire an event has already mounted (e.g. landing directly on
 * /checkout and accepting the cookie banner there), and nothing else makes
 * that component revisit the question on its own.
 */
const PIXEL_READY_EVENT = "zabavi:meta-pixel-ready";

export function loadMetaPixel(): void {
  if (loaded || !META_PIXEL_ID || typeof window === "undefined") return;
  if (!isProductionHostname(window.location.hostname) || isTestModeActive()) return;
  loaded = true;

  const fbq: NonNullable<Window["fbq"]> = (...args: unknown[]) => {
    if (fbq.callMethod) {
      fbq.callMethod(...args);
    } else {
      (fbq.queue as unknown[]).push(args);
    }
  };
  fbq.queue = [];
  fbq.push = fbq;
  fbq.loaded = true;
  fbq.version = "2.0";
  window.fbq = fbq;
  window._fbq = fbq;
  window.dispatchEvent(new Event(PIXEL_READY_EVENT));

  const script = document.createElement("script");
  script.async = true;
  script.src = "https://connect.facebook.net/en_US/fbevents.js";
  document.head.appendChild(script);

  window.fbq("init", META_PIXEL_ID);
  window.fbq("track", "PageView");
}

/**
 * Fires a standard/custom Pixel event (ViewContent, AddToCart,
 * InitiateCheckout, Purchase, ...). A no-op whenever the Pixel hasn't
 * loaded (consent not granted yet, wrong hostname) or test mode is active —
 * same queuing behavior as the base snippet applies once `fbq` exists, so
 * nothing needs to buffer calls made before that. Returns whether the event
 * actually reached `fbq`, so a caller that must fire exactly once (see
 * `usePixelReady`) knows whether it can stop retrying.
 */
export function trackMetaPixelEvent(eventName: string, params?: Record<string, unknown>): boolean {
  if (typeof window === "undefined" || !window.fbq || isTestModeActive()) return false;
  window.fbq("track", eventName, params);
  return true;
}

function subscribeToPixelReady(onChange: () => void): () => void {
  window.addEventListener(PIXEL_READY_EVENT, onChange);
  return () => window.removeEventListener(PIXEL_READY_EVENT, onChange);
}

function getPixelReadySnapshot(): boolean {
  return typeof window !== "undefined" && Boolean(window.fbq);
}

function getPixelReadyServerSnapshot(): boolean {
  return false;
}

/**
 * Reactive signal for whether the Pixel is ready to accept a `track` call
 * right now. A plain "have I already fired this" ref (see CheckoutForm's
 * InitiateCheckout effect) has no way to know to retry once `window.fbq`
 * shows up later than the component's own mount — listing this hook's
 * return value in that effect's dependency array is what makes it retry
 * the moment consent is granted and the Pixel loads. `useSyncExternalStore`
 * (rather than a manual useState+useEffect pair) matters here specifically
 * because it re-checks `getPixelReadySnapshot` immediately after
 * subscribing: without that, the Pixel becoming ready in the gap between
 * this hook's initial render and its listener actually attaching would be
 * missed forever, since `loadMetaPixel()` dispatches the readiness event
 * only once.
 */
export function usePixelReady(): boolean {
  return useSyncExternalStore(subscribeToPixelReady, getPixelReadySnapshot, getPixelReadyServerSnapshot);
}

/** Exposed for tests only — lets a test simulate the Pixel becoming ready without going through loadMetaPixel()'s env/hostname checks. */
export function __dispatchPixelReadyForTests(): void {
  window.dispatchEvent(new Event(PIXEL_READY_EVENT));
}

/**
 * Like `trackMetaPixelEvent`, but fires at most once per `dedupeKey` for the
 * whole browser tab session (sessionStorage) — for events that must never
 * double-fire for the same real-world action, e.g. `Purchase` for a given
 * order ID, even across a re-render or a page reload.
 */
export function trackMetaPixelEventOnce(dedupeKey: string, eventName: string, params?: Record<string, unknown>): void {
  if (typeof window === "undefined") return;
  const storageKey = `zabavi-pixel-fired-${dedupeKey}`;
  try {
    if (window.sessionStorage.getItem(storageKey)) return;
    window.sessionStorage.setItem(storageKey, "1");
  } catch {
    // sessionStorage unavailable — fall through and fire anyway, rather than silently losing the event.
  }
  trackMetaPixelEvent(eventName, params);
}

/** Exposed for tests only — production code never needs to "un-load" a pixel mid-session. */
export function __resetMetaPixelForTests(): void {
  loaded = false;
}
