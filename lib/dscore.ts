import type { BlockOrder, TrialRecord } from "./types";

export type DScoreStrength = "none" | "slight" | "moderate" | "strong";

export interface DScoreResult {
  dScore: number | null; // Counterbalancing-adjusted D-score (rounded to 4 decimals)
  rawDScore: number | null; // Unadjusted (D1 + D2) / 2 before block_order sign flip
  d1: number | null; // (mean(B6) - mean(B3)) / pooled_sd(B3, B6)
  d2: number | null; // (mean(B7) - mean(B4)) / pooled_sd(B4, B7)
  isValid: boolean; // false if >10% of critical trials have rt_ms < 300
  criticalTrialCount: number;
  fastTrialCount: number; // rt_ms < 300 in critical blocks (3, 4, 6, 7)
  fastTrialPct: number; // 0..100
  excludedSlowCount: number; // rt_ms > 10000 in critical blocks
  errorCount: number;
  errorRatePct: number;
  meanLatencyByBlock: Record<number, number | null>;
  strength: DScoreStrength;
  shortLabel: string; // Bahasa Indonesia cutoff label
  interpretation: string; // Full Indonesian sentence with direction
  preferredSide: "target_a" | "target_b" | "neutral";
}

export const CRITICAL_BLOCKS = [3, 4, 6, 7] as const;
export const MAX_TRIAL_RT_MS = 10000;
export const FAST_TRIAL_THRESHOLD_MS = 300;
export const FAST_TRIAL_MAX_RATIO = 0.1;

function mean(values: number[]): number | null {
  if (values.length === 0) return null;
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    sum += values[i];
  }
  return sum / values.length;
}

/**
 * Inclusive sample standard deviation (n - 1 denominator), matching
 * Greenwald, Nosek, & Banaji (2003) Table 4 Step 6.
 */
function sampleStdDev(values: number[]): number | null {
  if (values.length < 2) return null;
  const m = mean(values);
  if (m === null) return null;
  let sqDiffSum = 0;
  for (let i = 0; i < values.length; i++) {
    const diff = values[i] - m;
    sqDiffSum += diff * diff;
  }
  const variance = sqDiffSum / (values.length - 1);
  const sd = Math.sqrt(variance);
  return sd > 0 ? sd : null;
}

function round4(n: number): number {
  return Math.round(n * 10000) / 10000;
}

export function interpretDScore(
  dScore: number | null,
  labels?: {
    targetA?: string;
    targetB?: string;
    attrA?: string;
    attrB?: string;
  }
): {
  strength: DScoreStrength;
  shortLabel: string;
  interpretation: string;
  preferredSide: "target_a" | "target_b" | "neutral";
} {
  const targetA = labels?.targetA ?? "Target A";
  const targetB = labels?.targetB ?? "Target B";
  const attrA = labels?.attrA ?? "Atribut A";

  if (dScore === null || !Number.isFinite(dScore)) {
    return {
      strength: "none",
      shortLabel: "Skor tidak dapat dihitung",
      interpretation:
        "Jumlah percobaan valid tidak mencukupi atau variasi waktu reaksi nol sehingga skor D tidak dapat dihitung.",
      preferredSide: "neutral",
    };
  }

  const absD = Math.abs(dScore);

  if (absD < 0.15) {
    return {
      strength: "none",
      shortLabel: "Hampir tidak ada preferensi otomatis",
      interpretation: `Hasil menunjukkan hampir tidak ada preferensi otomatis antara ${targetA} dan ${targetB}.`,
      preferredSide: "neutral",
    };
  }

  const preferred = dScore > 0 ? targetA : targetB;
  const other = dScore > 0 ? targetB : targetA;
  const preferredSide = dScore > 0 ? "target_a" : "target_b";

  if (absD < 0.35) {
    return {
      strength: "slight",
      shortLabel: "Preferensi otomatis lemah (slight)",
      interpretation: `Hasil menunjukkan preferensi otomatis lemah terhadap ${preferred} (asosiasi ${attrA}) dibandingkan ${other}.`,
      preferredSide,
    };
  }

  if (absD < 0.65) {
    return {
      strength: "moderate",
      shortLabel: "Preferensi otomatis sedang (moderate)",
      interpretation: `Hasil menunjukkan preferensi otomatis sedang terhadap ${preferred} (asosiasi ${attrA}) dibandingkan ${other}.`,
      preferredSide,
    };
  }

  return {
    strength: "strong",
    shortLabel: "Preferensi otomatis kuat (strong)",
    interpretation: `Hasil menunjukkan preferensi otomatis kuat terhadap ${preferred} (asosiasi ${attrA}) dibandingkan ${other}.`,
    preferredSide,
  };
}

