import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { KitEditForm } from "@/components/admin/KitEditForm";
import { defaultKitDetails } from "@/domain/kit/types";
import { product } from "@/config/site";

const variant = product.variants[0];

afterEach(() => {
  vi.unstubAllGlobals();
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
});
