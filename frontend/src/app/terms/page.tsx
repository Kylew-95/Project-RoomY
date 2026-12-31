/**
 * Terms & Conditions page for RoomY Studio.
 *
 * Outlines account responsibilities, user content ownership, subscription
 * billing terms, acceptable use rules, and account termination.
 */

import Link from "next/link";
import { ArrowLeft } from "lucide-react";

/** Renders the Terms & Conditions legal page. */
export default function TermsPage() {
  return (
    <div className="min-h-screen bg-[#050505] text-white">
      <main className="mx-auto max-w-3xl space-y-6 px-4 py-12 sm:px-8">
        <Link
          href="/"
          className="inline-flex items-center gap-2 text-xs font-medium text-white/60 transition hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to RoomY Studio
        </Link>

        <div className="space-y-2 border-b border-white/10 pb-6">
          <p className="text-xs uppercase tracking-[0.2em] text-[#7ee85a]">Legal</p>
          <h1 className="text-3xl font-semibold tracking-tight">Terms &amp; Conditions</h1>
          <p className="text-xs text-white/50">
            Last updated: December 31, 2026 · Template notice: review with qualified legal counsel before public launch.
          </p>
        </div>

        <section className="space-y-3 text-sm leading-relaxed text-white/75">
          <h2 className="text-lg font-semibold text-white">1. Using RoomY Studio</h2>
          <p>
            By creating an account or accessing RoomY Studio, you agree to these Terms and our{" "}
            <Link href="/privacy" className="text-[#7ee85a] underline underline-offset-2">
              Privacy Policy
            </Link>
            . You are responsible for keeping your account credentials secure and for any content
            uploaded under your account.
          </p>
        </section>

        <section className="space-y-3 text-sm leading-relaxed text-white/75">
          <h2 className="text-lg font-semibold text-white">2. Your content</h2>
          <p>
            You retain ownership of the floorplans, photos, and 3D room designs you upload or create.
            You grant us a limited license to host, process, and display that content solely to provide
            the service to you and your authorized team members.
          </p>
        </section>

        <section className="space-y-3 text-sm leading-relaxed text-white/75">
          <h2 className="text-lg font-semibold text-white">3. Subscriptions &amp; billing</h2>
          <p>
            Paid plans are billed through Stripe on a recurring basis unless cancelled. You can manage
            or cancel your subscription at any time from your billing portal.
          </p>
        </section>

        <section className="space-y-3 text-sm leading-relaxed text-white/75">
          <h2 className="text-lg font-semibold text-white">4. Acceptable use &amp; termination</h2>
          <p>
            You may not use RoomY Studio to abuse our APIs, bypass rate limits, upload unlawful
            content, or interfere with other users. You may delete your account at any time from your{" "}
            <Link href="/profile" className="text-[#7ee85a] underline underline-offset-2">
              Profile &amp; Settings
            </Link>{" "}
            page.
          </p>
        </section>
      </main>
    </div>
  );
}
