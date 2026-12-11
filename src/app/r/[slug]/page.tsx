import { Suspense } from "react";
import type { Metadata } from "next";
import { Section } from "@/components/ui/Section";
import { LessonAccessQr, type LessonSlot } from "@/components/kit/LessonAccessQr";

export const metadata: Metadata = { title: "Видео уроци" };

// Hardcoded while these are a handful of test links — once real kits get
// their own QR links, this should come from kit data instead.
const TEST_KIT_NAMES: Record<string, string> = {
  "magiyata-na-koleda-7k4p9m": "Магията на Коледа",
  "izvun-ochertaniyata": "Извън очертанията",
  "zimni-momenti": "Зимни моменти",
};

// Per-kit lesson videos (Bunny Stream iframe embed URLs) — unset slots show
// a "coming soon" placeholder instead. Fill these in as clips are uploaded.
const TEST_LESSON_VIDEOS: Record<string, (string | undefined)[]> = {
  "magiyata-na-koleda-7k4p9m": [
    "https://player.mediadelivery.net/embed/826366/96ab7d36-228a-4c7b-8d3c-b9488dec4fa4?autoplay=true&loop=false&muted=true&preload=true&responsive=true",
    "https://player.mediadelivery.net/embed/826366/878516fb-3a8c-404d-aeb9-82e3602e78d1?autoplay=true&loop=false&muted=true&preload=true&responsive=true",
    "https://player.mediadelivery.net/embed/826366/75c0d1a7-c54b-48e9-b86f-5df7de9a1c5c?autoplay=true&loop=false&muted=true&preload=true&responsive=true",
    "https://player.mediadelivery.net/embed/826366/8b9d348b-df04-4d2a-8b01-dc0331ed73d3?autoplay=true&loop=false&muted=true&preload=true&responsive=true",
  ],
  // Reuses "Магията на Коледа"'s lesson clips until "Извън очертанията" gets its own.
  "izvun-ochertaniyata": [
    "https://player.mediadelivery.net/embed/826366/96ab7d36-228a-4c7b-8d3c-b9488dec4fa4?autoplay=true&loop=false&muted=true&preload=true&responsive=true",
    "https://player.mediadelivery.net/embed/826366/878516fb-3a8c-404d-aeb9-82e3602e78d1?autoplay=true&loop=false&muted=true&preload=true&responsive=true",
    "https://player.mediadelivery.net/embed/826366/75c0d1a7-c54b-48e9-b86f-5df7de9a1c5c?autoplay=true&loop=false&muted=true&preload=true&responsive=true",
    "https://player.mediadelivery.net/embed/826366/8b9d348b-df04-4d2a-8b01-dc0331ed73d3?autoplay=true&loop=false&muted=true&preload=true&responsive=true",
  ],
};

// Per-kit lesson titles, matching this kit's own illustration names on its
// product page, instead of a generic "Урок N". Same hardcoded-for-now
// approach as `TEST_LESSON_VIDEOS` above.
const TEST_LESSON_TITLES: Record<string, string[]> = {
  "magiyata-na-koleda-7k4p9m": ["С аромат на детство", "Семейство Коледа", "Светещи прозорчета", "Коледна подготовка"],
};

// Per-kit lesson cover photos, shown behind the play button.
const TEST_LESSON_THUMBNAILS: Record<string, (string | undefined)[]> = {
  "magiyata-na-koleda-7k4p9m": [
    "/images/lessons/aroma-na-detstvo.webp",
    "/images/lessons/semeystvo-koleda.webp",
    "/images/lessons/svetleshti-prozorcheta.webp",
    "/images/lessons/koledna-podgotovka.webp",
  ],
};

function lessonsForSlug(slug: string): LessonSlot[] {
  const videos = TEST_LESSON_VIDEOS[slug] ?? [undefined, undefined, undefined, undefined];
  const titles = TEST_LESSON_TITLES[slug];
  const thumbnails = TEST_LESSON_THUMBNAILS[slug];
  return videos.map((embedUrl, index) => {
    const title = titles?.[index] ?? `Урок ${index + 1}`;
    const thumbnailUrl = thumbnails?.[index];
    return { title, embedUrl, thumbnail: thumbnailUrl ? { url: thumbnailUrl, alt: title } : undefined };
  });
}

export default function LessonAccessPage({ params }: { params: Promise<{ slug: string }> }) {
  return (
    <Suspense
      fallback={
        <Section tone="lavender">
          <p className="text-center text-ink-700">Зареждаме…</p>
        </Section>
      }
    >
      <LessonAccessContent params={params} />
    </Suspense>
  );
}

async function LessonAccessContent({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const kitName = TEST_KIT_NAMES[slug] ?? "Комплект";

  return <LessonAccessQr kitName={kitName} slug={slug} lessons={lessonsForSlug(slug)} />;
}
