/**
 * Cookie consent state helpers for RoomY Studio.
 *
 * Persists user consent preferences (essential, analytics, marketing) in
 * localStorage and broadcasts custom window events so banners and analytics
 * scripts stay synchronized without reloading the page.
 */

export type CookieConsent = {
  version: 1;
  essential: true;
  analytics: boolean;
  marketing: boolean;
  updatedAt: string;
};

export const CONSENT_STORAGE_KEY = "roomy_cookie_consent_v1";
export const CONSENT_CHANGED_EVENT = "roomy:consent-changed";
export const OPEN_CONSENT_EVENT = "roomy:open-consent";

/** Read the current cookie consent preferences from localStorage, or null if unset/invalid. */
export function readCookieConsent(): CookieConsent | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(CONSENT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CookieConsent>;
    if (parsed.version !== 1) return null;
    return {
      version: 1,
      essential: true,
      analytics: Boolean(parsed.analytics),
      marketing: Boolean(parsed.marketing),
      updatedAt: typeof parsed.updatedAt === "string" ? parsed.updatedAt : new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

/** Save updated analytics/marketing consent choices and notify listeners across the app. */
export function writeCookieConsent(prefs: { analytics: boolean; marketing: boolean }): CookieConsent {
  const value: CookieConsent = {
    version: 1,
    essential: true,
    analytics: prefs.analytics,
    marketing: prefs.marketing,
    updatedAt: new Date().toISOString(),
  };
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(CONSENT_STORAGE_KEY, JSON.stringify(value));
    } catch {
      // ignore storage errors in restricted browsing modes
    }
    window.dispatchEvent(new CustomEvent<CookieConsent>(CONSENT_CHANGED_EVENT, { detail: value }));
  }
  return value;
}

/** Dispatch an event asking the cookie consent banner to reopen for preference updates. */
export function openCookiePreferences(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(OPEN_CONSENT_EVENT));
  }
}
