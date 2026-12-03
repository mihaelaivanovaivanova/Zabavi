import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

function stubLocation(href: string) {
  const url = new URL(href);
  Object.defineProperty(window, "location", {
    value: { href: url.href, hostname: url.hostname, search: url.search, pathname: url.pathname },
    writable: true,
    configurable: true,
  });
}

beforeEach(() => {
  delete window.fbq;
  delete window._fbq;
  document.head.querySelectorAll("script").forEach((script) => script.remove());
  window.sessionStorage.clear();
  stubLocation("https://zabavi.bg/");
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("loadMetaPixel", () => {
  it("does nothing when no pixel ID is configured", async () => {
    const { loadMetaPixel } = await import("@/lib/metaPixel");
    loadMetaPixel();

    expect(window.fbq).toBeUndefined();
    expect(document.head.querySelector('script[src*="fbevents.js"]')).toBeNull();
  });

  it("injects the fbevents script and initializes fbq once a pixel ID is configured", async () => {
    vi.stubEnv("NEXT_PUBLIC_META_PIXEL_ID", "1234567890");
    const { loadMetaPixel } = await import("@/lib/metaPixel");

    loadMetaPixel();

    expect(window.fbq).toBeTypeOf("function");
    expect(document.head.querySelector('script[src*="fbevents.js"]')).not.toBeNull();
    expect(window.fbq?.queue).toEqual([
      ["init", "1234567890"],
      ["track", "PageView"],
    ]);
  });

  it("is idempotent — calling it again does not inject a second script", async () => {
    vi.stubEnv("NEXT_PUBLIC_META_PIXEL_ID", "1234567890");
    const { loadMetaPixel } = await import("@/lib/metaPixel");

    loadMetaPixel();
    loadMetaPixel();

    expect(document.head.querySelectorAll('script[src*="fbevents.js"]')).toHaveLength(1);
  });

  it("never loads on any hostname other than the real production domain", async () => {
    stubLocation("http://localhost:3000/");
    vi.stubEnv("NEXT_PUBLIC_META_PIXEL_ID", "1234567890");
    const { loadMetaPixel } = await import("@/lib/metaPixel");

    loadMetaPixel();

    expect(window.fbq).toBeUndefined();
    expect(document.head.querySelector('script[src*="fbevents.js"]')).toBeNull();
  });

  it("does not load when the ?zabavi_no_pixel=1 test-mode flag is present in the URL", async () => {
    stubLocation("https://zabavi.bg/?zabavi_no_pixel=1");
    vi.stubEnv("NEXT_PUBLIC_META_PIXEL_ID", "1234567890");
    const { loadMetaPixel } = await import("@/lib/metaPixel");

    loadMetaPixel();

    expect(window.fbq).toBeUndefined();
  });
});

describe("isProductionHostname", () => {
  it("matches only the real production domain", async () => {
    const { isProductionHostname } = await import("@/lib/metaPixel");

    expect(isProductionHostname("zabavi.bg")).toBe(true);
    expect(isProductionHostname("www.zabavi.bg")).toBe(false);
    expect(isProductionHostname("localhost")).toBe(false);
  });
});

describe("trackMetaPixelEvent", () => {
  it("does nothing if the Pixel hasn't loaded", async () => {
    const { trackMetaPixelEvent } = await import("@/lib/metaPixel");

    expect(() => trackMetaPixelEvent("ViewContent")).not.toThrow();
  });

  it("forwards the event and params to fbq once the Pixel has loaded", async () => {
    vi.stubEnv("NEXT_PUBLIC_META_PIXEL_ID", "1234567890");
    const { loadMetaPixel, trackMetaPixelEvent } = await import("@/lib/metaPixel");
    loadMetaPixel();

    trackMetaPixelEvent("AddToCart", { value: 49.99, currency: "EUR" });

    expect(window.fbq?.queue).toContainEqual(["track", "AddToCart", { value: 49.99, currency: "EUR" }]);
  });

  it("stays silent once the ?zabavi_no_pixel=1 test-mode flag has been set, even if fbq exists", async () => {
    vi.stubEnv("NEXT_PUBLIC_META_PIXEL_ID", "1234567890");
    const { loadMetaPixel, trackMetaPixelEvent } = await import("@/lib/metaPixel");
    loadMetaPixel();
    const queueLengthBefore = window.fbq?.queue?.length ?? 0;

    stubLocation("https://zabavi.bg/?zabavi_no_pixel=1");
    trackMetaPixelEvent("AddToCart");

    expect(window.fbq?.queue).toHaveLength(queueLengthBefore);
  });
});

describe("trackMetaPixelEventOnce", () => {
  it("fires once per dedupe key, and skips a second call with the same key", async () => {
    vi.stubEnv("NEXT_PUBLIC_META_PIXEL_ID", "1234567890");
    const { loadMetaPixel, trackMetaPixelEventOnce } = await import("@/lib/metaPixel");
    loadMetaPixel();
    const queueLengthBefore = window.fbq?.queue?.length ?? 0;

    trackMetaPixelEventOnce("order-123", "Purchase", { value: 49.99 });
    trackMetaPixelEventOnce("order-123", "Purchase", { value: 49.99 });

    expect(window.fbq?.queue).toHaveLength(queueLengthBefore + 1);
  });

  it("fires again for a different dedupe key", async () => {
    vi.stubEnv("NEXT_PUBLIC_META_PIXEL_ID", "1234567890");
    const { loadMetaPixel, trackMetaPixelEventOnce } = await import("@/lib/metaPixel");
    loadMetaPixel();
    const queueLengthBefore = window.fbq?.queue?.length ?? 0;

    trackMetaPixelEventOnce("order-123", "Purchase");
    trackMetaPixelEventOnce("order-456", "Purchase");

    expect(window.fbq?.queue).toHaveLength(queueLengthBefore + 2);
  });
});
