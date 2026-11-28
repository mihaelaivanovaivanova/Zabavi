import { Suspense } from "react";
import type { Metadata } from "next";
import QRCode from "qrcode";
import { Section } from "@/components/ui/Section";
import { LessonAccessQr } from "@/components/kit/LessonAccessQr";
import { siteConfig } from "@/config/site";

export const metadata: Metadata = { title: "Видео уроци" };

// Hardcoded while this is a single test link for the "Магията на Коледа" kit —
// once real kits get their own QR links, this should come from kit data.
const KIT_NAME = "Магията на Коледа";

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

  return <LessonAccessQr kitName={KIT_NAME} slug={slug} url={url} qrSvg={qrSvg} />;
}