/**
 * Greenwald, Nosek, & Banaji (2003) Improved IAT Scoring Algorithm (D-score)
 * with built-in error penalty (already included in trial.rt_ms).
 *
 * Steps:
 * 1. Keep only combined blocks: 3, 4, 6, 7.
 * 2. Exclude individual trials where rt_ms > 10000 ms.
 * 3. Mark is_valid = false if more than 10% of critical trials have rt_ms < 300 ms.
 * 4. Built-in error penalty is already included in rt_ms.
 * 5. Compute:
 *      D1 = (mean(B6) - mean(B3)) / pooled_sd(B3, B6)
 *      D2 = (mean(B7) - mean(B4)) / pooled_sd(B4, B7)
 *      D  = (D1 + D2) / 2
 *    If block_order === 'incongruent_first', flip sign so positive D always
 *    indicates stronger association between (Target A + Attr A) vs (Target B + Attr A).
 */
export function calculateDScore(
  trials: Pick<TrialRecord, "block" | "rt_ms" | "error">[],
  blockOrder: BlockOrder,
  labels?: {
    targetA?: string;
    targetB?: string;
    attrA?: string;
    attrB?: string;
  }
): DScoreResult {
  const criticalTrials = trials.filter((t) =>
    (CRITICAL_BLOCKS as readonly number[]).includes(t.block)
  );

  const criticalTrialCount = criticalTrials.length;
  const fastTrialCount = criticalTrials.filter(
    (t) => t.rt_ms < FAST_TRIAL_THRESHOLD_MS
  ).length;
  const fastTrialPct =
    criticalTrialCount > 0
      ? Math.round((fastTrialCount / criticalTrialCount) * 10000) / 100
      : 0;
  const isValid =
    criticalTrialCount > 0 &&
    fastTrialCount / criticalTrialCount <= FAST_TRIAL_MAX_RATIO;

  const usableTrials = criticalTrials.filter(
    (t) => Number.isFinite(t.rt_ms) && t.rt_ms <= MAX_TRIAL_RT_MS
  );
  const excludedSlowCount = criticalTrialCount - usableTrials.length;

  const errorCount = criticalTrials.filter((t) => t.error).length;
  const errorRatePct =
    criticalTrialCount > 0
      ? Math.round((errorCount / criticalTrialCount) * 10000) / 100
      : 0;

  const byBlock: Record<number, number[]> = {
    3: [],
    4: [],
    6: [],
    7: [],
  };

  for (const trial of usableTrials) {
    byBlock[trial.block].push(trial.rt_ms);
  }

  const m3 = mean(byBlock[3]);
  const m4 = mean(byBlock[4]);
  const m6 = mean(byBlock[6]);
  const m7 = mean(byBlock[7]);

  const sd36 = sampleStdDev([...byBlock[3], ...byBlock[6]]);
  const sd47 = sampleStdDev([...byBlock[4], ...byBlock[7]]);

  const rawD1 =
    m3 !== null && m6 !== null && sd36 !== null ? (m6 - m3) / sd36 : null;
  const rawD2 =
    m4 !== null && m7 !== null && sd47 !== null ? (m7 - m4) / sd47 : null;

  let rawDScore: number | null = null;
  if (rawD1 !== null && rawD2 !== null) {
    rawDScore = (rawD1 + rawD2) / 2;
  } else if (rawD1 !== null) {
    rawDScore = rawD1;
  } else if (rawD2 !== null) {
    rawDScore = rawD2;
  }

  // Normalize sign so positive D always represents Target A + Attr A association
  const sign = blockOrder === "incongruent_first" ? -1 : 1;
  const dScore =
    rawDScore !== null && Number.isFinite(rawDScore)
      ? round4(rawDScore * sign)
      : null;

  const interpretationInfo = interpretDScore(dScore, labels);

  return {
    dScore,
    rawDScore:
      rawDScore !== null && Number.isFinite(rawDScore)
        ? round4(rawDScore)
        : null,
    d1: rawD1 !== null && Number.isFinite(rawD1) ? round4(rawD1) : null,
    d2: rawD2 !== null && Number.isFinite(rawD2) ? round4(rawD2) : null,
    isValid,
    criticalTrialCount,
    fastTrialCount,
    fastTrialPct,
    excludedSlowCount,
    errorCount,
    errorRatePct,
    meanLatencyByBlock: {
      3: m3 !== null ? Math.round(m3 * 100) / 100 : null,
      4: m4 !== null ? Math.round(m4 * 100) / 100 : null,
      6: m6 !== null ? Math.round(m6 * 100) / 100 : null,
      7: m7 !== null ? Math.round(m7 * 100) / 100 : null,
    },
    ...interpretationInfo,
  };
}
