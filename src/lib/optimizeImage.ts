import sharp from "sharp";
import { RESPONSIVE_IMAGE_WIDTHS } from "@/lib/responsiveImage";

/**
 * A single kit image is shown at most ~800px wide on the landing page, even
 * on a 2x retina display that's ~1600px of actual needed resolution. Admin
 * uploads have been raw camera/screenshot exports several MB each, which is
 * why the site was timing out on mobile — resize before anything is served.
 */
const MAX_DIMENSION_PX = 1600;

const OPTIMIZABLE_CONTENT_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

export function isOptimizableImage(contentType: string): boolean {
  return OPTIMIZABLE_CONTENT_TYPES.has(contentType);
}

/** Every optimized image is re-encoded to this format — see `optimizeImageBuffer`. */
export const OPTIMIZED_IMAGE_EXTENSION = "webp";

/**
 * Resizes (never upscales) and always re-encodes to WebP, regardless of the
 * input format. A lossless-PNG photo of a watercolor illustration was
 * routinely 5-10x heavier than the same picture as WebP — PNG's actual
 * purpose (crisp flat-color/transparent graphics) never applied to these
 * admin-uploaded photos in the first place. WebP supports an alpha channel
 * too, so a genuinely transparent PNG loses nothing by converting.
 */
export async function optimizeImageBuffer(input: Buffer): Promise<Buffer> {
  return sharp(input)
    .resize({ width: MAX_DIMENSION_PX, height: MAX_DIMENSION_PX, fit: "inside", withoutEnlargement: true })
    .webp({ quality: 82 })
    .toBuffer();
}

/**
 * Narrower companions of an already-optimized image, for `srcset` — see
 * `src/lib/responsiveImage.ts`. A phone showing a ~340px-wide photo has no
 * reason to download the same up-to-1600px file a desktop gets.
 *
 * Always generates every configured width, even ones not actually narrower
 * than the input (`withoutEnlargement: true` just returns it unchanged at
 * its real size then — a little duplicate disk space, not a quality or
 * correctness issue). `buildSrcSet()` has no way to know a given image's
 * real pixel width, so it always lists every configured width as a
 * candidate — skipping a file here would leave that `srcset` entry 404ing,
 * and a browser does not fall back to another candidate when the one it
 * picked fails to load (this shipped once already: every image narrower
 * than 1200px broke in production until this was fixed).
 */
export async function generateResponsiveVariants(optimized: Buffer): Promise<Array<{ width: number; buffer: Buffer }>> {
  return Promise.all(
    RESPONSIVE_IMAGE_WIDTHS.map(async (width) => ({
      width,
      buffer: await sharp(optimized).resize({ width, withoutEnlargement: true }).webp({ quality: 82 }).toBuffer(),
    })),
  );
}
