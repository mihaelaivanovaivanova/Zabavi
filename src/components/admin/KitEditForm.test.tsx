import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { KitEditForm } from "@/components/admin/KitEditForm";
import { defaultKitDetails } from "@/domain/kit/types";
import { product } from "@/config/site";

const variant = product.variants[0];

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("KitEditForm — inherited box-contents video", () => {
  it("shows the fallback kit's video and a note when this kit has none of its own, without saving it as this kit's own", async () => {
    const kit = defaultKitDetails(variant.id);
    const fetchMock = vi.fn((_url: string, _options?: RequestInit) =>
      Promise.resolve(new Response(JSON.stringify({ success: true }), { status: 200 })),
    );
    vi.stubGlobal("fetch", fetchMock);

    const { container } = render(
      <KitEditForm
        variantId={variant.id}
        variant={variant}
        initialKit={kit}
        inheritedBoxContentsVideo={{
          url: "/api/uploads/kits/christmas-video.mp4",
          thumbnail: null,
          fromLabel: "Магията на Коледа",
        }}
      />,
    );

    const video = container.querySelector("video");
    expect(video).toHaveAttribute("src", "/api/uploads/kits/christmas-video.mp4");
    expect(screen.getByText(/все още няма собствено видео/i)).toBeInTheDocument();
    expect(screen.getByText(/Магията на Коледа/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Запази" }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(`/api/admin/kits/${variant.id}`, expect.anything()));
    const [, options] = fetchMock.mock.calls.find(([url]) => url === `/api/admin/kits/${variant.id}`)!;
    const body = JSON.parse((options as RequestInit).body as string);
    expect(body.boxContentsVideoUrl).toBeNull();
  });

  it("shows no inherited-video note once this kit has its own video", () => {
    const kit = { ...defaultKitDetails(variant.id), boxContentsVideoUrl: "/api/uploads/kits/own-video.mp4" };
    render(
      <KitEditForm
        variantId={variant.id}
        variant={variant}
        initialKit={kit}
        inheritedBoxContentsVideo={{
          url: "/api/uploads/kits/christmas-video.mp4",
          thumbnail: null,
          fromLabel: "Магията на Коледа",
        }}
      />,
    );

    expect(screen.queryByText(/все още няма собствено видео/i)).not.toBeInTheDocument();
  });
});

describe("KitEditForm — colored illustration upload", () => {
  it("lets an illustration that already has a line-art photo also get a colored version uploaded, and submits it", async () => {
    const kit = {
      ...defaultKitDetails(variant.id),
      illustrationImages: product.illustrations.map(() => ({ url: "/line-art.jpg", alt: "Контур" })),
    };
    const uploadedFile = new File(["colored"], "colored.jpg", { type: "image/jpeg" });
    const fetchMock = vi.fn((url: string, _options?: RequestInit) => {
      if (url === "/api/admin/uploads") {
        return Promise.resolve(new Response(JSON.stringify({ url: "/uploads/colored.jpg" }), { status: 200 }));
      }
      return Promise.resolve(new Response(JSON.stringify({ success: true }), { status: 200 }));
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<KitEditForm variantId={variant.id} variant={variant} initialKit={kit} />);

    const coloredLabel = screen.getAllByText("Оцветена версия (за слайдера „преди/след“)")[0];
    const coloredContainer = coloredLabel.parentElement!;
    const input = coloredContainer.querySelector("input[type=file]") as HTMLInputElement;
    expect(input).toBeTruthy();
    fireEvent.change(input, { target: { files: [uploadedFile] } });

    await waitFor(() => expect(within(coloredContainer).getByText("Смени снимката")).toBeInTheDocument());

    fireEvent.click(screen.getByRole("button", { name: "Запази" }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(`/api/admin/kits/${variant.id}`, expect.anything()));
    const [, options] = fetchMock.mock.calls.find(([url]) => url === `/api/admin/kits/${variant.id}`)!;
    const body = JSON.parse((options as RequestInit).body as string);
    expect(body.illustrationColoredImages[0]).toEqual({ url: "/uploads/colored.jpg", alt: "colored.jpg" });
  });

  it("does not offer a colored-version upload for a slot with no line-art photo yet", () => {
    const kit = defaultKitDetails(variant.id);
    render(<KitEditForm variantId={variant.id} variant={variant} initialKit={kit} />);

    expect(screen.queryByText("Оцветена версия (за слайдера „преди/след“)")).not.toBeInTheDocument();
  });

  it("surfaces a failed upload as a single alert at the top of the form, not only after scrolling to the Save button", async () => {
    const kit = {
      ...defaultKitDetails(variant.id),
      illustrationImages: product.illustrations.map(() => ({ url: "/line-art.jpg", alt: "Контур" })),
    };
    const rejectedFile = new File(["heic-bytes"], "photo.heic", { type: "image/heic" });
    const fetchMock = vi.fn(() =>
      Promise.resolve(
        new Response(JSON.stringify({ error: "Разрешени са само изображения (JPEG, PNG, WEBP, AVIF, GIF) или видео (MP4, WEBM, MOV)." }), {
          status: 400,
        }),
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    const { container } = render(<KitEditForm variantId={variant.id} variant={variant} initialKit={kit} />);

    const coloredLabel = screen.getAllByText("Оцветена версия (за слайдера „преди/след“)")[0];
    const input = coloredLabel.parentElement!.querySelector("input[type=file]") as HTMLInputElement;
    fireEvent.change(input, { target: { files: [rejectedFile] } });

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Разрешени са само изображения");
    // Only one alert exists (the old copy right above the Save button was
    // removed) and it sits near the top of the form, not after everything else.
    expect(screen.getAllByRole("alert")).toHaveLength(1);
    const nameField = container.querySelector("input[type=text]") as HTMLInputElement;
    expect(alert.compareDocumentPosition(nameField) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});
