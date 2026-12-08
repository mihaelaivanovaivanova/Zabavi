import type { Metadata } from "next";
import { Suspense } from "react";
import { cookies } from "next/headers";
import { Header } from "@/components/landing/Header";
import { Footer } from "@/components/landing/Footer";
import { TopAnnouncementBar } from "@/components/landing/TopAnnouncementBar";
import { CheckoutForm } from "@/components/checkout/CheckoutForm";
import { Container } from "@/components/ui/Container";
import { ADMIN_SESSION_COOKIE, verifyAdminSessionToken } from "@/lib/adminSession";

export const metadata: Metadata = {
  title: "Поръчка (демо)",
};

/**
 * Card payment and BOX NOW delivery both stay hidden from real visitors
 * (see checkoutFeatureFlags), but a logged-in admin can still preview/test
 * either live — iCard needs a publicly reachable callback URL and BOX NOW's
 * own fixes are best verified against its real API, neither exercisable
 * from localhost. Reading cookies() opts this out of the static shell, so
 * it's split out into its own component and rendered behind <Suspense>
 * below, rather than at the top of the page — the rest of the page still
 * prerenders instantly.
 */
export async function CheckoutFormWithAdminPreview() {
  const cookieStore = await cookies();
  const isAdminPreview = await verifyAdminSessionToken(cookieStore.get(ADMIN_SESSION_COOKIE)?.value);
  return <CheckoutForm cardPaymentPreviewEnabled={isAdminPreview} boxNowPreviewEnabled={isAdminPreview} />;
}

export default function CheckoutPage() {
  return (
    <>
      <TopAnnouncementBar />
      <Header />
      <main className="bg-paper-100 py-12 sm:py-16">
        <Container>
          <h1 className="text-3xl font-semibold text-ink-900">Завърши поръчката</h1>
          <p className="mt-2 text-ink-700">Гостово плащане — не е необходим акаунт.</p>
          <div className="mt-10">
            <Suspense fallback={null}>
              <CheckoutFormWithAdminPreview />
            </Suspense>
          </div>
        </Container>
      </main>
      <Footer />
    </>
  );
}
