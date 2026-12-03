/**
 * Every optimized upload (see optimizeImage.ts) is also saved at these
 * narrower widths, named `<stem>-<width>w.<ext>` next to the full-size file.
 * Kept here (not in optimizeImage.ts) so client components can import the
 * width list without pulling in `sharp`, a server-only dependency.
 */
export const RESPONSIVE_IMAGE_WIDTHS = [480, 800, 1200] as const;

function isResponsiveUploadUrl(url: string): boolean {
  return url.startsWith("/api/uploads/kits/") && url.endsWith(".webp");
}

export function responsiveVariantUrl(url: string, width: number): string {
  const dotIndex = url.lastIndexOf(".");
  return `${url.slice(0, dotIndex)}-${width}w${url.slice(dotIndex)}`;
}

/**
 * Builds a `srcset` for an admin-uploaded kit photo, offering every narrower
 * variant plus the full-size file itself as the largest candidate. Returns
 * undefined for anything else (placeholders, static `/images/...` assets,
 * non-WebP), so callers can fall back to a plain `src`.
 */
export function buildSrcSet(url: string): string | undefined {
  if (!isResponsiveUploadUrl(url)) return undefined;
  const narrower = RESPONSIVE_IMAGE_WIDTHS.map((width) => `${responsiveVariantUrl(url, width)} ${width}w`);
  return [...narrower, `${url} 1600w`].join(", ");
}
