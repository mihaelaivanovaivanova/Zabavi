import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { generateResponsiveVariants, isOptimizableImage, optimizeImageBuffer } from "@/lib/optimizeImage";

describe("isOptimizableImage", () => {
  it("accepts jpeg/png/webp and rejects everything else", () => {
    expect(isOptimizableImage("image/png")).toBe(true);
    expect(isOptimizableImage("image/jpeg")).toBe(true);
    expect(isOptimizableImage("image/webp")).toBe(true);
    expect(isOptimizableImage("image/gif")).toBe(false);
    expect(isOptimizableImage("video/mp4")).toBe(false);
  });
});

describe("optimizeImageBuffer", () => {
  it("downsizes an oversized PNG to the max dimension, re-encodes it as WebP, and shrinks its byte size", async () => {
    const oversized = await sharp({
      create: { width: 3000, height: 2000, channels: 4, background: { r: 200, g: 100, b: 50, alpha: 1 } },
    })
      .png()
      .toBuffer();

    const optimized = await optimizeImageBuffer(oversized);
    const metadata = await sharp(optimized).metadata();

    expect(metadata.format).toBe("webp");
    expect(metadata.width).toBeLessThanOrEqual(1600);
    expect(metadata.height).toBeLessThanOrEqual(1600);
    expect(optimized.length).toBeLessThan(oversized.length);
  });

  it("re-encodes a JPEG as WebP without upscaling an image already smaller than the max dimension", async () => {
    const small = await sharp({
      create: { width: 400, height: 300, channels: 3, background: { r: 10, g: 20, b: 30 } },
    })
      .jpeg()
      .toBuffer();

    const optimized = await optimizeImageBuffer(small);
    const metadata = await sharp(optimized).metadata();

    expect(metadata.format).toBe("webp");
    expect(metadata.width).toBe(400);
    expect(metadata.height).toBe(300);
  });

  it("preserves transparency when converting a PNG with an alpha channel to WebP", async () => {
    const transparentPng = await sharp({
      create: { width: 200, height: 200, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
    })
      .png()
      .toBuffer();

    const optimized = await optimizeImageBuffer(transparentPng);
    const metadata = await sharp(optimized).metadata();

    expect(metadata.format).toBe("webp");
    expect(metadata.hasAlpha).toBe(true);
  });
});

describe("generateResponsiveVariants", () => {
  it("produces a narrower WebP for every configured width below the image's actual width", async () => {
    const wide = await sharp({
      create: { width: 1600, height: 1200, channels: 3, background: { r: 10, g: 20, b: 30 } },
    })
      .webp()
      .toBuffer();

    const variants = await generateResponsiveVariants(wide);

    expect(variants.map((variant) => variant.width)).toEqual([480, 800, 1200]);
    for (const variant of variants) {
      const metadata = await sharp(variant.buffer).metadata();
      expect(metadata.format).toBe("webp");
      expect(metadata.width).toBe(variant.width);
    }
  });

  it("still produces every configured width even for a source narrower than some of them, without upscaling", async () => {
    // Every width buildSrcSet() lists must exist as a real file — it has no
    // way to know a given image's actual pixel width, so skipping any
    // configured width here would leave that srcset entry 404ing in the
    // browser (which does not fall back to another candidate on failure).
    const small = await sharp({
      create: { width: 600, height: 400, channels: 3, background: { r: 10, g: 20, b: 30 } },
    })
      .webp()
      .toBuffer();

    const variants = await generateResponsiveVariants(small);

    expect(variants.map((variant) => variant.width)).toEqual([480, 800, 1200]);
    const widerVariant = variants.find((variant) => variant.width === 1200)!;
    const metadata = await sharp(widerVariant.buffer).metadata();
    expect(metadata.width).toBe(600); // not upscaled to 1200
  });
});
