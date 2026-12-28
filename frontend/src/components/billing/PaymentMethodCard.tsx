"use client";

import React from "react";
import { CreditCard, Plus, Smartphone, Wifi } from "lucide-react";

export type PaymentMethodDisplay = {
  id: string;
  type: string;
  brand: string;
  last4?: string | null;
  exp_month?: number | null;
  exp_year?: number | null;
  wallet?: string | null;
  email?: string | null;
  holder_name?: string | null;
};

type CardVisualTheme = {
  surface: string;
  glow: string;
  brandTitle: string;
  subtitle?: string;
  accentText: string;
  kind: "empty" | "card" | "wallet";
};

function resolveCardTheme(pm: PaymentMethodDisplay | null): CardVisualTheme {
  if (!pm) {
    return {
      surface: "from-[#121611] via-[#0c0e0b] to-[#060606] border-white/15",
      glow: "bg-[#7ee85a]/15",
      brandTitle: "No Card Saved",
      subtitle: "Add a card or wallet to manage renewals",
      accentText: "text-white/75",
      kind: "empty",
    };
  }

  const type = (pm.type || "").toLowerCase();
  const brand = (pm.brand || "").toLowerCase();
  const wallet = (pm.wallet || "").toLowerCase();

  if (type === "paypal") {
    return {
      surface: "from-[#003087] via-[#002366] to-[#001845] border-[#009CDE]/45",
      glow: "bg-[#009CDE]/25",
      brandTitle: "PayPal",
      subtitle: pm.email || "Connected PayPal Wallet",
      accentText: "text-white",
      kind: "wallet",
    };
  }
  if (type === "amazon_pay") {
    return {
      surface: "from-[#161D26] via-[#10161d] to-[#0a0e13] border-[#FF9900]/40",
      glow: "bg-[#FF9900]/20",
      brandTitle: "Amazon Pay",
      subtitle: pm.email || "Connected Amazon Pay",
      accentText: "text-[#FFB84D]",
      kind: "wallet",
    };
  }
  if (type === "revolut_pay") {
    return {
      surface: "from-[#10141C] via-[#0b0e14] to-[#07090d] border-sky-400/35",
      glow: "bg-sky-400/20",
      brandTitle: "Revolut Pay",
      subtitle: pm.email || "Connected Revolut Account",
      accentText: "text-sky-200",
      kind: "wallet",
    };
  }
  if (type === "link") {
    return {
      surface: "from-[#0B2D24] via-[#08201a] to-[#051410] border-[#00D66F]/40",
      glow: "bg-[#00D66F]/20",
      brandTitle: "Link",
      subtitle: pm.email || "1-Click Link Checkout",
      accentText: "text-[#4ef09c]",
      kind: "wallet",
    };
  }
  if (wallet === "google_pay") {
    return {
      surface: "from-[#18202c] via-[#121720] to-[#0a0d12] border-sky-400/40",
      glow: "bg-[#4285F4]/25",
      brandTitle: "G Pay",
      accentText: "text-white",
      kind: "card",
    };
  }
  if (wallet === "apple_pay") {
    return {
      surface: "from-[#26262a] via-[#17171a] to-[#0a0a0c] border-white/30",
      glow: "bg-white/20",
      brandTitle: " Pay",
      accentText: "text-white",
      kind: "card",
    };
  }
  if (brand === "visa") {
    return {
      surface: "from-[#162447] via-[#0f1933] to-[#090f21] border-sky-400/35",
      glow: "bg-sky-400/25",
      brandTitle: "VISA",
      accentText: "text-sky-100",
      kind: "card",
    };
  }
  if (brand === "mastercard") {
    return {
      surface: "from-[#1F1B2E] via-[#161321] to-[#0e0c16] border-orange-400/35",
      glow: "bg-orange-500/25",
      brandTitle: "MASTERCARD",
      accentText: "text-orange-100",
      kind: "card",
    };
  }
  if (brand === "amex") {
    return {
      surface: "from-[#0F3443] via-[#0b2631] to-[#061820] border-cyan-400/35",
      glow: "bg-cyan-400/25",
      brandTitle: "AMEX",
      accentText: "text-cyan-100",
      kind: "card",
    };
  }
  return {
    surface: "from-[#161e13] via-[#0e120c] to-[#060806] border-[#7ee85a]/35",
    glow: "bg-[#7ee85a]/20",
    brandTitle: brand ? brand.toUpperCase() : "CARD",
    accentText: "text-[#d2e6d1]",
    kind: "card",
  };
}

export function PaymentMethodCard({
  paymentMethod,
  holderFallback,
}: {
  paymentMethod: PaymentMethodDisplay | null;
  holderFallback?: string | null;
}) {
  const theme = resolveCardTheme(paymentMethod);
  const expText =
    paymentMethod?.exp_month && paymentMethod?.exp_year
      ? `${String(paymentMethod.exp_month).padStart(2, "0")}/${String(paymentMethod.exp_year).slice(-2)}`
      : null;
  const holder =
    paymentMethod?.holder_name ||
    paymentMethod?.email ||
    holderFallback ||
    "RoomY Member";
  const isGooglePay = (paymentMethod?.wallet || "").toLowerCase() === "google_pay";

  return (
    <div
      className={`relative flex min-h-[208px] w-full flex-col justify-between overflow-hidden rounded-2xl border bg-gradient-to-br p-6 shadow-2xl ${theme.surface}`}
    >
      {/* Google Pay subtle rainbow bar */}
      {isGooglePay && (
        <div className="pointer-events-none absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-[#4285F4] via-[#EA4335] via-[#FBBC05] to-[#34A853]" />
      )}

      {/* Subtle geometric accent orb */}
      <div
        className={`pointer-events-none absolute -right-12 -top-14 h-44 w-44 rounded-full blur-3xl ${theme.glow}`}
      />

      {/* Top Row: Chip / Icon + Brand Wordmark */}
      <div className="relative flex items-center justify-between gap-3">
        <div className="flex h-9 w-12 items-center justify-center rounded-lg border border-white/20 bg-white/10">
          {theme.kind === "empty" ? (
            <Plus className="h-4 w-4 text-white/80" />
          ) : theme.kind === "wallet" ? (
            <Smartphone className="h-4 w-4 text-white" />
          ) : (
            <CreditCard className="h-4 w-4 text-white" />
          )}
        </div>
        <div className="flex items-center gap-2">
          <Wifi className="h-4 w-4 rotate-90 text-white/40" />
          <span className={`text-lg font-extrabold tracking-[0.12em] ${theme.accentText}`}>
            {theme.brandTitle}
          </span>
        </div>
      </div>

      {/* Middle Row: Masked Digits or Wallet Subtitle */}
      <div className="relative my-5">
        {paymentMethod?.last4 ? (
          <p className="font-mono text-xl font-bold tracking-[0.22em] text-white">
            •••• &nbsp;•••• &nbsp;•••• &nbsp;{paymentMethod.last4}
          </p>
        ) : (
          <p className="text-sm font-medium text-white/75">
            {theme.subtitle || "Connected payment method"}
          </p>
        )}
      </div>

      {/* Bottom Row: Holder / Email + Expiry */}
      <div className="relative flex items-end justify-between gap-4">
        <div className="min-w-0 flex-1">
          <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-white/50">
            Account
          </p>
          <p className="truncate text-sm font-semibold text-white">{holder}</p>
        </div>
        {expText && (
          <div className="shrink-0 text-right">
            <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-white/50">
              Expires
            </p>
            <p className="font-mono text-sm font-semibold text-white">{expText}</p>
          </div>
        )}
      </div>
    </div>
  );
}
