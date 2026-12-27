"use client";

import React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ArrowRight, Menu } from "lucide-react";
import { ProfileMenu } from "./ProfileMenu";
import { Button } from "@/components/ui/button";
import {
  NavigationMenu,
  NavigationMenuItem,
  NavigationMenuLink,
  NavigationMenuList,
} from "@/components/ui/navigation-menu";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Sheet, SheetClose, SheetContent, SheetTrigger } from "@/components/ui/sheet";
import { useAuth } from "./AuthProvider";
import { cn } from "@/lib/utils";

const getNavLinks = (user: { plan?: string; subscription_status?: string } | null) => {
  const hasPaidPlan =
    Boolean(user) && user?.plan !== "free" && user?.subscription_status === "active";
  if (user) {
    return hasPaidPlan
      ? [{ href: "/dashboard", label: "Dashboard" }]
      : [
          { href: "/dashboard", label: "Dashboard" },
          { href: "/pricing", label: "Pricing" },
        ];
  }
  return [
    { href: "/", label: "Home" },
    { href: "/pricing", label: "Pricing" },
  ];
};

export function Navbar() {
  const pathname = usePathname();
  const router = useRouter();
  const { user, logout } = useAuth();
  const navLinks = getNavLinks(user);

  // Keep studio viewport, full-screen auth cards, and authenticated workspace pages clean without marketing navbar
  if (
    pathname?.startsWith("/studio/") ||
    pathname?.startsWith("/auth/") ||
    pathname === "/dashboard" ||
    pathname === "/billing" ||
    pathname === "/profile"
  ) {
    return null;
  }

  const handleLogout = async () => {
    await logout();
    window.location.assign("/");
  };

  return (
    <header className="sticky top-0 z-40 border-b border-white/10 bg-[#050505]/90 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between px-4 sm:px-6 lg:px-10">
        <Link href="/" className="text-base font-bold tracking-[0.18em] text-white transition-opacity hover:opacity-85">
          ROOMY
        </Link>

        {/* Centered nav links */}
        <NavigationMenu className="hidden md:flex">
          <NavigationMenuList className="gap-2">
            {navLinks.map((link) => (
              <NavigationMenuItem key={link.href}>
                <NavigationMenuLink asChild>
                  <Link
                    href={link.href}
                    className={cn(
                      "rounded-sm px-3.5 py-2 text-xs font-medium uppercase tracking-wider transition-colors hover:text-[#7ee85a]",
                      pathname === link.href ? "text-white" : "text-white/60"
                    )}
                  >
                    {link.label}
                  </Link>
                </NavigationMenuLink>
              </NavigationMenuItem>
            ))}
          </NavigationMenuList>
        </NavigationMenu>

        {/* Desktop actions */}
        <div className="hidden items-center gap-3 md:flex">
          {user ? (
            <ProfileMenu />
          ) : (
            <>
              <Link
                href="/auth/login"
                className="text-xs font-medium uppercase tracking-wider text-white/75 transition-colors hover:text-white"
              >
                Log in
              </Link>
              <Link
                href="/auth/signup"
                className="inline-flex h-9 items-center gap-2 rounded-sm bg-[#7ee85a] px-4 text-xs font-semibold uppercase tracking-wider text-[#000001] transition hover:bg-[#94f073]"
              >
                Start a Room
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </>
          )}
        </div>

        {/* Mobile Sheet */}
        <Sheet>
          <SheetTrigger asChild className="md:hidden">
            <Button variant="ghost" size="icon" aria-label="Open menu" className="text-white">
              <Menu className="h-5 w-5" />
            </Button>
          </SheetTrigger>
          <SheetContent className="bg-[#050505] text-white border-white/10">
            <div className="mt-8 flex flex-col gap-3">
              {navLinks.map((link) => (
                <SheetClose asChild key={link.href}>
                  <Link
                    href={link.href}
                    className="rounded-sm px-3 py-2 text-sm font-medium uppercase tracking-wider hover:bg-white/10"
                  >
                    {link.label}
                  </Link>
                </SheetClose>
              ))}
              <div className="my-2 h-px bg-white/10" />
              {user ? (
                <>
                  <SheetClose asChild>
                    <Link
                      href="/profile"
                      className="rounded-sm px-3 py-2 text-sm font-medium hover:bg-white/10"
                    >
                      Profile
                    </Link>
                  </SheetClose>
                  <SheetClose asChild>
                    <Button variant="outline" onClick={handleLogout} className="border-white/20 text-white">
                      Sign out
                    </Button>
                  </SheetClose>
                </>
              ) : (
                <>
                  <SheetClose asChild>
                    <Link
                      href="/auth/login"
                      className="flex h-10 items-center justify-center rounded-sm border border-white/20 text-sm font-medium"
                    >
                      Log in
                    </Link>
                  </SheetClose>
                  <SheetClose asChild>
                    <Link
                      href="/auth/signup"
                      className="flex h-10 items-center justify-center rounded-sm bg-[#7ee85a] text-sm font-semibold text-[#000001]"
                    >
                      Start a Room
                    </Link>
                  </SheetClose>
                </>
              )}
            </div>
          </SheetContent>
        </Sheet>
      </div>
    </header>
  );
}
