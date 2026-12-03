import { readdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { OPTIMIZED_IMAGE_EXTENSION, generateResponsiveVariants, isOptimizableImage, optimizeImageBuffer } from "@/lib/optimizeImage";
import { optimizeVideoBuffer } from "@/lib/optimizeVideo";
import { responsiveVariantUrl } from "@/lib/responsiveImage";
import { UPLOADS_DIR } from "@/lib/uploads";
import { product } from "@/config/site";
import { kitRepository } from "@/infrastructure/repositories/kitRepository";
import type { KitImage } from "@/domain/kit/types";

const CONTENT_TYPE_BY_EXTENSION: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
};

const UPLOADS_URL_PREFIX = "/api/uploads/kits/";

/** A file this same endpoint generated as a narrower `srcset` companion (see responsiveImage.ts) — a derived artifact, not a primary upload to re-process on its own. */
const RESPONSIVE_VARIANT_PATTERN = /-\d+w\.[a-z0-9]+$/;

async function writeResponsiveVariants(url: string, optimized: Buffer): Promise<void> {
  const variants = await generateResponsiveVariants(optimized);
  await Promise.all(
    variants.map((variant) => {
      const variantFilename = responsiveVariantUrl(url, variant.width).slice(UPLOADS_URL_PREFIX.length);
      return writeFile(path.join(/* turbopackIgnore: true */ UPLOADS_DIR, variantFilename), variant.buffer);
    }),
  );
}

function renameImage(image: KitImage | null, renameMap: Map<string, string>, markChanged: () => void): KitImage | null {
  if (!image || !image.url.startsWith(UPLOADS_URL_PREFIX)) return image;
  const newFilename = renameMap.get(image.url.slice(UPLOADS_URL_PREFIX.length));
  if (!newFilename) return image;
  markChanged();
  return { ...image, url: `${UPLOADS_URL_PREFIX}${newFilename}` };
}

/** Rewrites every kit's stored image URLs to follow a file rename, for any kit field that holds one. */
async function updateKitImageUrls(renameMap: Map<string, string>): Promise<number> {
  let kitsUpdated = 0;
  for (const variant of product.variants) {
    const kit = await kitRepository.get(variant.id);
    let changed = false;
    const markChanged = () => {
      changed = true;
    };
    const rename = (image: KitImage | null) => renameImage(image, renameMap, markChanged);

    const nextKit = {
      ...kit,
      coverImage: rename(kit.coverImage),
      gallery: (kit.gallery ?? []).map((image) => rename(image) as KitImage),
      illustrationImages: (kit.illustrationImages ?? []).map((image) => rename(image)),
      illustrationColoredImages: (kit.illustrationColoredImages ?? []).map((image) => rename(image)),
      boxContentsVideoThumbnail: rename(kit.boxContentsVideoThumbnail),
    };

    if (changed) {
      await kitRepository.save({ ...nextKit, updatedAt: new Date().toISOString() });
      kitsUpdated += 1;
    }
  }
  return kitsUpdated;
}

/**
 * One-off maintenance endpoint: re-runs image/video optimization over every
 * already-uploaded file in place. Uploads made before optimization existed
 * were raw, multi-MB/multi-dozen-MB exports — this is how those get shrunk
 * retroactively. Safe to call repeatedly; re-optimizing an already-small
 * file is a no-op cost, not a correctness risk.
 *
 * Images are additionally always re-encoded to WebP now (see
 * `optimizeImage.ts` — a lossless PNG photo was routinely 5-10x heavier than
 * the same picture as WebP). That changes the file's extension/URL, so every
 * kit's stored image URLs (cover, gallery, illustrations, box-contents
 * thumbnail) are rewritten to match before the old file is deleted.
 *
 * One file failing (e.g. a corrupt upload, or a missing `ffmpeg` binary for
 * the video branch) must not abort the whole batch — every other file still
 * gets its turn, and the failure is reported back instead of thrown.
 */
export async function POST() {
  const filenames = await readdir(UPLOADS_DIR).catch(() => []);

  let processed = 0;
  let bytesBefore = 0;
  let bytesAfter = 0;
  const renameMap = new Map<string, string>();
  const oldFilenamesToDelete: string[] = [];
  const errors: Array<{ filename: string; message: string }> = [];

  for (const filename of filenames) {
    if (RESPONSIVE_VARIANT_PATTERN.test(filename)) continue;

    try {
      const extension = filename.split(".").pop() ?? "";
      const filePath = path.join(/* turbopackIgnore: true */ UPLOADS_DIR, filename);
      const contentType = CONTENT_TYPE_BY_EXTENSION[extension];

      if (contentType && isOptimizableImage(contentType)) {
        const original = await readFile(filePath);
        const optimized = await optimizeImageBuffer(original);
        const newFilename = `${filename.slice(0, -(extension.length + 1))}.${OPTIMIZED_IMAGE_EXTENSION}`;

        if (newFilename !== filename) {
          await writeFile(path.join(/* turbopackIgnore: true */ UPLOADS_DIR, newFilename), optimized);
          renameMap.set(filename, newFilename);
          oldFilenamesToDelete.push(filename);
        } else if (optimized.length < original.length) {
          await writeFile(filePath, optimized);
        }
        await writeResponsiveVariants(`${UPLOADS_URL_PREFIX}${newFilename}`, optimized);

        processed += 1;
        bytesBefore += original.length;
        bytesAfter += Math.min(optimized.length, original.length);
        continue;
      }

      if (extension === "mp4") {
        const original = await readFile(filePath);
        const optimized = await optimizeVideoBuffer(original);
        if (optimized.length < original.length) await writeFile(filePath, optimized);
        processed += 1;
        bytesBefore += original.length;
        bytesAfter += Math.min(optimized.length, original.length);
      }
    } catch (error) {
      errors.push({ filename, message: error instanceof Error ? error.message : String(error) });
    }
  }

  let kitsUpdated = 0;
  if (renameMap.size > 0) {
    kitsUpdated = await updateKitImageUrls(renameMap);
    for (const oldFilename of oldFilenamesToDelete) {
      await unlink(path.join(/* turbopackIgnore: true */ UPLOADS_DIR, oldFilename)).catch(() => {});
    }
  }

  return NextResponse.json({ processed, bytesBefore, bytesAfter, renamed: renameMap.size, kitsUpdated, errors });
}
