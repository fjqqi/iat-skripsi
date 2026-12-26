"use client";

import { useMemo, useState } from "react";
import {
  Activity,
  AlertCircle,
  CheckCircle2,
  Download,
  Eye,
  FileSpreadsheet,
  Loader2,
  Search,
  SlidersHorizontal,
  Trash2,
  TrendingUp,
  Users,
  X,
  XCircle,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import {
  buildRawTrialsCsv,
  buildSummaryCsv,
  downloadCsvFile,
} from "@/lib/csv";
import { calculateDScore } from "@/lib/dscore";
import type { BlockOrder, ResultRow, TestConfig } from "@/lib/types";

interface ResultsDashboardProps {
  results: ResultRow[];
  test: TestConfig | null;
  dbError?: string | null;
}

type ValidityFilter = "all" | "valid" | "excluded";
type OrderFilter = "all" | BlockOrder;

const SHORT_MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "Mei",
  "Jun",
  "Jul",
  "Agu",
  "Sep",
  "Okt",
  "Nov",
  "Des",
] as const;

function formatBirth(month?: number | null, year?: number | null): string | null {
  const monthName =
    month && month >= 1 && month <= 12 ? SHORT_MONTHS[month - 1] : null;
  if (monthName && year) return `${monthName} ${year}`;
  if (year) return String(year);
  if (monthName) return monthName;
  return null;
}

function formatDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat("id-ID", {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function ResultsDashboard({
  results: initialResults,
  test,
  dbError,
}: ResultsDashboardProps) {
  const [rows, setRows] = useState<ResultRow[]>(initialResults);
  const [validityFilter, setValidityFilter] = useState<ValidityFilter>("all");
  const [orderFilter, setOrderFilter] = useState<OrderFilter>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedRow, setSelectedRow] = useState<ResultRow | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<
    | { mode: "single"; row: ResultRow }
    | { mode: "filtered"; ids: string[] }
    | null
  >(null);
  const [deleting, setDeleting] = useState(false);
  const [toast, setToast] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  const showToast = (type: "success" | "error", message: string) => {
    setToast({ type, message });
    setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
    }, 5000);
  };

  const summaryStats = useMemo(() => {
    const total = rows.length;
    const validRows = rows.filter((r) => r.is_valid);
    const validCount = validRows.length;
    const excludedCount = total - validCount;
    const validRate = total > 0 ? Math.round((validCount / total) * 100) : 0;

    const congruentCount = rows.filter(
      (r) => r.block_order === "congruent_first"
    ).length;
    const incongruentCount = rows.filter(
      (r) => r.block_order === "incongruent_first"
    ).length;

    const totalTrials = rows.reduce(
      (acc, r) => acc + (Array.isArray(r.trials) ? r.trials.length : 0),
      0
    );

    const validScores = validRows
      .map((r) =>
        r.d_score !== null && r.d_score !== undefined ? Number(r.d_score) : null
      )
      .filter((v): v is number => v !== null && Number.isFinite(v));

    const avgD =
      validScores.length > 0
        ? validScores.reduce((a, b) => a + b, 0) / validScores.length
        : null;

    let sdD: number | null = null;
    if (validScores.length >= 2 && avgD !== null) {
      const variance =
        validScores.reduce((acc, v) => acc + (v - avgD) ** 2, 0) /
        (validScores.length - 1);
      sdD = Math.sqrt(variance);
    }

    // 5-bin D-score distribution (stacked Valid vs Eksklusi)
    const buckets = [
      { key: "strong_b", label: "≤-0.65", valid: 0, excluded: 0 },
      { key: "mod_b", label: "-0.6..-0.15", valid: 0, excluded: 0 },
      { key: "neutral", label: "Netral", valid: 0, excluded: 0 },
      { key: "mod_a", label: "+0.15..+0.6", valid: 0, excluded: 0 },
      { key: "strong_a", label: "≥+0.65", valid: 0, excluded: 0 },
    ];

    for (const r of rows) {
      if (r.d_score === null || r.d_score === undefined) continue;
      const d = Number(r.d_score);
      if (!Number.isFinite(d)) continue;
      let idx = 2;
      if (d <= -0.65) idx = 0;
      else if (d <= -0.15) idx = 1;
      else if (d < 0.15) idx = 2;
      else if (d < 0.65) idx = 3;
      else idx = 4;

      if (r.is_valid) buckets[idx].valid += 1;
      else buckets[idx].excluded += 1;
    }

    const maxBucketTotal = Math.max(
      1,
      ...buckets.map((b) => b.valid + b.excluded)
    );

    return {
      total,
      validCount,
      excludedCount,
      validRate,
      congruentCount,
      incongruentCount,
      totalTrials,
      avgD,
      sdD,
      validScoreCount: validScores.length,
      buckets,
      maxBucketTotal,
    };
  }, [rows]);

  const filteredResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return rows.filter((r) => {
      if (validityFilter === "valid" && !r.is_valid) return false;
      if (validityFilter === "excluded" && r.is_valid) return false;
      if (orderFilter !== "all" && r.block_order !== orderFilter) return false;
      if (q) {
        const demo = r.demographics ?? {};
        const haystack = [
          r.id,
          r.block_order,
          demo.region ?? "",
          demo.gender ?? "",
          demo.birth_year ? String(demo.birth_year) : "",
        ]
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [orderFilter, rows, searchQuery, validityFilter]);

  const handleConfirmDelete = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);

    try {
      const supabase = createClient();
      const targetIds =
        deleteTarget.mode === "single"
          ? [deleteTarget.row.id]
          : deleteTarget.ids;

      const { data: deletedRows, error } = await supabase
        .from("results")
        .delete()
        .in("id", targetIds)
        .select("id");

      if (error) throw error;

      if (!deletedRows || deletedRows.length === 0) {
        throw new Error(
          "Tidak ada baris yang terhapus. Pastikan kebijakan RLS DELETE pada tabel results sudah aktif di Supabase."
        );
      }

      const deletedSet = new Set(deletedRows.map((d: { id: string }) => d.id));
      setRows((prev) => prev.filter((r) => !deletedSet.has(r.id)));
      if (selectedRow && deletedSet.has(selectedRow.id)) {
        setSelectedRow(null);
      }
      setDeleteTarget(null);
      showToast(
        "success",
        deleteTarget.mode === "single"
          ? "Hasil tes berhasil dihapus."
          : `${deletedRows.length} hasil tes berhasil dihapus.`
      );
    } catch (err) {
      showToast(
        "error",
        err instanceof Error ? err.message : "Gagal menghapus hasil tes."
      );
    } finally {
      setDeleting(false);
    }
  };

  const handleExportSummary = () => {
    const stamp = new Date().toISOString().slice(0, 10);
    const csv = buildSummaryCsv(filteredResults, test ?? undefined);
    downloadCsvFile(`iat-summary-${stamp}.csv`, csv);
  };

  const handleExportRawTrials = () => {
    const stamp = new Date().toISOString().slice(0, 10);
    const csv = buildRawTrialsCsv(filteredResults);
    downloadCsvFile(`iat-raw-trials-${stamp}.csv`, csv);
  };

  const selectedAnalysis = useMemo(() => {
    if (!selectedRow) return null;
    return calculateDScore(
      Array.isArray(selectedRow.trials) ? selectedRow.trials : [],
      selectedRow.block_order,
      test
        ? {
            targetA: test.target_a_label,
            targetB: test.target_b_label,
            attrA: test.attr_a_label,
            attrB: test.attr_b_label,
          }
        : undefined
    );
  }, [selectedRow, test]);

  return (
    <div className="mx-auto max-w-[1280px] xl:pl-20 px-4 py-6 sm:px-6 space-y-6">
      {/* Greeting Header */}
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-2">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#1c1c1c]">
            Ringkasan Hasil Penelitian
          </h1>
          <p className="mt-1 text-sm text-neutral-500">
            {test ? (
              <>
                {test.title} &middot;{" "}
                <span className="font-medium text-neutral-700">
                  {test.target_a_label} vs {test.target_b_label}
                </span>
              </>
            ) : (
              "Pantau jumlah partisipan, validitas respons, dan distribusi skor D."
            )}
          </p>
        </div>
      </div>

      {toast && (
        <div
          className={`fixed bottom-5 right-5 z-50 flex items-center gap-2.5 rounded-full border px-5 py-3 text-sm font-medium shadow-lg ${
            toast.type === "success"
              ? "border-emerald-200 bg-white text-emerald-700"
              : "border-rose-200 bg-white text-rose-700"
          }`}
        >
          {toast.type === "success" ? (
            <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" />
          ) : (
            <AlertCircle className="h-4 w-4 text-rose-500 shrink-0" />
          )}
          <span>{toast.message}</span>
        </div>
      )}

      {dbError && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700 flex items-start gap-2.5">
          <AlertCircle className="h-5 w-5 shrink-0 mt-0.5" />
          <span>{dbError}</span>
        </div>
      )}

      {/* TOP BENTO GRID */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left Hero Card: Total Sessions + CSV Buttons + Counterbalance Breakdown */}
        <div className="lg:col-span-4 bento-card p-6 flex flex-col justify-between gap-5">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-neutral-500">
                Total Partisipan
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-[#f7f7f7] px-2.5 py-1 text-[11px] font-semibold text-neutral-600">
                <Users className="h-3 w-3" />
                7 Blok
              </span>
            </div>

            <div>
              <div className="text-4xl sm:text-[42px] font-bold tracking-tight text-[#1c1c1c] tabular-nums leading-none">
                {summaryStats.total}
              </div>
              <div className="mt-2.5 flex items-center gap-2 text-xs">
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-700">
                  <TrendingUp className="h-3 w-3" />
                  {summaryStats.validRate}% valid
                </span>
                <span className="text-neutral-500">dari seluruh sesi</span>
              </div>
            </div>

            {/* Two rounded-full CSV CTA buttons */}
            <div className="grid grid-cols-2 gap-2.5 pt-2">
              <button
                type="button"
                disabled={filteredResults.length === 0}
                onClick={handleExportSummary}
                className="inline-flex items-center justify-center gap-1.5 rounded-full bg-[#1c1c1c] px-4 py-2.5 text-xs font-semibold text-white hover:bg-neutral-800 transition disabled:opacity-40"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                Summary CSV
              </button>

              <button
                type="button"
                disabled={filteredResults.length === 0}
                onClick={handleExportRawTrials}
                className="inline-flex items-center justify-center gap-1.5 rounded-full border border-neutral-200 bg-[#f7f7f7] px-4 py-2.5 text-xs font-semibold text-[#1c1c1c] hover:bg-neutral-200/70 transition disabled:opacity-40"
              >
                <Download className="h-3.5 w-3.5" />
                Raw Trials
              </button>
            </div>
          </div>

          {/* Mini Counterbalance Cards */}
          <div className="space-y-2 border-t border-neutral-100 pt-4">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-[#1c1c1c]">
                Counterbalancing
              </span>
              <span className="text-neutral-400">Urutan acak</span>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div className="rounded-2xl border border-neutral-100 bg-[#f7f7f7] p-3">
                <p className="text-[11px] font-medium text-neutral-500 truncate">
                  Congruent First
                </p>
                <p className="mt-1 text-lg font-bold text-[#1c1c1c] tabular-nums">
                  {summaryStats.congruentCount}
                </p>
                <p className="text-[10px] font-medium text-emerald-600">Aktif</p>
              </div>
              <div className="rounded-2xl border border-neutral-100 bg-[#f7f7f7] p-3">
                <p className="text-[11px] font-medium text-neutral-500 truncate">
                  Incongruent First
                </p>
                <p className="mt-1 text-lg font-bold text-[#1c1c1c] tabular-nums">
                  {summaryStats.incongruentCount}
                </p>
                <p className="text-[10px] font-medium text-emerald-600">Aktif</p>
              </div>
            </div>
          </div>
        </div>

        {/* Middle 2x2 KPI Bento */}
        <div className="lg:col-span-4 grid grid-cols-2 gap-4">
          {/* Hero Coral-Orange Tile: Average D-score */}
          <div className="bg-hero-coral rounded-3xl p-5 text-white shadow-[0_10px_28px_rgba(241,90,41,0.22)] flex flex-col justify-between min-h-[146px]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-white/90">
                Rata-rata D-score
              </span>
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-white/20 text-white shrink-0">
                <Activity className="h-4 w-4" />
              </span>
            </div>
            <div>
              <div className="font-mono text-3xl font-bold tracking-tight tabular-nums">
                {summaryStats.avgD !== null
                  ? `${summaryStats.avgD > 0 ? "+" : ""}${summaryStats.avgD.toFixed(2)}`
                  : "—"}
              </div>
              <p className="mt-1.5 inline-flex items-center rounded-full bg-white/20 px-2 py-0.5 text-[10px] font-semibold text-white">
                {summaryStats.sdD !== null
                  ? `SD = ${summaryStats.sdD.toFixed(2)}`
                  : `n = ${summaryStats.validScoreCount} valid`}
              </p>
            </div>
          </div>

          {/* Sesi Valid */}
          <div className="bento-card p-5 flex flex-col justify-between min-h-[146px]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-neutral-500">
                Sesi Valid
              </span>
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[#f7f7f7] text-neutral-700 shrink-0">
                <CheckCircle2 className="h-4 w-4" />
              </span>
            </div>
            <div>
              <div className="text-3xl font-bold tracking-tight text-[#1c1c1c] tabular-nums">
                {summaryStats.validCount}
              </div>
              <p className="mt-1.5 inline-flex items-center rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                &le;10% &lt;300ms
              </p>
            </div>
          </div>

          {/* Sesi Eksklusi */}
          <div className="bento-card p-5 flex flex-col justify-between min-h-[146px]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-neutral-500">
                Eksklusi
              </span>
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[#f7f7f7] text-neutral-700 shrink-0">
                <XCircle className="h-4 w-4" />
              </span>
            </div>
            <div>
              <div className="text-3xl font-bold tracking-tight text-[#1c1c1c] tabular-nums">
                {summaryStats.excludedCount}
              </div>
              <p className="mt-1.5 inline-flex items-center rounded-full bg-rose-50 px-2 py-0.5 text-[10px] font-semibold text-rose-600">
                &gt;10% &lt;300ms
              </p>
            </div>
          </div>

          {/* Total Percobaan */}
          <div className="bento-card p-5 flex flex-col justify-between min-h-[146px]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-neutral-500">
                Total Trial
              </span>
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[#f7f7f7] text-neutral-700 shrink-0">
                <SlidersHorizontal className="h-4 w-4" />
              </span>
            </div>
            <div>
              <div className="text-3xl font-bold tracking-tight text-[#1c1c1c] tabular-nums">
                {summaryStats.totalTrials.toLocaleString("id-ID")}
              </div>
              <p className="mt-1.5 text-[11px] font-medium text-neutral-500">
                data mentah tersimpan
              </p>
            </div>
          </div>
        </div>

        {/* Right Chart Card: D-Score Distribution (Obsidian + Coral Striped Bars) */}
        <div className="lg:col-span-4 bento-card p-6 flex flex-col justify-between gap-4">
          <div>
            <h2 className="text-base font-bold text-[#1c1c1c]">
              Distribusi Skor D
            </h2>
            <p className="text-xs text-neutral-500 mt-0.5">
              Perbandingan sesi valid dan eksklusi per kategori
            </p>
          </div>

          <div className="rounded-2xl bg-[#f7f7f7] p-4 space-y-3">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-semibold text-neutral-700">
                Valid vs Eksklusi
              </span>
              <div className="flex items-center gap-3 text-neutral-500">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-sm bg-[#1c1c1c]" />
                  Valid
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-sm bg-[#f15a29]" />
                  Eksklusi
                </span>
              </div>
            </div>

            <div className="grid grid-cols-5 items-end gap-2.5 h-36 pt-3">
              {summaryStats.buckets.map((b) => {
                const total = b.valid + b.excluded;
                const validPct = Math.round(
                  (b.valid / summaryStats.maxBucketTotal) * 100
                );
                const exclPct = Math.round(
                  (b.excluded / summaryStats.maxBucketTotal) * 100
                );
                return (
                  <div
                    key={b.key}
                    className="flex flex-col items-center justify-end h-full gap-1.5"
                    title={`${b.label}: ${b.valid} valid, ${b.excluded} eksklusi`}
                  >
                    <span className="font-mono text-[10px] font-semibold text-neutral-500">
                      {total > 0 ? total : ""}
                    </span>
                    <div className="flex flex-col justify-end w-full max-w-[34px] h-[100px] gap-1">
                      {b.excluded > 0 && (
                        <div
                          className="w-full rounded-md bg-coral-striped transition-all"
                          style={{ height: `${Math.max(10, exclPct)}%` }}
                        />
                      )}
                      {b.valid > 0 && (
                        <div
                          className="w-full rounded-md bg-[#1c1c1c] transition-all"
                          style={{ height: `${Math.max(10, validPct)}%` }}
                        />
                      )}
                      {total === 0 && (
                        <div className="w-full h-1.5 rounded-full bg-neutral-200" />
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="grid grid-cols-5 gap-1 text-center font-mono text-[10px] text-neutral-500 pt-1">
              {summaryStats.buckets.map((b) => (
                <span key={b.key} className="truncate">
                  {b.label}
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* SECOND ROW: Validity Ratio Bar + Recent Sessions Table */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Validity Progress Card (matching "Monthly Spending Limit" card) */}
        <div className="lg:col-span-4 bento-card p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-[#1c1c1c]">
              Rasio Validitas Data
            </h2>
            <span className="font-mono text-xs font-bold text-[#f15a29]">
              {summaryStats.validRate}%
            </span>
          </div>

          <div className="h-3.5 w-full overflow-hidden rounded-full bg-track-striped p-0.5">
            <div
              className="h-full rounded-full bg-coral-striped transition-all duration-500"
              style={{ width: `${summaryStats.validRate}%` }}
            />
          </div>

          <div className="flex items-center justify-between text-xs text-neutral-500">
            <span>
              <strong className="font-mono text-[#1c1c1c]">
                {summaryStats.validCount}
              </strong>{" "}
              sesi valid
            </span>
            <span>
              dari{" "}
              <strong className="font-mono text-[#1c1c1c]">
                {summaryStats.total}
              </strong>{" "}
              total
            </span>
          </div>

          <p className="text-xs leading-relaxed text-neutral-500 pt-1 border-t border-neutral-100">
            Sesi otomatis ditandai eksklusi apabila lebih dari 10% percobaan pada
            blok kritis (3, 4, 6, 7) memiliki waktu reaksi di bawah 300 ms.
          </p>
        </div>

        {/* Participant Sessions Table Card */}
        <div className="lg:col-span-8 bento-card p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-[#1c1c1c]">
                Sesi Partisipan Terbaru
              </h2>
              <p className="text-xs text-neutral-500">
                Menampilkan {filteredResults.length} dari {rows.length} sesi
                (ekspor CSV mengikuti filter aktif)
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-neutral-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari ID / wilayah..."
                  className="w-40 sm:w-44 rounded-full border border-neutral-200 bg-[#f7f7f7] pl-8 pr-3 py-1.5 text-xs text-[#1c1c1c] placeholder:text-neutral-400 focus:border-[#1c1c1c] focus:bg-white focus:outline-none"
                />
              </div>

              <select
                value={validityFilter}
                onChange={(e) =>
                  setValidityFilter(e.target.value as ValidityFilter)
                }
                aria-label="Filter validitas"
                className="rounded-full border border-neutral-200 bg-white px-3 py-1.5 text-xs font-medium text-neutral-700 focus:border-[#1c1c1c] focus:outline-none"
              >
                <option value="all">Semua</option>
                <option value="valid">Valid</option>
                <option value="excluded">Eksklusi</option>
              </select>

              <select
                value={orderFilter}
                onChange={(e) => setOrderFilter(e.target.value as OrderFilter)}
                aria-label="Filter block order"
                className="rounded-full border border-neutral-200 bg-white px-3 py-1.5 text-xs font-medium text-neutral-700 focus:border-[#1c1c1c] focus:outline-none"
              >
                <option value="all">Semua Order</option>
                <option value="congruent_first">Congruent</option>
                <option value="incongruent_first">Incongruent</option>
              </select>

              {filteredResults.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    setDeleteTarget({
                      mode: "filtered",
                      ids: filteredResults.map((r) => r.id),
                    })
                  }
                  className="inline-flex items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-600 hover:bg-rose-100 transition"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Hapus Semua
                </button>
              )}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead>
                <tr className="rounded-xl bg-[#f7f7f7] text-left text-xs font-semibold text-neutral-500">
                  <th className="rounded-l-xl px-4 py-3">ID Anonim</th>
                  <th className="px-4 py-3">Demografis</th>
                  <th className="px-4 py-3">Order</th>
                  <th className="px-4 py-3 text-right">D-score</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Tanggal</th>
                  <th className="rounded-r-xl px-4 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {filteredResults.length === 0 ? (
                  <tr>
                    <td
                      colSpan={7}
                      className="px-4 py-12 text-center text-sm text-neutral-400"
                    >
                      Belum ada data sesi partisipan yang sesuai filter.
                    </td>
                  </tr>
                ) : (
                  filteredResults.map((row) => {
                    const demo = row.demographics ?? {};
                    const demoParts = [
                      formatBirth(demo.birth_month, demo.birth_year),
                      demo.gender || null,
                      demo.region || null,
                    ].filter(Boolean);
                    const dVal =
                      row.d_score !== null && row.d_score !== undefined
                        ? Number(row.d_score)
                        : null;

                    return (
                      <tr
                        key={row.id}
                        className="hover:bg-[#f7f7f7]/70 transition-colors"
                      >
                        <td className="px-4 py-3.5 font-mono text-xs font-semibold text-[#1c1c1c] whitespace-nowrap">
                          {row.id.slice(0, 8)}
                        </td>
                        <td className="px-4 py-3.5 text-xs text-neutral-700 max-w-[200px] truncate">
                          {demoParts.length > 0 ? demoParts.join(" · ") : "—"}
                        </td>
                        <td className="px-4 py-3.5 font-mono text-[11px] text-neutral-500 whitespace-nowrap">
                          {row.block_order === "congruent_first"
                            ? "congruent"
                            : "incongruent"}
                        </td>
                        <td className="px-4 py-3.5 font-mono text-sm font-bold text-[#1c1c1c] text-right whitespace-nowrap tabular-nums">
                          {dVal !== null && Number.isFinite(dVal)
                            ? `${dVal > 0 ? "+" : ""}${dVal.toFixed(3)}`
                            : "—"}
                        </td>
                        <td className="px-4 py-3.5 whitespace-nowrap">
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-neutral-700">
                            <span
                              className={`h-2 w-2 rounded-full ${
                                row.is_valid
                                  ? "bg-emerald-500"
                                  : "bg-[#f15a29]"
                              }`}
                            />
                            {row.is_valid ? "Valid" : "Eksklusi"}
                          </span>
                        </td>
                        <td className="px-4 py-3.5 text-xs text-neutral-500 whitespace-nowrap">
                          {formatDate(row.created_at)}
                        </td>
                        <td className="px-4 py-3.5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setSelectedRow(row)}
                              className="inline-flex items-center gap-1 rounded-full bg-[#f7f7f7] px-3 py-1.5 text-xs font-medium text-[#1c1c1c] hover:bg-neutral-200/70 transition"
                            >
                              <Eye className="h-3.5 w-3.5" />
                              Audit
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setDeleteTarget({ mode: "single", row })
                              }
                              aria-label={`Hapus sesi ${row.id.slice(0, 8)}`}
                              title="Hapus sesi"
                              className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-[#f7f7f7] text-neutral-500 hover:bg-rose-50 hover:text-rose-600 transition"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-xs"
          onClick={() => !deleting && setDeleteTarget(null)}
        >
          <div
            className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-rose-50 text-rose-600">
                <Trash2 className="h-5 w-5" />
              </div>
              <div className="space-y-1">
                <h2 className="text-base font-bold text-[#1c1c1c]">
                  {deleteTarget.mode === "single"
                    ? "Hapus Hasil Tes Ini?"
                    : `Hapus ${deleteTarget.ids.length} Hasil Tes?`}
                </h2>
                <p className="text-xs leading-relaxed text-neutral-500">
                  {deleteTarget.mode === "single" ? (
                    <>
                      Sesi{" "}
                      <span className="font-mono font-semibold text-[#1c1c1c]">
                        {deleteTarget.row.id.slice(0, 8)}
                      </span>{" "}
                      beserta seluruh data percobaannya akan dihapus permanen
                      dari database.
                    </>
                  ) : (
                    <>
                      Seluruh{" "}
                      <strong className="text-[#1c1c1c]">
                        {deleteTarget.ids.length} sesi
                      </strong>{" "}
                      yang sedang ditampilkan akan dihapus permanen. Pastikan
                      Anda sudah mengunduh CSV jika data masih diperlukan.
                    </>
                  )}
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
                className="rounded-full bg-[#f7f7f7] px-4 py-2 text-xs font-semibold text-neutral-700 hover:bg-neutral-200/70 transition disabled:opacity-50"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void handleConfirmDelete()}
                className="inline-flex items-center gap-1.5 rounded-full bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700 transition disabled:opacity-60"
              >
                {deleting ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Menghapus...
                  </>
                ) : (
                  <>
                    <Trash2 className="h-3.5 w-3.5" />
                    Ya, Hapus
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Audit Detail Modal */}
      {selectedRow && selectedAnalysis && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-xs"
          onClick={() => setSelectedRow(null)}
        >
          <div
            className="w-full max-w-3xl max-h-[85vh] overflow-hidden rounded-3xl bg-white shadow-2xl flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-neutral-100 px-6 py-5">
              <div>
                <h2 className="text-base font-bold text-[#1c1c1c]">
                  Audit Sesi{" "}
                  <span className="font-mono text-neutral-500">
                    {selectedRow.id.slice(0, 8)}
                  </span>
                </h2>
                <p className="text-xs text-neutral-500 mt-0.5">
                  {formatDate(selectedRow.created_at)} &middot;{" "}
                  <span className="font-mono">{selectedRow.block_order}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedRow(null)}
                className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-[#f7f7f7] text-neutral-600 hover:bg-neutral-200"
                aria-label="Tutup"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="overflow-y-auto p-6 space-y-5">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
                <div className="bg-hero-coral rounded-2xl p-3.5 text-white">
                  <div className="text-[11px] text-white/85">D-score</div>
                  <div className="font-mono text-lg font-bold mt-0.5 tabular-nums">
                    {selectedAnalysis.dScore !== null
                      ? selectedAnalysis.dScore.toFixed(4)
                      : "—"}
                  </div>
                </div>
                <div className="rounded-2xl bg-[#f7f7f7] p-3.5">
                  <div className="text-[11px] text-neutral-500">D1 / D2</div>
                  <div className="font-mono text-xs font-bold text-[#1c1c1c] mt-2 tabular-nums">
                    {selectedAnalysis.d1?.toFixed(3) ?? "—"} /{" "}
                    {selectedAnalysis.d2?.toFixed(3) ?? "—"}
                  </div>
                </div>
                <div className="rounded-2xl bg-[#f7f7f7] p-3.5">
                  <div className="text-[11px] text-neutral-500">
                    &lt;300 ms (Kritis)
                  </div>
                  <div className="font-mono text-lg font-bold text-[#1c1c1c] mt-0.5 tabular-nums">
                    {selectedAnalysis.fastTrialPct.toFixed(1)}%
                  </div>
                </div>
                <div className="rounded-2xl bg-[#f7f7f7] p-3.5">
                  <div className="text-[11px] text-neutral-500">
                    &gt;10.000 ms
                  </div>
                  <div className="font-mono text-lg font-bold text-[#1c1c1c] mt-0.5 tabular-nums">
                    {selectedAnalysis.excludedSlowCount}
                  </div>
                </div>
              </div>

              <div className="rounded-2xl bg-[#f7f7f7] p-4 text-xs text-neutral-700">
                <span className="font-semibold text-[#1c1c1c]">
                  Interpretasi:{" "}
                </span>
                {selectedAnalysis.interpretation}
              </div>

              <div className="overflow-hidden rounded-2xl border border-neutral-200/80">
                <table className="min-w-full divide-y divide-neutral-100 text-xs">
                  <thead className="bg-[#f7f7f7] text-left font-semibold text-neutral-500">
                    <tr>
                      <th className="px-3.5 py-2.5">#</th>
                      <th className="px-3.5 py-2.5">Blok</th>
                      <th className="px-3.5 py-2.5">Kategori</th>
                      <th className="px-3.5 py-2.5">Stimulus</th>
                      <th className="px-3.5 py-2.5 text-right">RT (ms)</th>
                      <th className="px-3.5 py-2.5">Error</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100 font-mono">
                    {(Array.isArray(selectedRow.trials)
                      ? selectedRow.trials
                      : []
                    ).map((t, i) => (
                      <tr
                        key={`${t.block}-${t.trial_index}-${i}`}
                        className={
                          t.rt_ms < 300
                            ? "bg-amber-50/70"
                            : t.rt_ms > 10000
                            ? "bg-rose-50/60"
                            : ""
                        }
                      >
                        <td className="px-3.5 py-2 text-neutral-400">
                          {i + 1}
                        </td>
                        <td className="px-3.5 py-2">{t.block}</td>
                        <td className="px-3.5 py-2">{t.category}</td>
                        <td className="px-3.5 py-2 font-sans truncate max-w-[200px]">
                          {t.stimulus_type === "image" ? "[Gambar]" : t.stimulus}
                        </td>
                        <td className="px-3.5 py-2 text-right tabular-nums">
                          {t.rt_ms.toFixed(1)}
                        </td>
                        <td className="px-3.5 py-2">
                          {t.error ? (
                            <span className="text-rose-600 font-bold">X</span>
                          ) : (
                            <span className="text-neutral-300">—</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
