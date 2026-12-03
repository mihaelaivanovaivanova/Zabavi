import { render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { IllustrationsShowcase } from "@/components/landing/IllustrationsShowcase";
import { SelectedVariantProvider } from "@/lib/SelectedVariantContext";
import { product } from "@/config/site";

function mockFetch(
  illustrationsContent: unknown,
  illustrationContent?: Array<{ title: string; description: string }> | null,
  illustrationImages?: unknown[],
  illustrationColoredImages?: unknown[],
) {
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string) => {
      if (url === "/api/content/illustrations-section") {
        return Promise.resolve(new Response(JSON.stringify({ content: illustrationsContent }), { status: 200 }));
      }
      return Promise.resolve(
        new Response(
          JSON.stringify({
            kits: [
              {
                variantId: "christmas-magic",
                priceEur: null,
                compareAtPriceEur: null,
                coverImage: null,
                gallery: [],
                illustrationImages: illustrationImages ?? product.illustrations.map(() => null),
                illustrationColoredImages: illustrationColoredImages ?? product.illustrations.map(() => null),
                illustrationContent: illustrationContent ?? null,
                boxContentsVideoUrl: null,
                boxContentsVideoThumbnail: null,
                updatedAt: new Date(0).toISOString(),
              },
            ],
          }),
          { status: 200 },
        ),
      );
    }),
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
});

function renderShowcase() {
  return render(
    <SelectedVariantProvider defaultVariantId="christmas-magic">
      <IllustrationsShowcase />
    </SelectedVariantProvider>,
  );
}

describe("IllustrationsShowcase", () => {
  beforeEach(() => {
    mockFetch({
      heading: "Избери си настроение",
      intro: "Четири авторски скици, готови за боя.",
    });
  });

  it("renders the admin-edited section heading and intro instead of the config defaults", async () => {
    renderShowcase();

    await waitFor(() => expect(screen.getByText("Избери си настроение")).toBeInTheDocument());
    expect(screen.getByText("Четири авторски скици, готови за боя.")).toBeInTheDocument();
  });

  it("renders the kit's own title and description for each illustration", async () => {
    mockFetch(
      { heading: product.illustrationsSection.heading, intro: product.illustrationsSection.intro },
      product.illustrations.map((illustration, index) => ({
        title: index === 0 ? "Зимна приказка" : illustration.title,
        description: index === 0 ? "Контурна скица с елени и снежинки." : illustration.description,
      })),
    );
    renderShowcase();

    await waitFor(() => expect(screen.getByText("Зимна приказка")).toBeInTheDocument());
    expect(screen.getByText("Контурна скица с елени и снежинки.")).toBeInTheDocument();
  });

  it("falls back to the config default title/description when the kit has none saved", async () => {
    mockFetch(
      { heading: product.illustrationsSection.heading, intro: product.illustrationsSection.intro },
      null,
    );
    renderShowcase();

    await waitFor(() =>
      expect(screen.getByRole("heading", { level: 3, name: product.illustrations[0].title })).toBeInTheDocument(),
    );
  });

  it("hides the description paragraph for an illustration whose description was cleared", async () => {
    mockFetch(
      { heading: product.illustrationsSection.heading, intro: product.illustrationsSection.intro },
      product.illustrations.map((illustration, index) => ({
        title: illustration.title,
        description: index === 0 ? "" : illustration.description,
      })),
    );
    renderShowcase();

    await waitFor(() =>
      expect(screen.getByRole("heading", { level: 3, name: product.illustrations[0].title })).toBeInTheDocument(),
    );
    // All four illustrations share the same generic description text in the config, so with
    // only the first one cleared, three (not four) description paragraphs should remain.
    expect(screen.getAllByText(product.illustrations[1].description)).toHaveLength(3);
  });

  it("hides the section intro paragraph when it was cleared", async () => {
    mockFetch({ heading: product.illustrationsSection.heading, intro: "" });
    renderShowcase();

    await waitFor(() => expect(screen.getByText(product.illustrationsSection.heading)).toBeInTheDocument());
    expect(screen.queryByText(product.illustrationsSection.intro)).not.toBeInTheDocument();
  });

  it("shows a before/after slider for an illustration that has both a line-art and a colored image", async () => {
    mockFetch(
      { heading: product.illustrationsSection.heading, intro: product.illustrationsSection.intro },
      null,
      product.illustrations.map(() => ({ url: "/line-art.jpg", alt: "Контур" })),
      product.illustrations.map((_, index) => (index === 0 ? { url: "/colored.jpg", alt: "Оцветена" } : null)),
    );
    renderShowcase();

    await waitFor(() => expect(screen.getAllByRole("slider")).toHaveLength(1));
    expect(screen.getAllByRole("img", { name: "Контур" })).toHaveLength(product.illustrations.length);
    expect(screen.getByRole("img", { name: "Оцветена" })).toBeInTheDocument();
  });

  it("falls back to the plain photo when only the line-art image is set (no colored counterpart)", async () => {
    mockFetch(
      { heading: product.illustrationsSection.heading, intro: product.illustrationsSection.intro },
      null,
      product.illustrations.map(() => ({ url: "/line-art.jpg", alt: "Контур" })),
    );
    renderShowcase();

    await waitFor(() => expect(screen.getAllByRole("img", { name: "Контур" })).toHaveLength(product.illustrations.length));
    expect(screen.queryByRole("slider")).not.toBeInTheDocument();
  });

  it("lazy-loads the illustration photos — this section is always below the fold", async () => {
    mockFetch(
      { heading: product.illustrationsSection.heading, intro: product.illustrationsSection.intro },
      null,
      product.illustrations.map(() => ({ url: "/line-art.jpg", alt: "Контур" })),
    );
    renderShowcase();

    const images = await screen.findAllByRole("img", { name: "Контур" });
    for (const img of images) {
      expect(img.getAttribute("loading")).toBe("lazy");
    }
  });
});
