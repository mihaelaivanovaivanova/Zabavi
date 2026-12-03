"use client";

import { Section } from "@/components/ui/Section";
import { PlaceholderImage } from "@/components/ui/PlaceholderImage";
import { BeforeAfterSlider } from "@/components/ui/BeforeAfterSlider";
import { ResponsiveImg } from "@/components/ui/ResponsiveImg";

/** Each card sits in a 2-column grid on mobile, 4-column from `lg` up — matches the grid below. */
const ILLUSTRATION_IMAGE_SIZES = "(min-width: 1024px) 25vw, 45vw";
import { product } from "@/config/site";
import { useKits } from "@/lib/useKits";
import { useSelectedVariant } from "@/lib/SelectedVariantContext";
import { useIllustrationsSectionContent } from "@/lib/useIllustrationsSectionContent";

export function IllustrationsShowcase() {
  const { selectedVariantId } = useSelectedVariant();
  const { kits } = useKits();
  const { content } = useIllustrationsSectionContent();
  const activeKit = kits.find((kit) => kit.variantId === selectedVariantId);

  return (
    <Section tone="lavender">
      <h2 className="text-center text-3xl font-semibold text-ink-900">{content.heading}</h2>
      {content.intro ? (
        <p className="mx-auto mt-4 max-w-xl text-center text-ink-700">{content.intro}</p>
      ) : null}
      <div className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
        {product.illustrations.map((illustration, index) => {
          const image = activeKit?.illustrationImages?.[index];
          const coloredImage = activeKit?.illustrationColoredImages?.[index];
          const item = activeKit?.illustrationContent?.[index] ?? illustration;
          return (
            <div key={illustration.title}>
              <h3 className="mb-3 text-center text-lg font-medium text-ink-900">{item.title}</h3>
              {image && coloredImage ? (
                <BeforeAfterSlider
                  beforeSrc={image.url}
                  beforeAlt={image.alt}
                  afterSrc={coloredImage.url}
                  afterAlt={coloredImage.alt}
                  focalX={image.focalX}
                  focalY={image.focalY}
                  className="aspect-[3/4]"
                  sizes={ILLUSTRATION_IMAGE_SIZES}
                />
              ) : image ? (
                <ResponsiveImg
                  src={image.url}
                  alt={image.alt}
                  sizes={ILLUSTRATION_IMAGE_SIZES}
                  className="aspect-[3/4] w-full rounded-2xl object-cover"
                  style={{ objectPosition: `${image.focalX ?? 50}% ${image.focalY ?? 50}%` }}
                />
              ) : (
                <PlaceholderImage label={illustration.image.label} alt={illustration.image.alt} aspect="portrait" />
              )}
              {item.description ? (
                <p className="mt-2 text-center text-sm text-ink-700">{item.description}</p>
              ) : null}
            </div>
          );
        })}
      </div>
    </Section>
  );
}
