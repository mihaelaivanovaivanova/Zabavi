"use client";

import { useRef, useState } from "react";
import { ArrowIcon } from "@/components/ui/ArrowIcon";
import { PlaceholderImage } from "@/components/ui/PlaceholderImage";
import { ResponsiveImg } from "@/components/ui/ResponsiveImg";
import type { PlaceholderImage as PlaceholderImageData } from "@/domain/product/types";

interface ProductGalleryProps {
  images: PlaceholderImageData[];
}

/** This gallery sits in a 2-column row from `sm` up (see Hero.tsx), full-width below it. */
const MAIN_IMAGE_SIZES = "(min-width: 640px) 50vw, 100vw";

function GalleryImage({
  image,
  aspect,
  priority = false,
}: {
  image: PlaceholderImageData;
  aspect: "square";
  priority?: boolean;
}) {
  if (image.url) {
    return (
      <ResponsiveImg
        src={image.url}
        alt={image.alt}
        sizes={MAIN_IMAGE_SIZES}
        loading={priority ? "eager" : "lazy"}
        fetchPriority={priority ? "high" : undefined}
        className="aspect-square w-full rounded-2xl object-cover"
        style={{ objectPosition: `${image.focalX ?? 50}% ${image.focalY ?? 50}%` }}
      />
    );
  }
  return <PlaceholderImage label={image.label} alt={image.alt} aspect={aspect} />;
}

export function ProductGallery({ images }: ProductGalleryProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);

  function scrollToIndex(nextIndex: number) {
    const track = trackRef.current;
    if (!track) return;
    const clamped = Math.max(0, Math.min(images.length - 1, nextIndex));
    track.scrollTo({ left: clamped * track.clientWidth, behavior: "smooth" });
    setIndex(clamped);
  }

  function handleScroll() {
    const track = trackRef.current;
    if (!track || track.clientWidth === 0) return;
    setIndex(Math.round(track.scrollLeft / track.clientWidth));
  }

  if (images.length <= 1) {
    const image = images[0];
    return image ? (
      <GalleryImage image={image} aspect="square" priority />
    ) : (
      <PlaceholderImage label="" alt="" aspect="square" />
    );
  }

  return (
    <div className="relative">
      <div
        ref={trackRef}
        onScroll={handleScroll}
        className="flex snap-x snap-mandatory overflow-x-auto scroll-smooth [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {images.map((image, i) => (
          <div key={i} className="w-full shrink-0 snap-center">
            <GalleryImage image={image} aspect="square" priority={i === 0} />
          </div>
        ))}
      </div>

      <button
        type="button"
        aria-label="Предишна снимка"
        onClick={() => scrollToIndex(index - 1)}
        disabled={index === 0}
        className="absolute left-2 top-1/2 hidden -translate-y-1/2 transition-opacity disabled:pointer-events-none disabled:opacity-0 sm:flex"
      >
        <ArrowIcon direction="left" />
      </button>
      <button
        type="button"
        aria-label="Следваща снимка"
        onClick={() => scrollToIndex(index + 1)}
        disabled={index === images.length - 1}
        className="absolute right-2 top-1/2 hidden -translate-y-1/2 transition-opacity disabled:pointer-events-none disabled:opacity-0 sm:flex"
      >
        <ArrowIcon direction="right" />
      </button>

      <div className="mt-3 flex justify-center gap-2 sm:hidden">
        {images.map((_, i) => (
          <button
            key={i}
            type="button"
            aria-label={`Снимка ${i + 1}`}
            onClick={() => scrollToIndex(i)}
            className={`h-2 w-2 rounded-full transition-colors ${i === index ? "bg-burgundy-700" : "bg-lavender-300"}`}
          />
        ))}
      </div>

      <div className="mt-3 hidden flex-wrap gap-2 sm:flex">
        {images.map((image, i) => (
          <button
            key={i}
            type="button"
            aria-label={`Снимка ${i + 1}`}
            aria-pressed={i === index}
            onClick={() => scrollToIndex(i)}
            className={`h-16 w-16 shrink-0 overflow-hidden rounded-lg border-2 transition-colors ${
              i === index ? "border-burgundy-700" : "border-transparent hover:border-lavender-300"
            }`}
          >
            {image.url ? (
              <ResponsiveImg
                src={image.url}
                alt={image.alt}
                sizes="64px"
                className="h-full w-full object-cover"
                style={{ objectPosition: `${image.focalX ?? 50}% ${image.focalY ?? 50}%` }}
              />
            ) : (
              <div className="h-full w-full border border-dashed border-lavender-300 bg-lavender-50" aria-hidden="true" />
            )}
          </button>
        ))}
      </div>
    </div>
  );
}
