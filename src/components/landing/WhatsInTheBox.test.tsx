import { render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { WhatsInTheBox } from "@/components/landing/WhatsInTheBox";
import { SelectedVariantProvider } from "@/lib/SelectedVariantContext";
import { product } from "@/config/site";

function mockKitsResponse(
  kits: Array<{
    variantId: string;
    boxContentsVideoUrl?: string | null;
    boxContentsVideoThumbnail?: { url: string; alt: string } | null;
    boxContents?: string[] | null;
    boxContentsExtra?: string[] | null;
  }>,
) {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          kits: kits.map((k) => ({
            variantId: k.variantId,
            priceEur: null,
            compareAtPriceEur: null,
            coverImage: null,
            gallery: [],
            boxContentsVideoUrl: k.boxContentsVideoUrl ?? null,
            boxContentsVideoThumbnail: k.boxContentsVideoThumbnail ?? null,
            boxContents: k.boxContents ?? null,
            boxContentsExtra: k.boxContentsExtra ?? null,
            updatedAt: new Date(0).toISOString(),
          })),
        }),
        { status: 200 },
      ),
    ),
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("WhatsInTheBox", () => {
  const variantId = product.variants[0].id;

  it("shows a placeholder box when the selected kit has no video", async () => {
    mockKitsResponse([{ variantId }]);
    render(
      <SelectedVariantProvider defaultVariantId={variantId}>
        <WhatsInTheBox />
      </SelectedVariantProvider>,
    );

    await waitFor(() => expect(screen.getByRole("img", { name: /Разложено съдържание/ })).toBeInTheDocument());
    expect(screen.queryByRole("application")).not.toBeInTheDocument();
  });

  it("renders the kit's video with its thumbnail as the poster", async () => {
    mockKitsResponse([
      {
        variantId,
        boxContentsVideoUrl: "/api/uploads/kits/video.mp4",
        boxContentsVideoThumbnail: { url: "/api/uploads/kits/poster.png", alt: "Кадър от видеото" },
      },
    ]);
    const { container } = render(
      <SelectedVariantProvider defaultVariantId={variantId}>
        <WhatsInTheBox />
      </SelectedVariantProvider>,
    );

    const video = await waitFor(() => {
      const element = container.querySelector("video");
      expect(element).toBeInTheDocument();
      return element!;
    });
    expect(video).toHaveAttribute("src", "/api/uploads/kits/video.mp4");
    expect(video).toHaveAttribute("poster", "/api/uploads/kits/poster.png");
    // preload="none" — the poster already shows a frame, so the actual video
    // bytes (hundreds of KB) shouldn't be fetched until the visitor presses
    // play, competing with the hero image for bandwidth on first load.
    expect(video).toHaveAttribute("preload", "none");
  });

  it("renders the video without a poster attribute when no thumbnail is set", async () => {
    mockKitsResponse([{ variantId, boxContentsVideoUrl: "/api/uploads/kits/video.mp4" }]);
    const { container } = render(
      <SelectedVariantProvider defaultVariantId={variantId}>
        <WhatsInTheBox />
      </SelectedVariantProvider>,
    );

    const video = await waitFor(() => {
      const element = container.querySelector("video");
      expect(element).toBeInTheDocument();
      return element!;
    });
    expect(video).not.toHaveAttribute("poster");
  });

  it("falls back to christmas-magic's video and thumbnail when winter-silence has none of its own", async () => {
    mockKitsResponse([
      { variantId: "winter-silence" },
      {
        variantId: "christmas-magic",
        boxContentsVideoUrl: "/api/uploads/kits/christmas-video.mp4",
        boxContentsVideoThumbnail: { url: "/api/uploads/kits/christmas-poster.png", alt: "Кадър от видеото" },
      },
    ]);
    const { container } = render(
      <SelectedVariantProvider defaultVariantId="winter-silence">
        <WhatsInTheBox />
      </SelectedVariantProvider>,
    );

    const video = await waitFor(() => {
      const element = container.querySelector("video");
      expect(element).toBeInTheDocument();
      return element!;
    });
    expect(video).toHaveAttribute("src", "/api/uploads/kits/christmas-video.mp4");
    expect(video).toHaveAttribute("poster", "/api/uploads/kits/christmas-poster.png");
  });

  it("prefers winter-silence's own video over christmas-magic's once it has one", async () => {
    mockKitsResponse([
      { variantId: "winter-silence", boxContentsVideoUrl: "/api/uploads/kits/winter-video.mp4" },
      { variantId: "christmas-magic", boxContentsVideoUrl: "/api/uploads/kits/christmas-video.mp4" },
    ]);
    const { container } = render(
      <SelectedVariantProvider defaultVariantId="winter-silence">
        <WhatsInTheBox />
      </SelectedVariantProvider>,
    );

    const video = await waitFor(() => {
      const element = container.querySelector("video");
      expect(element).toBeInTheDocument();
      return element!;
    });
    expect(video).toHaveAttribute("src", "/api/uploads/kits/winter-video.mp4");
  });

  it("renders the kit's own box-contents list instead of the config default", async () => {
    mockKitsResponse([{ variantId, boxContents: ["Четка номер 2", "Комплект от 8 акварелни капки"] }]);
    render(
      <SelectedVariantProvider defaultVariantId={variantId}>
        <WhatsInTheBox />
      </SelectedVariantProvider>,
    );

    await waitFor(() => expect(screen.getByText("Четка номер 2")).toBeInTheDocument());
    expect(screen.getByText("Комплект от 8 акварелни капки")).toBeInTheDocument();
    expect(screen.queryByText(product.boxContents[0])).not.toBeInTheDocument();
  });

  it("falls back to the config default box-contents list when the kit has none saved", async () => {
    mockKitsResponse([{ variantId }]);
    render(
      <SelectedVariantProvider defaultVariantId={variantId}>
        <WhatsInTheBox />
      </SelectedVariantProvider>,
    );

    await waitFor(() => expect(screen.getByText(product.boxContents[0])).toBeInTheDocument());
  });

  it("hides the 'Получавате още' section when the kit has no extra items", async () => {
    mockKitsResponse([{ variantId }]);
    render(
      <SelectedVariantProvider defaultVariantId={variantId}>
        <WhatsInTheBox />
      </SelectedVariantProvider>,
    );

    await waitFor(() => expect(screen.getByText(product.boxContents[0])).toBeInTheDocument());
    expect(screen.queryByText("Получавате още:")).not.toBeInTheDocument();
  });

  it("renders the kit's 'Получавате още' extra items when set", async () => {
    mockKitsResponse([{ variantId, boxContentsExtra: ["Достъп до видео инструкции", "Подаръчна картичка"] }]);
    render(
      <SelectedVariantProvider defaultVariantId={variantId}>
        <WhatsInTheBox />
      </SelectedVariantProvider>,
    );

    await waitFor(() => expect(screen.getByText("Получавате още:")).toBeInTheDocument());
    expect(screen.getByText("Достъп до видео инструкции")).toBeInTheDocument();
    expect(screen.getByText("Подаръчна картичка")).toBeInTheDocument();
  });
});
