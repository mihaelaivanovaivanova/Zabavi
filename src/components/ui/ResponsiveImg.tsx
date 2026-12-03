import type { CSSProperties } from "react";
import { buildSrcSet } from "@/lib/responsiveImage";

interface ResponsiveImgProps {
  src: string;
  alt: string;
  /** How wide this image actually renders at each breakpoint — required so the browser can pick the right `srcset` candidate. */
  sizes: string;
  loading?: "lazy" | "eager";
  fetchPriority?: "high" | "low" | "auto";
  className?: string;
  style?: CSSProperties;
}

/**
 * A plain `<img>` plus a `srcset` of narrower companions for admin-uploaded
 * kit photos (see `src/lib/responsiveImage.ts`), so a phone doesn't download
 * the same up-to-1600px file a desktop gets. Silently falls back to a bare
 * `src` for anything that has no such companions (placeholders, static
 * `/images/...` assets).
 */
export function ResponsiveImg({ src, alt, sizes, loading = "lazy", fetchPriority, className, style }: ResponsiveImgProps) {
  const srcSet = buildSrcSet(src);
  return (
    // eslint-disable-next-line @next/next/no-img-element -- admin-uploaded asset, not an optimized remote image
    <img
      src={src}
      srcSet={srcSet}
      sizes={srcSet ? sizes : undefined}
      alt={alt}
      loading={loading}
      fetchPriority={fetchPriority}
      className={className}
      style={style}
    />
  );
}
