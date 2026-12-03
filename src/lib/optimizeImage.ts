import sharp from "sharp";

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
