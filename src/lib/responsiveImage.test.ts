import { describe, expect, it } from "vitest";
import { buildSrcSet, responsiveVariantUrl } from "@/lib/responsiveImage";

describe("responsiveVariantUrl", () => {
  it("inserts the width suffix right before the extension", () => {
    expect(responsiveVariantUrl("/api/uploads/kits/abc123.webp", 480)).toBe("/api/uploads/kits/abc123-480w.webp");
  });
});

describe("buildSrcSet", () => {
  it("lists every configured width plus the full-size file as the largest candidate, for an uploaded WebP", () => {
    const srcSet = buildSrcSet("/api/uploads/kits/abc123.webp");

    expect(srcSet).toBe(
      "/api/uploads/kits/abc123-480w.webp 480w, /api/uploads/kits/abc123-800w.webp 800w, " +
        "/api/uploads/kits/abc123-1200w.webp 1200w, /api/uploads/kits/abc123.webp 1600w",
    );
  });

  it("returns undefined for a static asset outside the uploads directory", () => {
    expect(buildSrcSet("/images/lessons/aroma-na-detstvo.webp")).toBeUndefined();
  });

  it("returns undefined for a non-WebP uploaded file", () => {
    expect(buildSrcSet("/api/uploads/kits/abc123.mp4")).toBeUndefined();
  });
});
