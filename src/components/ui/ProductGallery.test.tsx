import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ProductGallery } from "@/components/ui/ProductGallery";

describe("ProductGallery", () => {
  it("loads the single image eagerly with high fetch priority, so it isn't delayed as the page's LCP candidate", () => {
    render(<ProductGallery images={[{ url: "/photo.webp", alt: "Комплект", label: "" }]} />);

    const img = screen.getByAltText("Комплект");
    expect(img.getAttribute("loading")).toBe("eager");
    expect(img.getAttribute("fetchpriority")).toBe("high");
  });

  it("only the first slide of a multi-image gallery loads eagerly — the rest, and the thumbnail strip, load lazily", () => {
    render(
      <ProductGallery
        images={[
          { url: "/photo-1.webp", alt: "Снимка 1", label: "" },
          { url: "/photo-2.webp", alt: "Снимка 2", label: "" },
        ]}
      />,
    );

    // "Снимка 1" matches both the main track's first slide (eager/high) and
    // its own thumbnail-strip copy (always lazy) — same alt text, two spots.
    const firstSlideCopies = screen.getAllByAltText("Снимка 1");
    expect(
      firstSlideCopies.some(
        (img) => img.getAttribute("loading") === "eager" && img.getAttribute("fetchpriority") === "high",
      ),
    ).toBe(true);
    expect(firstSlideCopies.some((img) => img.getAttribute("loading") === "lazy")).toBe(true);

    const secondSlideCopies = screen.getAllByAltText("Снимка 2");
    for (const img of secondSlideCopies) {
      expect(img.getAttribute("loading")).toBe("lazy");
    }
  });
});
