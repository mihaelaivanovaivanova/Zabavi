"use client";

import { useEffect } from "react";
import { useCookieConsent } from "@/lib/CookieConsentContext";

const measurementId = "G-DTZKZZP4NP";
const scriptId = "zabavi-google-analytics";
const disableKey = `ga-disable-${measurementId}` as const;

type AnalyticsWindow = Window & {
  dataLayer?: unknown[];
  [disableKey]?: boolean;
};

export function GoogleAnalyticsLoader() {
  const { preferences } = useCookieConsent();

  useEffect(() => {
    const analyticsWindow = window as AnalyticsWindow;
    analyticsWindow[disableKey] = !preferences.analytics;

    if (!preferences.analytics || document.getElementById(scriptId)) return;

    const dataLayer = (analyticsWindow.dataLayer ??= []);
    const gtag: (...args: unknown[]) => void = function () {
      // Google tag expects its standard arguments object in the queue.
      // eslint-disable-next-line prefer-rest-params
      dataLayer.push(arguments);
    };

    gtag("js", new Date());
    gtag("config", measurementId, {
      allow_google_signals: false,
      allow_ad_personalization_signals: false,
    });

    const script = document.createElement("script");
    script.id = scriptId;
    script.async = true;
    script.src = `https://www.googletagmanager.com/gtag/js?id=${measurementId}`;
    document.head.appendChild(script);
  }, [preferences.analytics]);

  return null;
}
