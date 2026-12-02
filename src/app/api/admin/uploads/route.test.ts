import { describe, expect, it, vi } from "vitest";

vi.mock("node:fs/promises", () => ({
  mkdir: vi.fn().mockResolvedValue(undefined),
  writeFile: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@/lib/optimizeImage", () => ({
  isOptimizableImage: () => true,
  optimizeImageBuffer: vi.fn().mockResolvedValue(Buffer.from("optimized")),
}));

vi.mock("@/lib/optimizeVideo", () => ({
  optimizeVideoBuffer: vi.fn().mockResolvedValue(Buffer.from("optimized")),
}));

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

  it("rejects an image over the 25MB limit with a message naming that limit", async () => {
    const response = await POST(requestWithFile(fakeSizedFile(25 * 1024 * 1024 + 1)));
    const data = await response.json();

    expect(response.status).toBe(400);
    expect(data.error).toBe("Файлът е твърде голям (макс. 25MB).");
  });
});
