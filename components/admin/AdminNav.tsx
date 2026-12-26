"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Activity,
  BarChart3,
  ExternalLink,
  LogOut,
  SlidersHorizontal,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";

interface AdminNavProps {
  userEmail?: string;
}

export function AdminNav({ userEmail }: AdminNavProps) {
  const pathname = usePathname();
  const router = useRouter();

  const handleLogout = async () => {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push("/admin/login");
    router.refresh();
  };

  const navItems = [
    { href: "/admin", label: "CMS & Stimulus", icon: SlidersHorizontal },
    { href: "/admin/results", label: "Hasil & Ekspor", icon: BarChart3 },
  ];

  const userInitial = userEmail ? userEmail.charAt(0).toUpperCase() : "A";

  return (
    <>
      {/* Top Floating Pill Navigation */}
      <header className="sticky top-0 z-30 bg-[#f4f4f4]/85 backdrop-blur-md">
        <div className="mx-auto max-w-[1400px] px-4 sm:px-6 pt-4 pb-2 flex items-center justify-between gap-3">
          {/* Brand Mark */}
          <Link
            href="/admin"
            className="flex items-center gap-2.5 shrink-0 group"
          >
            <span className="bg-hero-coral inline-flex h-10 w-10 items-center justify-center rounded-full text-white shadow-sm transition group-hover:scale-105">
              <Activity className="h-5 w-5" />
            </span>
            <span className="hidden sm:inline text-base font-bold tracking-tight text-[#1c1c1c]">
              IAT Lab
            </span>
          </Link>

          {/* Center Floating Pill Nav */}
          <nav className="flex items-center gap-1 rounded-full border border-neutral-200/80 bg-white p-1.5 shadow-[0_2px_12px_rgba(0,0,0,0.03)]">
            {navItems.map((item) => {
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`inline-flex items-center gap-1.5 rounded-full px-4 sm:px-5 py-2 text-xs sm:text-sm font-medium transition whitespace-nowrap ${
                    active
                      ? "bg-[#1c1c1c] text-white shadow-xs"
                      : "text-neutral-600 hover:bg-neutral-100 hover:text-[#1c1c1c]"
                  }`}
                >
                  <span>{item.label}</span>
                </Link>
              );
            })}
            <Link
              href="/"
              target="_blank"
              rel="noopener noreferrer"
              className="hidden md:inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-medium text-neutral-600 hover:bg-neutral-100 hover:text-[#1c1c1c] transition whitespace-nowrap"
            >
              <span>Pratinjau Tes</span>
              <ExternalLink className="h-3.5 w-3.5 opacity-70" />
            </Link>
          </nav>

          {/* Right Action Pill & Profile */}
          <div className="flex items-center gap-2 shrink-0">
            <Link
              href="/"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Lihat Tes"
              className="inline-flex md:hidden h-10 w-10 items-center justify-center rounded-full border border-neutral-200/80 bg-white text-neutral-600 shadow-[0_2px_12px_rgba(0,0,0,0.03)] hover:text-[#1c1c1c] transition"
            >
              <ExternalLink className="h-4 w-4" />
            </Link>

            <div className="flex items-center gap-2 rounded-full border border-neutral-200/80 bg-white p-1.5 pr-2 sm:pr-3 shadow-[0_2px_12px_rgba(0,0,0,0.03)]">
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-[#1c1c1c] text-xs font-bold text-white shrink-0">
                {userInitial}
              </span>
              {userEmail && (
                <div className="hidden lg:flex flex-col leading-tight max-w-[160px]">
                  <span className="text-xs font-semibold text-[#1c1c1c] truncate">
                    Peneliti
                  </span>
                  <span className="text-[11px] text-neutral-500 truncate">
                    {userEmail}
                  </span>
                </div>
              )}
              <button
                type="button"
                onClick={handleLogout}
                title="Keluar"
                aria-label="Keluar"
                className="inline-flex h-7 w-7 items-center justify-center rounded-full text-neutral-500 hover:bg-rose-50 hover:text-rose-600 transition"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* Slim Floating Left Rail (Desktop) */}
      <aside className="hidden xl:flex fixed left-5 top-1/2 -translate-y-1/2 z-20 flex-col gap-3">
        <div className="flex flex-col items-center gap-2 rounded-full border border-neutral-200/80 bg-white p-2 shadow-[0_4px_20px_rgba(0,0,0,0.04)]">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                title={item.label}
                aria-label={item.label}
                className={`inline-flex h-10 w-10 items-center justify-center rounded-full transition ${
                  active
                    ? "bg-[#1c1c1c] text-white shadow-xs"
                    : "text-neutral-500 hover:bg-neutral-100 hover:text-[#1c1c1c]"
                }`}
              >
                <Icon className="h-4.5 w-4.5" />
              </Link>
            );
          })}
          <Link
            href="/"
            target="_blank"
            rel="noopener noreferrer"
            title="Buka Tes Partisipan"
            aria-label="Buka Tes Partisipan"
            className="inline-flex h-10 w-10 items-center justify-center rounded-full text-neutral-500 hover:bg-neutral-100 hover:text-[#1c1c1c] transition"
          >
            <ExternalLink className="h-4.5 w-4.5" />
          </Link>
        </div>

        <div className="flex flex-col items-center rounded-full border border-neutral-200/80 bg-white p-2 shadow-[0_4px_20px_rgba(0,0,0,0.04)]">
          <button
            type="button"
            onClick={handleLogout}
            title="Keluar"
            aria-label="Keluar"
            className="inline-flex h-10 w-10 items-center justify-center rounded-full text-neutral-500 hover:bg-rose-50 hover:text-rose-600 transition"
          >
            <LogOut className="h-4.5 w-4.5" />
          </button>
        </div>
      </aside>
    </>
  );
}
