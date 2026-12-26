import Link from "next/link";
import { AlertCircle, Database, PauseCircle } from "lucide-react";
import { fetchActiveTest } from "@/lib/supabase/queries";
import { ParticipantFlow } from "@/components/participant/ParticipantFlow";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const { configured, error, test, stimuli } = await fetchActiveTest();

  if (!configured) {
    return (
      <main className="min-h-dvh flex items-center justify-center bg-[#f4f4f4] px-6">
        <div className="bento-card w-full max-w-lg p-8 space-y-4">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-amber-50 text-amber-600">
            <Database className="h-5 w-5" />
          </div>
          <h1 className="text-xl font-bold text-[#1c1c1c]">
            Konfigurasi Supabase Diperlukan
          </h1>
          <p className="text-sm leading-relaxed text-neutral-600">
            Tambahkan{" "}
            <code className="font-mono text-xs bg-[#f7f7f7] px-1.5 py-0.5 rounded-md">
              NEXT_PUBLIC_SUPABASE_URL
            </code>{" "}
            dan{" "}
            <code className="font-mono text-xs bg-[#f7f7f7] px-1.5 py-0.5 rounded-md">
              NEXT_PUBLIC_SUPABASE_ANON_KEY
            </code>{" "}
            pada file{" "}
            <code className="font-mono text-xs bg-[#f7f7f7] px-1.5 py-0.5 rounded-md">
              .env.local
            </code>
            , lalu jalankan{" "}
            <code className="font-mono text-xs bg-[#f7f7f7] px-1.5 py-0.5 rounded-md">
              supabase/schema.sql
            </code>{" "}
            di Supabase SQL Editor.
          </p>
        </div>
      </main>
    );
  }

  if (error) {
    return (
      <main className="min-h-dvh flex items-center justify-center bg-[#f4f4f4] px-6">
        <div className="bento-card w-full max-w-lg p-8 space-y-4">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-rose-50 text-rose-600">
            <AlertCircle className="h-5 w-5" />
          </div>
          <h1 className="text-xl font-bold text-[#1c1c1c]">
            Belum Terhubung ke Tabel Database
          </h1>
          <p className="text-sm leading-relaxed text-neutral-600">
            Pastikan skrip{" "}
            <code className="font-mono text-xs bg-[#f7f7f7] px-1.5 py-0.5 rounded-md">
              supabase/schema.sql
            </code>{" "}
            sudah dijalankan di Supabase SQL Editor dan kebijakan RLS aktif.
          </p>
          <p className="rounded-2xl bg-rose-50 border border-rose-100 p-3.5 font-mono text-xs text-rose-700 break-words">
            {error}
          </p>
          <Link
            href="/admin/login"
            className="inline-flex items-center justify-center rounded-full bg-[#1c1c1c] px-5 py-2.5 text-sm font-semibold text-white hover:bg-neutral-800 transition"
          >
            Buka Portal Admin
          </Link>
        </div>
      </main>
    );
  }

  if (!test) {
    return (
      <main className="min-h-dvh flex items-center justify-center bg-[#f4f4f4] px-6">
        <div className="bento-card w-full max-w-lg p-8 text-center space-y-4">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#f7f7f7] text-neutral-500">
            <PauseCircle className="h-6 w-6" />
          </div>
          <h1 className="text-xl font-bold text-[#1c1c1c]">
            Tes Sedang Tidak Aktif
          </h1>
          <p className="text-sm text-neutral-500 leading-relaxed">
            Saat ini belum ada sesi Implicit Association Test (IAT) yang
            diaktifkan oleh peneliti. Silakan hubungi peneliti atau aktifkan
            tes melalui panel admin.
          </p>
          <Link
            href="/admin/login"
            className="inline-flex items-center justify-center rounded-full bg-[#1c1c1c] px-6 py-2.5 text-sm font-semibold text-white hover:bg-neutral-800 transition"
          >
            Masuk sebagai Admin
          </Link>
        </div>
      </main>
    );
  }

  return <ParticipantFlow test={test} stimuli={stimuli} />;
}
