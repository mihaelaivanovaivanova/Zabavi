import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { LessonAccessQr } from "@/components/kit/LessonAccessQr";

describe("LessonAccessQr", () => {
  it("shows the kit's code and target URL, and renders the given QR svg markup", () => {
    const { container } = render(
      <LessonAccessQr
        kitName="Магията на Коледа"
        slug="magiyata-na-koleda-f8s03jf94"
        url="https://zabavi.bg/magiyata-na-koleda-f8s03jf94"
        qrSvg='<svg data-testid="qr-svg"><rect /></svg>'
      />,
    );

    expect(screen.getByText("За комплект „Магията на Коледа“")).toBeInTheDocument();
    expect(screen.getByText("Код: magiyata-na-koleda-f8s03jf94")).toBeInTheDocument();
    expect(screen.getByText("https://zabavi.bg/magiyata-na-koleda-f8s03jf94")).toBeInTheDocument();
    expect(container.querySelector('[data-testid="qr-svg"]')).toBeInTheDocument();
  });

  it("renders a placeholder card for each of the kit's 4 lessons", () => {
    render(
      <LessonAccessQr
        kitName="Магията на Коледа"
        slug="magiyata-na-koleda-f8s03jf94"
        url="https://zabavi.bg/magiyata-na-koleda-f8s03jf94"
        qrSvg="<svg></svg>"
      />,
    );

    for (const title of ["Урок 1", "Урок 2", "Урок 3", "Урок 4"]) {
      expect(screen.getByText(title)).toBeInTheDocument();
    }
    expect(screen.getAllByText("Видеото предстои")).toHaveLength(4);
  });
});
