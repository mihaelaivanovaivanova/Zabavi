import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { BeforeAfterSlider } from "@/components/ui/BeforeAfterSlider";

describe("BeforeAfterSlider", () => {
  it("renders both images and a slider control", () => {
    render(
      <BeforeAfterSlider beforeSrc="/line-art.jpg" beforeAlt="Контур" afterSrc="/colored.jpg" afterAlt="Оцветена" />,
    );

    expect(screen.getByRole("img", { name: "Контур" })).toHaveAttribute("src", "/line-art.jpg");
    expect(screen.getByRole("img", { name: "Оцветена" })).toHaveAttribute("src", "/colored.jpg");
    expect(screen.getByRole("slider")).toBeInTheDocument();
  });

  it("starts at the midpoint and moves the reveal clip as the slider changes", () => {
    render(
      <BeforeAfterSlider beforeSrc="/line-art.jpg" beforeAlt="Контур" afterSrc="/colored.jpg" afterAlt="Оцветена" />,
    );

    const slider = screen.getByRole("slider");
    expect(slider).toHaveValue("50");

    fireEvent.change(slider, { target: { value: "80" } });
    expect(slider).toHaveValue("80");
  });

  it("gives both images a srcset/sizes when they're admin-uploaded kit photos", () => {
    render(
      <BeforeAfterSlider
        beforeSrc="/api/uploads/kits/abc.webp"
        beforeAlt="Контур"
        afterSrc="/api/uploads/kits/def.webp"
        afterAlt="Оцветена"
        sizes="50vw"
      />,
    );

    const before = screen.getByRole("img", { name: "Контур" });
    const after = screen.getByRole("img", { name: "Оцветена" });
    expect(before.getAttribute("srcset")).toContain("480w");
    expect(before.getAttribute("sizes")).toBe("50vw");
    expect(after.getAttribute("srcset")).toContain("480w");
  });
});
