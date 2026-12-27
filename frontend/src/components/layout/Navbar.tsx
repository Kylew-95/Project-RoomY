"use client";

import React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ArrowRight, Box, ChevronDown, LayoutDashboard, LogOut, Menu, User as UserIcon } from "lucide-react";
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

const NAV_LINKS = [
  { href: "/", label: "Studio" },
  { href: "/pricing", label: "Pricing" },
  { href: "/dashboard", label: "Dashboard" },
];

export function Navbar() {
  const pathname = usePathname();
  const router = useRouter();
  const { user, logout } = useAuth();

  // Keep studio viewport and full-screen auth cards clean without top navbar
  if (pathname?.startsWith("/studio/") || pathname?.startsWith("/auth/")) {
    return null;
  }

  const handleLogout = () => {
    void logout();
    router.push("/");
  };

  return (
    <header className="sticky top-0 z-40 border-b border-white/10 bg-[#0c1714]/90 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between px-4 sm:px-6 lg:px-10">
        <Link href="/" className="flex items-center gap-2.5 font-semibold tracking-tight text-white">
          <span className="flex h-7 w-7 items-center justify-center rounded-sm bg-[#7ee85a] text-[#0c1714]">
            <Box className="h-4 w-4" />
          </span>
          <span className="text-base tracking-wide">RoomY</span>
        </Link>

        {/* Centered nav links */}
        <NavigationMenu className="hidden md:flex">
          <NavigationMenuList className="gap-2">
            {NAV_LINKS.map((link) => (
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
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="sm" className="gap-2 border-white/15 bg-transparent text-white hover:bg-white/10">
                  <UserIcon className="h-3.5 w-3.5 text-[#7ee85a]" />
                  <span>{user.full_name}</span>
                  <ChevronDown className="h-3.5 w-3.5 opacity-60" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-48 bg-[#13221d] text-white border-white/15">
                <DropdownMenuItem onClick={() => router.push("/dashboard")}>
                  <LayoutDashboard className="mr-2 h-4 w-4 text-[#7ee85a]" />
                  Dashboard
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => router.push("/profile")}>
                  <UserIcon className="mr-2 h-4 w-4 text-[#7ee85a]" />
                  Profile &amp; Settings
                </DropdownMenuItem>
                <DropdownMenuSeparator className="bg-white/10" />
                <DropdownMenuItem onClick={handleLogout} className="text-rose-400">
                  <LogOut className="mr-2 h-4 w-4" />
                  Sign out
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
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
                className="inline-flex h-9 items-center gap-2 rounded-sm bg-[#7ee85a] px-4 text-xs font-semibold uppercase tracking-wider text-[#0c1714] transition hover:bg-[#94f073]"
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
          <SheetContent className="bg-[#0c1714] text-white border-white/10">
            <div className="mt-8 flex flex-col gap-3">
              {NAV_LINKS.map((link) => (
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
                      className="flex h-10 items-center justify-center rounded-sm bg-[#7ee85a] text-sm font-semibold text-[#0c1714]"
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
