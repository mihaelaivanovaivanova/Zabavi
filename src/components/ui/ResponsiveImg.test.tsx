import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ResponsiveImg } from "@/components/ui/ResponsiveImg";

describe("ResponsiveImg", () => {
  it("renders a srcset and matching sizes for an uploaded kit photo", () => {
    render(
      <ResponsiveImg src="/api/uploads/kits/abc123.webp" alt="Илюстрация" sizes="(min-width: 1024px) 270px, 45vw" />,
    );

    const img = screen.getByAltText("Илюстрация");
    expect(img.getAttribute("srcset")).toContain("/api/uploads/kits/abc123-480w.webp 480w");
    expect(img.getAttribute("sizes")).toBe("(min-width: 1024px) 270px, 45vw");
    expect(img.getAttribute("loading")).toBe("lazy");
  });

  it("omits srcset and sizes for an image with no responsive companions", () => {
    render(<ResponsiveImg src="/images/lessons/aroma-na-detstvo.webp" alt="Урок" sizes="200px" />);

    const img = screen.getByAltText("Урок");
    expect(img.getAttribute("srcset")).toBeNull();
    expect(img.getAttribute("sizes")).toBeNull();
  });

  it("passes through loading and fetchPriority overrides for the LCP image", () => {
    render(
      <ResponsiveImg
        src="/api/uploads/kits/abc123.webp"
        alt="Комплект"
        sizes="100vw"
        loading="eager"
        fetchPriority="high"
      />,
    );

    const img = screen.getByAltText("Комплект");
    expect(img.getAttribute("loading")).toBe("eager");
    expect(img.getAttribute("fetchpriority")).toBe("high");
  });
});
