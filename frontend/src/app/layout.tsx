import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { AuthProvider } from "@/components/layout/AuthProvider";
import { Navbar } from "@/components/layout/Navbar";
import { SystemAnnouncementBanner } from "@/components/layout/SystemAnnouncementBanner";
import { CookieConsentBanner } from "@/components/layout/CookieConsentBanner";
import { ConsentGatedAnalytics } from "@/components/layout/ConsentGatedAnalytics";

const inter = Inter({ subsets: ["latin"] });

export const metadata: Metadata = {
  title: "RoomY Studio — 3D Room Design & Reconstruction",
  description:
    "Blank-canvas 3D room studio with parametric architecture, live PBR flooring, furniture URL-to-3D importing, and AI reconstruction pipelines.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className={inter.className}>
        <AuthProvider>
          <div className="flex min-h-screen flex-col">
            <SystemAnnouncementBanner />
            <Navbar />
            <main className="flex-1">{children}</main>
          </div>
          <CookieConsentBanner />
        </AuthProvider>
        <ConsentGatedAnalytics />
      </body>
    </html>
  );
}
