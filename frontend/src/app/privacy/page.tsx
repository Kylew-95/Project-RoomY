/**
 * Privacy Policy page for RoomY Studio.
 *
 * Summarizes data collection, service providers, global privacy rights
 * (GDPR/UK GDPR, CCPA/CPRA, PIPEDA, LGPD), and cookie retention practices.
 */

import Link from "next/link";
import { ArrowLeft } from "lucide-react";

/** Renders the Privacy Policy legal page. */
export default function PrivacyPolicyPage() {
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
          <h1 className="text-3xl font-semibold tracking-tight">Privacy Policy</h1>
          <p className="text-xs text-white/50">
            Last updated: December 31, 2026 · Template notice: review with qualified legal counsel before public launch.
          </p>
        </div>

        <section className="space-y-3 text-sm leading-relaxed text-white/75">
          <h2 className="text-lg font-semibold text-white">1. Data we collect</h2>
          <p>
            When you use RoomY Studio, we collect the minimum personal information needed to run your
            account and workspace: your name, email address, authentication metadata, saved 3D room
            projects, uploaded reference assets, and subscription/billing status.
          </p>
        </section>

        <section className="space-y-3 text-sm leading-relaxed text-white/75">
          <h2 className="text-lg font-semibold text-white">2. How we use your data</h2>
          <ul className="list-disc space-y-1.5 pl-5">
            <li>To authenticate you securely (including optional two-factor authentication).</li>
            <li>To store, render, and sync your 3D room design projects and team workspaces.</li>
            <li>To process subscriptions and invoices through Stripe (we never store full card numbers).</li>
            <li>To keep security audit logs with sensitive fields redacted.</li>
            <li>To measure performance and usage only when you opt in to analytics cookies.</li>
          </ul>
        </section>

        <section className="space-y-3 text-sm leading-relaxed text-white/75">
          <h2 className="text-lg font-semibold text-white">3. Service providers (sub-processors)</h2>
          <p>
            RoomY Studio relies on trusted infrastructure providers including Supabase (authentication
            and database), Stripe (billing), Vercel (hosting and opt-in analytics), and configured AI
            reconstruction providers when you trigger 3D/image jobs.
          </p>
        </section>

        <section className="space-y-3 text-sm leading-relaxed text-white/75">
          <h2 className="text-lg font-semibold text-white">4. Your global privacy rights</h2>
          <p>
            Depending on where you live (GDPR / UK GDPR, CCPA/CPRA, PIPEDA, LGPD, and similar laws),
            you have the right to access, export, correct, or permanently delete your personal data,
            and to withdraw consent for non-essential cookies at any time.
          </p>
          <p>
            You can export your data or permanently delete your account directly from your{" "}
            <Link href="/profile" className="text-[#7ee85a] underline underline-offset-2">
              Profile &amp; Settings
            </Link>{" "}
            page.
          </p>
        </section>

        <section className="space-y-3 text-sm leading-relaxed text-white/75">
          <h2 className="text-lg font-semibold text-white">5. Cookies &amp; retention</h2>
          <p>
            Essential cookies are used strictly for session security. Optional analytics and marketing
            cookies remain disabled unless you consent. See our{" "}
            <Link href="/cookies" className="text-[#7ee85a] underline underline-offset-2">
              Cookie Policy
            </Link>{" "}
            to manage your preferences.
          </p>
        </section>
      </main>
    </div>
  );
}
