import { Suspense } from "react";
import type { Metadata } from "next";
import QRCode from "qrcode";
import { Section } from "@/components/ui/Section";
import { LessonAccessQr } from "@/components/kit/LessonAccessQr";
import { siteConfig } from "@/config/site";

export const metadata: Metadata = { title: "Видео уроци" };

// Hardcoded while these are a handful of test links — once real kits get
// their own QR links, this should come from kit data instead.
const TEST_KIT_NAMES: Record<string, string> = {
  "magiyata-na-koleda-7k4p9m": "Магията на Коледа",
  "izvun-ochertaniyata": "Извън очертанията",
  "zimni-momenti": "Зимни моменти",
};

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
  const url = `${siteConfig.brand.url}/r/${slug}`;
  const qrSvg = await QRCode.toString(url, { type: "svg", margin: 1, width: 280 });
  const kitName = TEST_KIT_NAMES[slug] ?? "Комплект";

  return <LessonAccessQr kitName={kitName} slug={slug} url={url} qrSvg={qrSvg} />;
}
