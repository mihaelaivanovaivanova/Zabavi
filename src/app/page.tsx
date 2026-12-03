import { Suspense } from "react";
import { connection } from "next/server";
import { Header } from "@/components/landing/Header";
import { TopAnnouncementBar } from "@/components/landing/TopAnnouncementBar";
import { BoxNowBadge } from "@/components/landing/BoxNowBadge";
import { Hero } from "@/components/landing/Hero";
import { FeaturedReviews } from "@/components/landing/FeaturedReviews";
import { WhySpecial } from "@/components/landing/WhySpecial";
import { WhoItsFor } from "@/components/landing/WhoItsFor";
import { WhatsInTheBox } from "@/components/landing/WhatsInTheBox";
import { HowItWorks } from "@/components/landing/HowItWorks";
import { IllustrationsShowcase } from "@/components/landing/IllustrationsShowcase";
import { WhyNotJustAnotherKit } from "@/components/landing/WhyNotJustAnotherKit";
import { Benefits } from "@/components/landing/Benefits";
import { GiftMeaning } from "@/components/landing/GiftMeaning";
import { Testimonials } from "@/components/landing/Testimonials";
import { Faq } from "@/components/landing/Faq";
import { Objections } from "@/components/landing/Objections";
import { FinalCta } from "@/components/landing/FinalCta";
import { Footer } from "@/components/landing/Footer";
import { product } from "@/config/site";
import { kitRepository } from "@/infrastructure/repositories/kitRepository";
import type { KitDetails } from "@/domain/kit/types";
import { KitsProvider } from "@/lib/KitsContext";
import { SelectedVariantProvider } from "@/lib/SelectedVariantContext";

/**
 * Shared between the real, server-fetched render and the Suspense fallback
 * below — same markup either way, just with or without real kit data, so a
 * slow/failed fetch degrades to exactly today's behavior instead of a
 * visibly different page swapping in underneath the visitor.
 */
function HomeContent({ kits }: { kits: KitDetails[] }) {
  return (
    <KitsProvider initialKits={kits}>
      <TopAnnouncementBar />
      <Header />
      <BoxNowBadge />
      <main>
        <SelectedVariantProvider defaultVariantId={product.variants[0].id}>
          <Hero />
          <FeaturedReviews />
          <WhatsInTheBox />
          <IllustrationsShowcase />
          <WhyNotJustAnotherKit />
          <WhoItsFor />
          <WhySpecial />
          <HowItWorks />
          <Benefits />
        </SelectedVariantProvider>
        <GiftMeaning />
        <Testimonials />
        <Objections />
        <Faq />
        <FinalCta />
      </main>
      <Footer />
    </KitsProvider>
  );
}

/**
 * Fetches kit prices/photos server-side and seeds `useKits()` with them
 * (via `KitsProvider`) — see KitsContext.tsx for why: without this, the
 * hero photo wasn't present in the HTML at all until after hydration and a
 * client-side `/api/kits` round trip, measured as the single largest
 * contributor to a slow LCP (~1.3s of pure "resource load delay" before the
 * browser even started downloading it).
 */
async function HomeContentWithKits() {
  await connection();
  const kits = await kitRepository.getMany(product.variants.map((variant) => variant.id));
  return <HomeContent kits={kits} />;
}

export default function HomePage() {
  return (
    <Suspense fallback={<HomeContent kits={[]} />}>
      <HomeContentWithKits />
    </Suspense>
  );
}
