import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { OPTIMIZED_IMAGE_EXTENSION, generateResponsiveVariants, isOptimizableImage, optimizeImageBuffer } from "@/lib/optimizeImage";
import { optimizeVideoBuffer } from "@/lib/optimizeVideo";
import { responsiveVariantUrl } from "@/lib/responsiveImage";
import { UPLOADS_DIR } from "@/lib/uploads";

/**
 * Admin-only image/video upload (gated by proxy.ts). Written outside
 * `public/` — see `server.mjs` for why — and served back from there.
 *
 * Caveat: this is local disk storage. It works for local dev and any
 * single-instance deploy with a persistent disk, but most serverless/
 * container platforms (including a default Railway service without an
 * attached Volume) wipe the filesystem on every redeploy. Attach a
 * persistent Volume mounted at this directory, or swap this for real
 * object storage (S3/R2/etc.), before relying on this in production.
 */
const MAX_IMAGE_SIZE_BYTES = 25 * 1024 * 1024;
const MAX_VIDEO_SIZE_BYTES = 100 * 1024 * 1024;
const EXTENSION_BY_TYPE: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/avif": "avif",
  "image/gif": "gif",
  "video/mp4": "mp4",
  "video/webm": "webm",
  "video/quicktime": "mov",
};
const MAX_SIZE_BY_TYPE: Record<string, number> = {
  "image/jpeg": MAX_IMAGE_SIZE_BYTES,
  "image/png": MAX_IMAGE_SIZE_BYTES,
  "image/webp": MAX_IMAGE_SIZE_BYTES,
  "image/avif": MAX_IMAGE_SIZE_BYTES,
  "image/gif": MAX_IMAGE_SIZE_BYTES,
  "video/mp4": MAX_VIDEO_SIZE_BYTES,
  "video/webm": MAX_VIDEO_SIZE_BYTES,
  "video/quicktime": MAX_VIDEO_SIZE_BYTES,
};

export async function POST(request: Request) {
  const formData = await request.formData().catch(() => null);
  const file = formData?.get("file");

  if (!file || !(file instanceof File)) {
    return NextResponse.json({ error: "Липсва файл." }, { status: 400 });
  }

  const maxSize = MAX_SIZE_BY_TYPE[file.type];
  if (!maxSize) {
    return NextResponse.json(
      { error: "Разрешени са само изображения (JPEG, PNG, WEBP, AVIF, GIF) или видео (MP4, WEBM, MOV)." },
      { status: 400 },
    );
  }

  if (file.size > maxSize) {
    return NextResponse.json(
      { error: `Файлът е твърде голям (макс. ${Math.round(maxSize / (1024 * 1024))}MB).` },
      { status: 400 },
    );
  }

  await mkdir(UPLOADS_DIR, { recursive: true });

  let extension = EXTENSION_BY_TYPE[file.type];
  let bytes: Buffer = Buffer.from(await file.arrayBuffer());
  let isImage = false;
  if (isOptimizableImage(file.type)) {
    bytes = await optimizeImageBuffer(bytes);
    extension = OPTIMIZED_IMAGE_EXTENSION;
    isImage = true;
  } else if (file.type === "video/mp4") {
    bytes = await optimizeVideoBuffer(bytes);
  }
  const filename = `${randomUUID()}.${extension}`;
  const url = `/api/uploads/kits/${filename}`;
  // turbopackIgnore: writing to a runtime upload directory, not a build input to trace/bundle.
  await writeFile(path.join(/* turbopackIgnore: true */ UPLOADS_DIR, filename), bytes);

  if (isImage) {
    const variants = await generateResponsiveVariants(bytes);
    await Promise.all(
      variants.map((variant) => {
        const variantFilename = responsiveVariantUrl(url, variant.width).slice("/api/uploads/kits/".length);
        return writeFile(path.join(/* turbopackIgnore: true */ UPLOADS_DIR, variantFilename), variant.buffer);
      }),
    );
  }

  return NextResponse.json({ url });
}
