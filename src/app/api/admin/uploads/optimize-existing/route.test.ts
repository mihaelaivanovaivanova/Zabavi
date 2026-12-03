import { describe, expect, it, vi } from "vitest";
import { defaultKitDetails } from "@/domain/kit/types";
import { product } from "@/config/site";

const fsState: { files: Record<string, Buffer> } = { files: {} };
const writeFileMock = vi.fn(async (filePath: string, data: Buffer) => {
  fsState.files[filePath] = data;
});
const unlinkMock = vi.fn(async (_filePath: string) => undefined);

// Keyed by bare filename (not the real, OS-specific absolute UPLOADS_DIR
// path the route actually builds) — `readFile` below matches by suffix so
// the test doesn't need to know that real path.
vi.mock("node:fs/promises", () => ({
  readdir: vi.fn(async () => Object.keys(fsState.files)),
  readFile: vi.fn(async (filePath: string) => {
    const match = Object.entries(fsState.files).find(([name]) => filePath.endsWith(name));
    return match ? match[1] : Buffer.from("original");
  }),
  writeFile: (...args: [string, Buffer]) => writeFileMock(...args),
  unlink: (...args: [string]) => unlinkMock(...args),
}));

vi.mock("@/lib/optimizeImage", () => ({
  isOptimizableImage: (contentType: string) => ["image/jpeg", "image/png", "image/webp"].includes(contentType),
  OPTIMIZED_IMAGE_EXTENSION: "webp",
  optimizeImageBuffer: vi.fn(async (_input: Buffer) => Buffer.from("optimized-webp-bytes")),
  generateResponsiveVariants: vi.fn(async (_input: Buffer) => [
    { width: 480, buffer: Buffer.from("480w") },
    { width: 800, buffer: Buffer.from("800w") },
  ]),
}));

vi.mock("@/lib/optimizeVideo", () => ({
  optimizeVideoBuffer: vi.fn(async () => Buffer.from("optimized-video")),
}));

const kitStore = new Map<string, ReturnType<typeof defaultKitDetails>>();
const saveMock = vi.fn(async (kit: ReturnType<typeof defaultKitDetails>) => {
  kitStore.set(kit.variantId, kit);
});

vi.mock("@/infrastructure/repositories/kitRepository", () => ({
  kitRepository: {
    get: vi.fn(async (variantId: string) => kitStore.get(variantId) ?? defaultKitDetails(variantId)),
    save: (...args: [ReturnType<typeof defaultKitDetails>]) => saveMock(...args),
  },
}));

import { POST } from "@/app/api/admin/uploads/optimize-existing/route";

const variantId = product.variants[0].id;

describe("POST /api/admin/uploads/optimize-existing", () => {
  it("renames a PNG to WebP, updates every kit field referencing it, and deletes the old file", async () => {
    fsState.files = { "old-cover.png": Buffer.from("raw png bytes") };
    kitStore.set(variantId, {
      ...defaultKitDetails(variantId),
      coverImage: { url: "/api/uploads/kits/old-cover.png", alt: "Cover" },
      gallery: [{ url: "/api/uploads/kits/old-cover.png", alt: "Same photo in gallery too" }],
    });

    const response = await POST();
    const data = await response.json();

    expect(data).toMatchObject({ processed: 1, renamed: 1, kitsUpdated: 1 });

    const savedKit = kitStore.get(variantId)!;
    expect(savedKit.coverImage?.url).toBe("/api/uploads/kits/old-cover.webp");
    expect(savedKit.gallery[0]?.url).toBe("/api/uploads/kits/old-cover.webp");

    expect(writeFileMock).toHaveBeenCalledWith(
      expect.stringContaining("old-cover.webp"),
      Buffer.from("optimized-webp-bytes"),
    );
    expect(unlinkMock).toHaveBeenCalledWith(expect.stringContaining("old-cover.png"));

    expect(writeFileMock).toHaveBeenCalledWith(expect.stringContaining("old-cover-480w.webp"), Buffer.from("480w"));
    expect(writeFileMock).toHaveBeenCalledWith(expect.stringContaining("old-cover-800w.webp"), Buffer.from("800w"));
  });

  it("skips a file it previously generated as a responsive variant, instead of re-processing it as a primary upload", async () => {
    fsState.files = {
      "photo.webp": Buffer.from("main image"),
      "photo-480w.webp": Buffer.from("480w"),
      "photo-800w.webp": Buffer.from("800w"),
    };
    kitStore.clear();

    const response = await POST();
    const data = await response.json();

    expect(data.processed).toBe(1);
  });

  it("does not rename or touch any kit when the file is already WebP", async () => {
    fsState.files = { "already-optimized.webp": Buffer.from("small webp") };
    kitStore.set(variantId, {
      ...defaultKitDetails(variantId),
      coverImage: { url: "/api/uploads/kits/already-optimized.webp", alt: "Cover" },
    });
    saveMock.mockClear();
    unlinkMock.mockClear();

    const response = await POST();
    const data = await response.json();

    expect(data.renamed).toBe(0);
    expect(data.kitsUpdated).toBe(0);
    expect(saveMock).not.toHaveBeenCalled();
    expect(unlinkMock).not.toHaveBeenCalled();
  });

  it("re-optimizes an mp4 in place without touching any kit data", async () => {
    fsState.files = { "clip.mp4": Buffer.from("raw video bytes, much longer than the optimized mock output") };
    kitStore.clear();
    saveMock.mockClear();

    const response = await POST();
    const data = await response.json();

    expect(data.processed).toBe(1);
    expect(data.renamed).toBe(0);
    expect(saveMock).not.toHaveBeenCalled();
    expect(writeFileMock).toHaveBeenCalledWith(expect.stringContaining("clip.mp4"), Buffer.from("optimized-video"));
  });

  it("reports one file's failure instead of aborting the batch, and still processes the rest", async () => {
    const { optimizeVideoBuffer } = await import("@/lib/optimizeVideo");
    vi.mocked(optimizeVideoBuffer).mockRejectedValueOnce(new Error("spawn ffmpeg ENOENT"));
    fsState.files = {
      "broken.mp4": Buffer.from("raw video bytes"),
      "fine-photo.png": Buffer.from("raw png bytes"),
    };
    kitStore.clear();

    const response = await POST();
    const data = await response.json();

    expect(data.errors).toEqual([{ filename: "broken.mp4", message: "spawn ffmpeg ENOENT" }]);
    expect(data.processed).toBe(1);
    expect(data.renamed).toBe(1);
  });
});
