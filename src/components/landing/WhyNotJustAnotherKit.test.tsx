import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { WhyNotJustAnotherKit } from "@/components/landing/WhyNotJustAnotherKit";

describe("WhyNotJustAnotherKit", () => {
  it("renders the heading and all four points", () => {
    render(<WhyNotJustAnotherKit />);

    expect(screen.getByText("Защо това не е поредният комплект за рисуване?")).toBeInTheDocument();
    expect(screen.getAllByRole("listitem")).toHaveLength(4);
    expect(screen.getByText(/Илюстрациите са авторски принтове/)).toBeInTheDocument();
    expect(screen.getByText("Всичко в кутията премислено до последния детайл — от вас е само водата")).toBeInTheDocument();
  });
});
