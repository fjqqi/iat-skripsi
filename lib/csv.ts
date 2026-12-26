import type { ResultRow, TestConfig } from "./types";
import { calculateDScore } from "./dscore";

function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  const str = String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function buildCsv(headers: string[], rows: unknown[][]): string {
  const headerLine = headers.map(escapeCsvCell).join(",");
  const bodyLines = rows.map((row) => row.map(escapeCsvCell).join(","));
  // Include UTF-8 BOM so Excel opens Indonesian characters cleanly
  return "\uFEFF" + [headerLine, ...bodyLines].join("\r\n");
}

export function buildSummaryCsv(
  results: ResultRow[],
  testConfig?: Pick<
    TestConfig,
    "target_a_label" | "target_b_label" | "attr_a_label" | "attr_b_label"
  >
): string {
  const headers = [
    "participant_id",
    "created_at",
    "block_order",
    "is_valid",
    "d_score",
    "d1",
    "d2",
    "interpretation",
    "birth_month",
    "birth_year",
    "gender",
    "region",
    "critical_trials",
    "fast_trials_under_300ms",
    "fast_trials_pct",
    "excluded_slow_over_10000ms",
    "error_count",
    "error_rate_pct",
    "mean_rt_b3_ms",
    "mean_rt_b4_ms",
    "mean_rt_b6_ms",
    "mean_rt_b7_ms",
    "total_trials_recorded",
  ];

  const labels = testConfig
    ? {
        targetA: testConfig.target_a_label,
        targetB: testConfig.target_b_label,
        attrA: testConfig.attr_a_label,
        attrB: testConfig.attr_b_label,
      }
    : undefined;

  const rows = results.map((r) => {
    const trials = Array.isArray(r.trials) ? r.trials : [];
    const analysis = calculateDScore(trials, r.block_order, labels);
    const demo = r.demographics ?? {};

    return [
      r.id,
      r.created_at,
      r.block_order,
      r.is_valid ? 1 : 0,
      r.d_score ?? analysis.dScore ?? "",
      analysis.d1 ?? "",
      analysis.d2 ?? "",
      analysis.shortLabel,
      demo.birth_month ?? "",
      demo.birth_year ?? "",
      demo.gender ?? "",
      demo.region ?? "",
      analysis.criticalTrialCount,
      analysis.fastTrialCount,
      analysis.fastTrialPct,
      analysis.excludedSlowCount,
      analysis.errorCount,
      analysis.errorRatePct,
      analysis.meanLatencyByBlock[3] ?? "",
      analysis.meanLatencyByBlock[4] ?? "",
      analysis.meanLatencyByBlock[6] ?? "",
      analysis.meanLatencyByBlock[7] ?? "",
      trials.length,
    ];
  });

  return buildCsv(headers, rows);
}

export function buildRawTrialsCsv(results: ResultRow[]): string {
  const headers = [
    "participant_id",
    "created_at",
    "block_order",
    "is_valid",
    "d_score",
    "block",
    "trial_index",
    "global_index",
    "category",
    "stimulus_type",
    "stimulus",
    "expected_side",
    "rt_ms",
    "error",
  ];

  const rows: unknown[][] = [];

  for (const r of results) {
    const trials = Array.isArray(r.trials) ? r.trials : [];
    for (const t of trials) {
      rows.push([
        r.id,
        r.created_at,
        r.block_order,
        r.is_valid ? 1 : 0,
        r.d_score ?? "",
        t.block,
        t.trial_index,
        t.global_index,
        t.category,
        t.stimulus_type,
        t.stimulus,
        t.expected_side,
        Math.round(t.rt_ms * 100) / 100,
        t.error ? 1 : 0,
      ]);
    }
  }

  return buildCsv(headers, rows);
}

export function downloadCsvFile(filename: string, csvContent: string): void {
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.setAttribute("download", filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
