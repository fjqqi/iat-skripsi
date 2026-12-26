"use client";

import { useState, Suspense } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Activity, AlertCircle, ArrowLeft, Loader2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = searchParams.get("next") || "/admin";
  const configError = searchParams.get("error") === "config";

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(
    configError
      ? "Konfigurasi Supabase belum diatur pada environment server."
      : null
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const supabase = createClient();
      const { error: authError } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });

      if (authError) {
        setError(
          authError.message === "Invalid login credentials"
            ? "Email atau kata sandi tidak valid."
            : authError.message
        );
        setLoading(false);
        return;
      }

      const safeNext = nextPath.startsWith("/admin") ? nextPath : "/admin";
      router.push(safeNext);
      router.refresh();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Gagal masuk. Silakan periksa konfigurasi Supabase."
      );
      setLoading(false);
    }
  };

  return (
    <main className="min-h-dvh flex flex-col items-center justify-center bg-[#f4f4f4] px-4 py-12">
      <div className="w-full max-w-md space-y-6">
        <div className="text-center space-y-3">
          <div className="bg-hero-coral mx-auto flex h-14 w-14 items-center justify-center rounded-full text-white shadow-sm">
            <Activity className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#1c1c1c]">
              Portal Peneliti
            </h1>
            <p className="mt-1 text-sm text-neutral-500">
              Masuk untuk mengelola stimulus dan memantau hasil IAT.
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="bento-card p-6 sm:p-8 space-y-5">
          {error && (
            <div className="rounded-2xl border border-rose-200 bg-rose-50 p-3.5 text-sm text-rose-700 flex items-start gap-2.5">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <div className="space-y-1.5">
            <label
              htmlFor="admin-email"
              className="block text-xs font-semibold uppercase tracking-wide text-neutral-500"
            >
              Email
            </label>
            <input
              id="admin-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="peneliti@universitas.ac.id"
              className="w-full rounded-2xl border border-neutral-200 bg-[#f7f7f7] px-4 py-3 text-sm text-[#1c1c1c] placeholder:text-neutral-400 focus:border-[#1c1c1c] focus:bg-white focus:outline-none transition"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="admin-password"
              className="block text-xs font-semibold uppercase tracking-wide text-neutral-500"
            >
              Kata Sandi
            </label>
            <input
              id="admin-password"
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full rounded-2xl border border-neutral-200 bg-[#f7f7f7] px-4 py-3 text-sm text-[#1c1c1c] placeholder:text-neutral-400 focus:border-[#1c1c1c] focus:bg-white focus:outline-none transition"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-[#1c1c1c] px-5 py-3.5 text-sm font-semibold text-white hover:bg-neutral-800 transition disabled:opacity-60"
          >
            {loading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Memverifikasi...
              </>
            ) : (
              "Masuk ke Dashboard"
            )}
          </button>

          <p className="text-center text-xs text-neutral-400">
            Pendaftaran publik dinonaktifkan. Akun peneliti dibuat langsung di
            dashboard Supabase Authentication.
          </p>
        </form>

        <div className="text-center">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 rounded-full border border-neutral-200/80 bg-white px-4 py-2 text-xs font-medium text-neutral-600 shadow-xs hover:text-[#1c1c1c] transition"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Kembali ke Tes Partisipan
          </Link>
        </div>
      </div>
    </main>
  );
}

export default function AdminLoginPage() {
  return (
    <Suspense
      fallback={
        <main className="min-h-dvh flex items-center justify-center bg-[#f4f4f4]">
          <Loader2 className="h-6 w-6 animate-spin text-neutral-500" />
        </main>
      }
    >
      <LoginForm />
    </Suspense>
  );
}
