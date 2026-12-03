import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { LessonAccessQr } from "@/components/kit/LessonAccessQr";

const FOUR_PENDING_LESSONS = [
  { title: "Урок 1" },
  { title: "Урок 2" },
  { title: "Урок 3" },
  { title: "Урок 4" },
];

describe("LessonAccessQr", () => {
  it("shows the kit's code and target URL, and renders the given QR svg markup", () => {
    const { container } = render(
      <LessonAccessQr
        kitName="Магията на Коледа"
        slug="magiyata-na-koleda-f8s03jf94"
        url="https://zabavi.bg/magiyata-na-koleda-f8s03jf94"
        qrSvg='<svg data-testid="qr-svg"><rect /></svg>'
        lessons={FOUR_PENDING_LESSONS}
      />,
    );

    expect(screen.getByText("За комплект „Магията на Коледа“")).toBeInTheDocument();
    expect(screen.getByText("Код: magiyata-na-koleda-f8s03jf94")).toBeInTheDocument();
    expect(screen.getByText("https://zabavi.bg/magiyata-na-koleda-f8s03jf94")).toBeInTheDocument();
    expect(container.querySelector('[data-testid="qr-svg"]')).toBeInTheDocument();
  });

  it("renders a placeholder card for each lesson that has no video yet", () => {
    render(
      <LessonAccessQr
        kitName="Магията на Коледа"
        slug="magiyata-na-koleda-f8s03jf94"
        url="https://zabavi.bg/magiyata-na-koleda-f8s03jf94"
        qrSvg="<svg></svg>"
        lessons={FOUR_PENDING_LESSONS}
      />,
    );

    for (const title of ["Урок 1", "Урок 2", "Урок 3", "Урок 4"]) {
      expect(screen.getByText(title)).toBeInTheDocument();
    }
    expect(screen.getAllByText("Видеото предстои")).toHaveLength(4);
    expect(screen.queryByRole("button", { name: /Пусни/ })).not.toBeInTheDocument();
  });

  it("shows a play button for a lesson with a video, and mounts its player only once clicked", () => {
    render(
      <LessonAccessQr
        kitName="Магията на Коледа"
        slug="magiyata-na-koleda-f8s03jf94"
        url="https://zabavi.bg/magiyata-na-koleda-f8s03jf94"
        qrSvg="<svg></svg>"
        lessons={[
          { title: "Урок 1", embedUrl: "https://iframe.mediadelivery.net/embed/123/abc" },
          ...FOUR_PENDING_LESSONS.slice(1),
        ]}
      />,
    );

    expect(screen.queryByTitle("Урок 1")).not.toBeInTheDocument();
    const playButton = screen.getByRole("button", { name: "Пусни Урок 1" });

    fireEvent.click(playButton);

    const player = screen.getByTitle("Урок 1") as HTMLIFrameElement;
    expect(player).toBeInTheDocument();
    expect(player.src).toBe("https://iframe.mediadelivery.net/embed/123/abc");

    fireEvent.click(screen.getByRole("button", { name: "Затвори плейъра" }));
    expect(screen.queryByTitle("Урок 1")).not.toBeInTheDocument();
  });

  it("shows the lesson's cover photo behind its play button when one is set", () => {
    render(
      <LessonAccessQr
        kitName="Магията на Коледа"
        slug="magiyata-na-koleda-f8s03jf94"
        url="https://zabavi.bg/magiyata-na-koleda-f8s03jf94"
        qrSvg="<svg></svg>"
        lessons={[
          {
            title: "С аромат на детство",
            embedUrl: "https://iframe.mediadelivery.net/embed/123/abc",
            thumbnail: { url: "/images/lessons/aroma-na-detstvo.webp", alt: "С аромат на детство" },
          },
          ...FOUR_PENDING_LESSONS.slice(1),
        ]}
      />,
    );

    const thumbnail = screen.getByAltText("С аромат на детство") as HTMLImageElement;
    expect(thumbnail.src).toContain("/images/lessons/aroma-na-detstvo.webp");
  });
});
