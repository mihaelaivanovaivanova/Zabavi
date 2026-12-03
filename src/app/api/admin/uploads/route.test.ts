import { describe, expect, it, vi } from "vitest";

vi.mock("node:fs/promises", () => ({
  mkdir: vi.fn().mockResolvedValue(undefined),
  writeFile: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@/lib/optimizeImage", () => ({
  isOptimizableImage: () => true,
  OPTIMIZED_IMAGE_EXTENSION: "webp",
  optimizeImageBuffer: vi.fn().mockResolvedValue(Buffer.from("optimized")),
  generateResponsiveVariants: vi.fn().mockResolvedValue([
    { width: 480, buffer: Buffer.from("480w") },
    { width: 800, buffer: Buffer.from("800w") },
  ]),
}));

vi.mock("@/lib/optimizeVideo", () => ({
  optimizeVideoBuffer: vi.fn().mockResolvedValue(Buffer.from("optimized")),
}));

import { writeFile } from "node:fs/promises";
import { POST } from "@/app/api/admin/uploads/route";

// Built via a fake `formData()` rather than a real multipart round-trip
// through `new Request(..., { body: new FormData() })` — jsdom's Request/
// FormData parsing (this project's Vitest environment) chokes on a body
// that actually carries tens of MB of bytes. `file.size` is faked directly
// on a real `File` instance instead, since the route only ever reads that
// property before deciding whether to touch the (tiny, real) content.
function requestWithFile(file: File): Request {
  return {
    formData: () => Promise.resolve({ get: (key: string) => (key === "file" ? file : null) }),
  } as unknown as Request;
}

function fakeSizedFile(sizeBytes: number): File {
  const file = new File([new Uint8Array(16)], "illustration.jpg", { type: "image/jpeg" });
  Object.defineProperty(file, "size", { value: sizeBytes });
  return file;
}

describe("POST /api/admin/uploads — image size limit", () => {
  it("accepts an image just under the 25MB limit", async () => {
    const response = await POST(requestWithFile(fakeSizedFile(25 * 1024 * 1024 - 1)));
    const data = await response.json();

    expect(response.status).toBe(200);
    expect(data.url).toMatch(/^\/api\/uploads\/kits\//);
  });

  it("stores an optimizable image (e.g. an uploaded JPEG) under a .webp filename, since it's always re-encoded to WebP", async () => {
    const response = await POST(requestWithFile(fakeSizedFile(1024)));
    const data = await response.json();

    expect(response.status).toBe(200);
    expect(data.url).toMatch(/\.webp$/);
  });

  it("rejects an image over the 25MB limit with a message naming that limit", async () => {
    const response = await POST(requestWithFile(fakeSizedFile(25 * 1024 * 1024 + 1)));
    const data = await response.json();

    expect(response.status).toBe(400);
    expect(data.error).toBe("Файлът е твърде голям (макс. 25MB).");
  });

  it("also writes a narrower file for every generated responsive variant, next to the full-size upload", async () => {
    vi.mocked(writeFile).mockClear();

    const response = await POST(requestWithFile(fakeSizedFile(1024)));
    const data = await response.json();
    const stem = data.url.replace("/api/uploads/kits/", "").replace(".webp", "");

    const writtenPaths = vi.mocked(writeFile).mock.calls.map((call) => String(call[0]));
    expect(writtenPaths.some((p) => p.endsWith(`${stem}-480w.webp`))).toBe(true);
    expect(writtenPaths.some((p) => p.endsWith(`${stem}-800w.webp`))).toBe(true);
  });
});
