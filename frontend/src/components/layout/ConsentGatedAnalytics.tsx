/**
 * Consent-gated analytics wrapper.
 *
 * Mounts Vercel Analytics and Speed Insights only after the user explicitly
 * opts in to analytics cookies via the consent banner or settings.
 */

"use client";

import React, { useEffect, useState } from "react";
import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";
import {
  CONSENT_CHANGED_EVENT,
  readCookieConsent,
  type CookieConsent,
} from "@/lib/consent";

/** Subscribes to cookie consent changes and conditionally renders analytics scripts. */
export function ConsentGatedAnalytics() {
  const [allowed, setAllowed] = useState(false);

  useEffect(() => {
    setAllowed(Boolean(readCookieConsent()?.analytics));

    const handleChange = (event: Event) => {
      const custom = event as CustomEvent<CookieConsent>;
      setAllowed(Boolean(custom.detail?.analytics));
    };

    window.addEventListener(CONSENT_CHANGED_EVENT, handleChange);
    return () => window.removeEventListener(CONSENT_CHANGED_EVENT, handleChange);
  }, []);

  if (!allowed) return null;

  return (
    <>
      <Analytics />
      <SpeedInsights />
    </>
  );
}
