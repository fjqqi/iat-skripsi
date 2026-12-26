"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  ChevronRight,
  Clock,
  Info,
  Loader2,
  RefreshCw,
  ShieldCheck,
  X,
} from "lucide-react";
import {
  generateBlockTrials,
  getBlockDefinitions,
  getCategoryLabel,
  groupStimuliByCategory,
  hasCompleteStimuli,
  isAttributeCategory,
  pickRandomBlockOrder,
  type PlannedTrial,
} from "@/lib/iat-engine";
import { calculateDScore, type DScoreResult } from "@/lib/dscore";
import { preloadImages } from "@/lib/preload";
import { createClient } from "@/lib/supabase/client";
import type {
  BlockDefinition,
  BlockOrder,
  Demographics,
  Side,
  Stimulus,
  StimulusCategory,
  TestConfig,
  TrialRecord,
} from "@/lib/types";
import { DScoreGauge } from "./DScoreGauge";

type Stage =
  | "consent"
  | "preload"
  | "overview"
  | "block_intro"
  | "running"
  | "saving"
  | "feedback";

const ITI_MS = 250; // Standard inter-trial interval in ms

interface ParticipantFlowProps {
  test: TestConfig;
  stimuli: Stimulus[];
}

function CategoryBadge({
  category,
  config,
  size = "md",
}: {
  category: StimulusCategory;
  config: TestConfig;
  size?: "sm" | "md" | "lg";
}) {
  const isAttr = isAttributeCategory(category);
  const label = getCategoryLabel(category, config);
  const colorClass = isAttr ? "text-emerald-700" : "text-blue-700";
  const sizeClass =
    size === "lg"
      ? "text-lg sm:text-2xl font-bold"
      : size === "sm"
      ? "text-sm font-semibold"
      : "text-base sm:text-lg font-bold";

  return <span className={`${colorClass} ${sizeClass}`}>{label}</span>;
}

const MONTH_OPTIONS = [
  { value: 1, label: "Januari" },
  { value: 2, label: "Februari" },
  { value: 3, label: "Maret" },
  { value: 4, label: "April" },
  { value: 5, label: "Mei" },
  { value: 6, label: "Juni" },
  { value: 7, label: "Juli" },
  { value: 8, label: "Agustus" },
  { value: 9, label: "September" },
  { value: 10, label: "Oktober" },
  { value: 11, label: "November" },
  { value: 12, label: "Desember" },
] as const;

const CURRENT_YEAR = new Date().getFullYear();

export function ParticipantFlow({ test, stimuli }: ParticipantFlowProps) {
  const [stage, setStage] = useState<Stage>("consent");
  const [consentChecked, setConsentChecked] = useState(false);

  // Optional anonymous demographics
  const [birthMonthInput, setBirthMonthInput] = useState("");
  const [birthYearInput, setBirthYearInput] = useState("");
  const [genderInput, setGenderInput] = useState("");
  const [regionInput, setRegionInput] = useState("");

  // Preload state
  const [preloadProgress, setPreloadProgress] = useState({
    loaded: 0,
    total: 0,
    failedCount: 0,
  });

  // Session state
  const [blockOrder, setBlockOrder] = useState<BlockOrder>("congruent_first");
  const [blockIndex, setBlockIndex] = useState(0); // 0..6
  const [trialIdxInBlock, setTrialIdxInBlock] = useState(0);
  const [currentTrial, setCurrentTrial] = useState<PlannedTrial | null>(null);
  const [inIti, setInIti] = useState(false);
  const [showErrorX, setShowErrorX] = useState(false);
  const [pressedSide, setPressedSide] = useState<Side | null>(null);

  // Completion / saving state
  const [saveError, setSaveError] = useState<string | null>(null);
  const [isRetryingSave, setIsRetryingSave] = useState(false);
  const [savedResultId, setSavedResultId] = useState<string | null>(null);
  const [dScoreResult, setDScoreResult] = useState<DScoreResult | null>(null);

  // High-precision timing & zero-re-render trial refs
  const blocksRef = useRef<BlockDefinition[]>([]);
  const blockTrialsRef = useRef<PlannedTrial[]>([]);
  const completedTrialsRef = useRef<TrialRecord[]>([]);
  const trialStartPerfRef = useRef<number | null>(null);
  const awaitingResponseRef = useRef(false);
  const hadErrorOnTrialRef = useRef(false);
  const itiTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const rafRef = useRef<number | null>(null);
  const demographicsRef = useRef<Demographics>({});
  const blockOrderRef = useRef<BlockOrder>("congruent_first");

  const stimuliCheck = useMemo(() => hasCompleteStimuli(stimuli), [stimuli]);
  const groupedStimuli = useMemo(
    () => groupStimuliByCategory(stimuli),
    [stimuli]
  );

  const imageUrls = useMemo(
    () =>
      stimuli
        .filter((s) => s.type === "image")
        .map((s) => s.content),
    [stimuli]
  );

  const totalPlannedTrials = useMemo(() => {
    const blocks = getBlockDefinitions("congruent_first", test.test_mode);
    return blocks.reduce((acc, b) => acc + b.trialCount, 0);
  }, [test.test_mode]);

  const currentBlockDef = blocksRef.current[blockIndex] ?? null;

  // Cleanup timers on unmount
  useEffect(() => {
    return () => {
      if (itiTimeoutRef.current) clearTimeout(itiTimeoutRef.current);
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  const persistResult = useCallback(
    async (
      finalTrials: TrialRecord[],
      order: BlockOrder,
      score: DScoreResult,
      demographics: Demographics,
      options?: { isRetry?: boolean }
    ) => {
      setSaveError(null);
      if (options?.isRetry) {
        setIsRetryingSave(true);
      } else {
        setStage("saving");
      }

      try {
        const supabase = createClient();
        const clientSessionId =
          typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
            ? crypto.randomUUID()
            : undefined;

        const payload = {
          ...(clientSessionId ? { id: clientSessionId } : {}),
          test_id: test.id,
          demographics,
          block_order: order,
          d_score: score.dScore,
          is_valid: score.isValid,
          trials: finalTrials,
        };

        // Do NOT chain .select() — anonymous participants only have INSERT
        // permission on `results` (RLS restricts SELECT to authenticated admins).
        const { error } = await supabase.from("results").insert(payload);

        if (error) {
          throw error;
        }

        setSavedResultId(clientSessionId ?? "terekam");
        setSaveError(null);
        setStage("feedback");
      } catch (err) {
        const message =
          err instanceof Error
            ? err.message
            : typeof err === "object" &&
              err !== null &&
              "message" in err &&
              typeof (err as { message: unknown }).message === "string"
            ? (err as { message: string }).message
            : "Terjadi kendala saat menyimpan hasil ke server.";
        setSaveError(message);
        // Always show score interpretation & gauge to anonymous participants
        // even if saving failed; retry banner is displayed at top of feedback.
        setStage("feedback");
      } finally {
        setIsRetryingSave(false);
      }
    },
    [test.id]
  );

  const presentTrial = useCallback(
    (trial: PlannedTrial) => {
      setShowErrorX(false);
      setInIti(false);
      setCurrentTrial(trial);
      hadErrorOnTrialRef.current = false;
      awaitingResponseRef.current = false;
      trialStartPerfRef.current = null;

      // Record exact paint-aligned onset timestamp using performance.now()
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      rafRef.current = requestAnimationFrame(() => {
        trialStartPerfRef.current = performance.now();
        awaitingResponseRef.current = true;
      });
    },
    []
  );

  const startBlock = useCallback(
    (idx: number) => {
      const blockDef = blocksRef.current[idx];
      if (!blockDef) return;

      const startGlobalIndex = completedTrialsRef.current.length + 1;
      const planned = generateBlockTrials(
        blockDef,
        groupedStimuli,
        startGlobalIndex
      );
      blockTrialsRef.current = planned;
      setBlockIndex(idx);
      setTrialIdxInBlock(0);
      setStage("running");
      presentTrial(planned[0]);
    },
    [groupedStimuli, presentTrial]
  );

  const finishTest = useCallback(() => {
    awaitingResponseRef.current = false;
    setCurrentTrial(null);

    const finalTrials = completedTrialsRef.current;
    const order = blockOrderRef.current;
    const score = calculateDScore(finalTrials, order, {
      targetA: test.target_a_label,
      targetB: test.target_b_label,
      attrA: test.attr_a_label,
      attrB: test.attr_b_label,
    });

    setDScoreResult(score);
    void persistResult(finalTrials, order, score, demographicsRef.current);
  }, [
    persistResult,
    test.attr_a_label,
    test.attr_b_label,
    test.target_a_label,
    test.target_b_label,
  ]);

  const handleResponse = useCallback(
    (side: Side) => {
      if (stage !== "running" || !awaitingResponseRef.current || !currentTrial) {
        return;
      }

      setPressedSide(side);
      setTimeout(() => setPressedSide(null), 90);

      if (side !== currentTrial.expectedSide) {
        // Built-in error penalty: show red X and KEEP the timer running!
        hadErrorOnTrialRef.current = true;
        setShowErrorX(true);
        return;
      }

      // Correct response! Compute high-precision elapsed RT (error penalty included)
      const now = performance.now();
      const start = trialStartPerfRef.current ?? now;
      const rtMs = Math.max(0, Math.round((now - start) * 100) / 100);

      awaitingResponseRef.current = false;
      setShowErrorX(false);

      const record: TrialRecord = {
        block: currentTrial.blockNumber,
        trial_index: currentTrial.trialIndex,
        global_index: currentTrial.globalIndex,
        category: currentTrial.stimulus.category,
        stimulus_id: currentTrial.stimulus.id,
        stimulus: currentTrial.stimulus.content,
        stimulus_type: currentTrial.stimulus.type,
        expected_side: currentTrial.expectedSide,
        rt_ms: rtMs,
        error: hadErrorOnTrialRef.current,
      };
      completedTrialsRef.current.push(record);

      const nextTrialIdx = trialIdxInBlock + 1;
      const blockTrials = blockTrialsRef.current;

      setInIti(true);

      if (nextTrialIdx < blockTrials.length) {
        itiTimeoutRef.current = setTimeout(() => {
          setTrialIdxInBlock(nextTrialIdx);
          presentTrial(blockTrials[nextTrialIdx]);
        }, ITI_MS);
      } else {
        const nextBlockIdx = blockIndex + 1;
        itiTimeoutRef.current = setTimeout(() => {
          setInIti(false);
          setCurrentTrial(null);
          if (nextBlockIdx < blocksRef.current.length) {
            setBlockIndex(nextBlockIdx);
            setStage("block_intro");
          } else {
            finishTest();
          }
        }, ITI_MS);
      }
    },
    [blockIndex, currentTrial, finishTest, presentTrial, stage, trialIdxInBlock]
  );

  // Keyboard listener for E (Left), I (Right), and Space/Enter on block_intro
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      if (typeof e.key !== "string") return;

      const key = e.key.toLowerCase();

      if (stage === "running") {
        if (key === "e") {
          e.preventDefault();
          handleResponse("left");
        } else if (key === "i") {
          e.preventDefault();
          handleResponse("right");
        }
      } else if (stage === "overview") {
        if (key === " " || key === "enter") {
          e.preventDefault();
          setStage("block_intro");
        }
      } else if (stage === "block_intro") {
        if (key === " " || key === "enter") {
          e.preventDefault();
          startBlock(blockIndex);
        }
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [blockIndex, handleResponse, stage, startBlock]);

  const handleConsentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!consentChecked || !stimuliCheck.ok) return;

    // Parse optional anonymous demographics
    const demo: Demographics = {};
    const parsedMonth = birthMonthInput.trim()
      ? parseInt(birthMonthInput.trim(), 10)
      : null;
    const parsedYear = birthYearInput.trim()
      ? parseInt(birthYearInput.trim(), 10)
      : null;
    if (parsedMonth !== null && Number.isFinite(parsedMonth) && parsedMonth >= 1 && parsedMonth <= 12) {
      demo.birth_month = parsedMonth;
    }
    if (
      parsedYear !== null &&
      Number.isFinite(parsedYear) &&
      parsedYear >= 1920 &&
      parsedYear <= CURRENT_YEAR
    ) {
      demo.birth_year = parsedYear;
    }
    if (genderInput.trim()) demo.gender = genderInput.trim();
    if (regionInput.trim()) demo.region = regionInput.trim();
    demographicsRef.current = demo;

    // Randomize counterbalancing at session start
    const chosenOrder = pickRandomBlockOrder();
    blockOrderRef.current = chosenOrder;
    setBlockOrder(chosenOrder);
    blocksRef.current = getBlockDefinitions(chosenOrder, test.test_mode);
    completedTrialsRef.current = [];
    setBlockIndex(0);
    setSaveError(null);
    setSavedResultId(null);
    setDScoreResult(null);

    if (imageUrls.length > 0) {
      setStage("preload");
      setPreloadProgress({ loaded: 0, total: imageUrls.length, failedCount: 0 });
      const res = await preloadImages(imageUrls, (loaded, total) => {
        setPreloadProgress((prev) => ({ ...prev, loaded, total }));
      });
      setPreloadProgress({
        loaded: res.loaded,
        total: res.total,
        failedCount: res.failed.length,
      });
      setStage("overview");
    } else {
      setStage("overview");
    }
  };

  const handleRestart = () => {
    setStage("consent");
    setConsentChecked(false);
    setBlockIndex(0);
    setTrialIdxInBlock(0);
    setCurrentTrial(null);
    setShowErrorX(false);
    setSaveError(null);
    setSavedResultId(null);
    setDScoreResult(null);
    completedTrialsRef.current = [];
  };

  // ------------------------- STAGE 1: INFORMED CONSENT -------------------------
  if (stage === "consent") {
    return (
      <main className="min-h-dvh bg-[#f4f4f4] px-4 py-6 sm:py-10">
        <div className="mx-auto max-w-3xl space-y-5">
          {/* Top Floating Minimal Bar */}
          <header className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span className="bg-hero-coral inline-flex h-10 w-10 items-center justify-center rounded-full text-white shadow-sm">
                <Activity className="h-5 w-5" />
              </span>
              <div>
                <p className="text-sm font-bold tracking-tight text-[#1c1c1c] leading-none">
                  IAT Lab
                </p>
                <p className="text-[11px] text-neutral-500 mt-0.5">
                  Penelitian Skripsi Psikologi
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {test.test_mode === "demo" && (
                <span className="inline-flex items-center rounded-full bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-700 border border-amber-200/70">
                  Demo ({totalPlannedTrials})
                </span>
              )}
              <span className="inline-flex items-center gap-1.5 rounded-full border border-neutral-200/80 bg-white px-3.5 py-1.5 text-xs font-medium text-neutral-600 shadow-xs">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                Anonim
              </span>
            </div>
          </header>

          {/* Hero Banner Card */}
          <div className="bento-card p-6 sm:p-8 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
              <div className="space-y-2 max-w-xl">
                <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#1c1c1c] leading-tight">
                  {test.title}
                </h1>
                <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[#f7f7f7] px-3 py-1 font-medium text-neutral-600">
                    <Clock className="h-3.5 w-3.5 text-[#f15a29]" />
                    {test.test_mode === "demo" ? "± 1–2 menit" : "± 5–7 menit"}
                  </span>
                  <span className="inline-flex items-center rounded-full bg-[#f7f7f7] px-3 py-1 font-medium text-neutral-600">
                    7 Blok &middot; {totalPlannedTrials} percobaan
                  </span>
                  {imageUrls.length > 0 && (
                    <span className="inline-flex items-center rounded-full bg-[#f7f7f7] px-3 py-1 font-medium text-neutral-600">
                      {imageUrls.length} gambar
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Category Preview Pills */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="rounded-2xl bg-[#f7f7f7] p-4 flex items-center justify-between gap-3">
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-neutral-400">
                    Kategori Target
                  </div>
                  <div className="mt-1 text-sm font-bold text-blue-700">
                    {test.target_a_label} / {test.target_b_label}
                  </div>
                </div>
                <span className="h-8 w-8 rounded-full bg-white flex items-center justify-center text-xs font-bold text-blue-700 shadow-xs">
                  T
                </span>
              </div>
              <div className="rounded-2xl bg-[#f7f7f7] p-4 flex items-center justify-between gap-3">
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-neutral-400">
                    Kategori Atribut
                  </div>
                  <div className="mt-1 text-sm font-bold text-emerald-700">
                    {test.attr_a_label} / {test.attr_b_label}
                  </div>
                </div>
                <span className="h-8 w-8 rounded-full bg-white flex items-center justify-center text-xs font-bold text-emerald-700 shadow-xs">
                  A
                </span>
              </div>
            </div>
          </div>

          {/* Consent & Demographics Form Card */}
          <form onSubmit={handleConsentSubmit} className="bento-card p-6 sm:p-8 space-y-6">
            {!stimuliCheck.ok && (
              <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 flex gap-3">
                <AlertTriangle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold">Stimulus belum lengkap</p>
                  <p className="mt-0.5 text-amber-800">
                    Kategori berikut belum memiliki stimulus:{" "}
                    {stimuliCheck.missing.join(", ")}. Silakan lengkapi di
                    halaman Admin CMS terlebih dahulu.
                  </p>
                </div>
              </div>
            )}

            {/* Consent Text */}
            <section className="space-y-2">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-neutral-400">
                Lembar Persetujuan (Informed Consent)
              </h2>
              <div className="rounded-2xl bg-[#f7f7f7] p-4 sm:p-5 text-sm leading-relaxed text-neutral-700 whitespace-pre-line">
                {test.consent_text}
              </div>
            </section>

            {/* Brief instructions */}
            {test.instructions_text && (
              <section className="space-y-2">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-neutral-400">
                  Petunjuk Singkat
                </h2>
                <div className="rounded-2xl border border-[#f15a29]/15 bg-[#fff5f2] p-4 text-sm leading-relaxed text-neutral-700 whitespace-pre-line flex gap-3">
                  <Info className="h-4 w-4 text-[#f15a29] shrink-0 mt-0.5" />
                  <div>{test.instructions_text}</div>
                </div>
              </section>
            )}

            {/* Optional Demographics */}
            <section className="space-y-3 border-t border-neutral-100 pt-5">
              <div>
                <h2 className="text-sm font-bold text-[#1c1c1c]">
                  Data Demografis{" "}
                  <span className="font-normal text-neutral-400">
                    (Opsional &amp; Anonim)
                  </span>
                </h2>
                <p className="text-xs text-neutral-500 mt-0.5">
                  Boleh dikosongkan. Digunakan hanya untuk analisis agregat penelitian.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="demo-birth-month"
                    className="block text-xs font-semibold text-neutral-600 mb-1.5"
                  >
                    Bulan Lahir
                  </label>
                  <select
                    id="demo-birth-month"
                    value={birthMonthInput}
                    onChange={(e) => setBirthMonthInput(e.target.value)}
                    className="w-full rounded-2xl border border-neutral-200 bg-[#f7f7f7] px-3.5 py-2.5 text-sm text-[#1c1c1c] focus:border-[#1c1c1c] focus:bg-white focus:outline-none transition"
                  >
                    <option value="">Tidak disebutkan</option>
                    {MONTH_OPTIONS.map((m) => (
                      <option key={m.value} value={m.value}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label
                    htmlFor="demo-birth-year"
                    className="block text-xs font-semibold text-neutral-600 mb-1.5"
                  >
                    Tahun Lahir
                  </label>
                  <input
                    id="demo-birth-year"
                    type="number"
                    min={1920}
                    max={CURRENT_YEAR}
                    inputMode="numeric"
                    placeholder="cth. 2003"
                    value={birthYearInput}
                    onChange={(e) => setBirthYearInput(e.target.value)}
                    className="w-full rounded-2xl border border-neutral-200 bg-[#f7f7f7] px-3.5 py-2.5 text-sm text-[#1c1c1c] placeholder:text-neutral-400 focus:border-[#1c1c1c] focus:bg-white focus:outline-none transition"
                  />
                </div>
                <div>
                  <label
                    htmlFor="demo-gender"
                    className="block text-xs font-semibold text-neutral-600 mb-1.5"
                  >
                    Jenis Kelamin
                  </label>
                  <select
                    id="demo-gender"
                    value={genderInput}
                    onChange={(e) => setGenderInput(e.target.value)}
                    className="w-full rounded-2xl border border-neutral-200 bg-[#f7f7f7] px-3.5 py-2.5 text-sm text-[#1c1c1c] focus:border-[#1c1c1c] focus:bg-white focus:outline-none transition"
                  >
                    <option value="">Tidak disebutkan</option>
                    <option value="Laki-laki">Laki-laki</option>
                    <option value="Perempuan">Perempuan</option>
                    <option value="Lainnya">Lainnya</option>
                  </select>
                </div>
                <div>
                  <label
                    htmlFor="demo-region"
                    className="block text-xs font-semibold text-neutral-600 mb-1.5"
                  >
                    Domisili / Wilayah
                  </label>
                  <input
                    id="demo-region"
                    type="text"
                    maxLength={80}
                    placeholder="cth. Jawa Barat"
                    value={regionInput}
                    onChange={(e) => setRegionInput(e.target.value)}
                    className="w-full rounded-2xl border border-neutral-200 bg-[#f7f7f7] px-3.5 py-2.5 text-sm text-[#1c1c1c] placeholder:text-neutral-400 focus:border-[#1c1c1c] focus:bg-white focus:outline-none transition"
                  />
                </div>
              </div>
            </section>

            {/* Consent Checkbox */}
            <label className="flex items-start gap-3 rounded-2xl border border-neutral-200/80 bg-[#f7f7f7] p-4 cursor-pointer hover:bg-neutral-100 transition-colors">
              <input
                type="checkbox"
                checked={consentChecked}
                onChange={(e) => setConsentChecked(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-neutral-300 accent-[#f15a29]"
              />
              <span className="text-sm text-[#1c1c1c] leading-snug">
                Saya telah membaca lembar persetujuan di atas dan secara
                sukarela bersedia berpartisipasi dalam penelitian ini.
              </span>
            </label>

            <button
              type="submit"
              disabled={!consentChecked || !stimuliCheck.ok}
              className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-[#1c1c1c] px-6 py-4 text-sm font-semibold text-white shadow-sm transition hover:bg-neutral-800 disabled:cursor-not-allowed disabled:bg-neutral-200 disabled:text-neutral-400"
            >
              Lanjut ke Ringkasan Tes
              <ChevronRight className="h-4 w-4" />
            </button>
          </form>

          <footer className="pb-4 text-center text-xs text-neutral-400">
            <span>Prosedur Implicit Association Test (Greenwald et al., 2003)</span>
            <span className="mx-2">&middot;</span>
            <Link
              href="/admin"
              className="hover:text-[#1c1c1c] underline underline-offset-2"
            >
              Portal Peneliti
            </Link>
          </footer>
        </div>
      </main>
    );
  }

  // ------------------------- STAGE 2: PRELOAD IMAGES -------------------------
  if (stage === "preload") {
    const pct =
      preloadProgress.total > 0
        ? Math.round((preloadProgress.loaded / preloadProgress.total) * 100)
        : 100;

    return (
      <main className="min-h-dvh flex items-center justify-center bg-[#f4f4f4] px-6">
        <div className="bento-card w-full max-w-sm p-8 text-center space-y-5">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#fff5f2] text-[#f15a29]">
            <Loader2 className="h-6 w-6 animate-spin" />
          </div>
          <div className="space-y-1.5">
            <h2 className="text-lg font-bold text-[#1c1c1c]">
              Menyiapkan Stimulus Tes
            </h2>
            <p className="text-sm text-neutral-500">
              Memuat seluruh gambar ke memori peramban agar pengukuran waktu
              reaksi akurat tanpa latensi jaringan.
            </p>
          </div>
          <div className="space-y-2">
            <div className="h-3.5 w-full overflow-hidden rounded-full bg-track-striped p-0.5">
              <div
                className="h-full rounded-full bg-coral-striped transition-all duration-200"
                style={{ width: `${pct}%` }}
              />
            </div>
            <p className="font-mono text-xs text-neutral-500 tabular-nums">
              {preloadProgress.loaded} / {preloadProgress.total} ({pct}%)
            </p>
          </div>
        </div>
      </main>
    );
  }

  // ------------------------- STAGE 2.5: HARVARD-STYLE OVERVIEW TABLE -------------------------
  if (stage === "overview") {
    const overviewOrder: StimulusCategory[] = [
      "attr_a",
      "attr_b",
      "target_a",
      "target_b",
    ];

    return (
      <main className="min-h-dvh flex items-center justify-center bg-[#f4f4f4] px-4 py-8 sm:py-12">
        <div className="bento-card w-full max-w-4xl overflow-hidden">
          {/* Clean Header Bar */}
          <header className="flex items-center justify-between border-b border-neutral-100 px-6 py-5 sm:px-8">
            <div className="flex items-center gap-3">
              <span className="bg-hero-coral inline-flex h-9 w-9 items-center justify-center rounded-full text-white">
                <Activity className="h-4.5 w-4.5" />
              </span>
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[#1c1c1c]">
                Implicit Association Test
              </h1>
            </div>
            <span className="rounded-full bg-[#f7f7f7] px-3 py-1 text-xs font-semibold text-neutral-600">
              7 Bagian
            </span>
          </header>

          <div className="px-6 py-6 sm:px-8 sm:py-7 space-y-6">
            <p className="text-sm sm:text-base leading-relaxed text-neutral-700">
              Selanjutnya, Anda akan menggunakan tombol{" "}
              <kbd className="font-mono font-bold px-1.5 py-0.5 rounded-md bg-[#f7f7f7] border border-neutral-200 text-[#1c1c1c]">
                E
              </kbd>{" "}
              dan{" "}
              <kbd className="font-mono font-bold px-1.5 py-0.5 rounded-md bg-[#f7f7f7] border border-neutral-200 text-[#1c1c1c]">
                I
              </kbd>{" "}
              pada keyboard (atau tombol sentuh{" "}
              <span className="font-semibold text-[#1c1c1c]">Kiri</span> dan{" "}
              <span className="font-semibold text-[#1c1c1c]">Kanan</span> di ponsel) untuk
              mengelompokkan item ke dalam kategori secepat mungkin. Berikut
              adalah keempat kelompok beserta item yang termasuk di dalamnya:
            </p>

            {/* Category | Items Table */}
            <div className="overflow-x-auto rounded-2xl border border-neutral-200/80">
              <table className="min-w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-neutral-200/80 bg-[#f7f7f7] text-xs font-bold uppercase tracking-wide text-neutral-500">
                    <th className="w-40 sm:w-56 border-r border-neutral-200/80 px-5 py-3">
                      Kategori
                    </th>
                    <th className="px-5 py-3">Item</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-200/70">
                  {overviewOrder.map((cat) => {
                    const items = groupedStimuli[cat] ?? [];
                    const textItems = items.filter((s) => s.type === "text");
                    const imageItems = items.filter((s) => s.type === "image");
                    const isAttr = isAttributeCategory(cat);

                    return (
                      <tr key={cat} className="align-middle bg-white">
                        <td className="border-r border-neutral-200/70 px-5 py-4 font-bold">
                          <span
                            className={
                              isAttr ? "text-emerald-700" : "text-blue-700"
                            }
                          >
                            {getCategoryLabel(cat, test)}
                          </span>
                        </td>
                        <td className="px-5 py-4 text-neutral-800 space-y-2.5">
                          {textItems.length > 0 && (
                            <p className="leading-relaxed">
                              {textItems.map((s) => s.content).join(", ")}
                            </p>
                          )}
                          {imageItems.length > 0 && (
                            <div className="flex flex-wrap items-center gap-2">
                              {imageItems.map((s) => (
                                <img
                                  key={s.id}
                                  src={s.content}
                                  alt={getCategoryLabel(cat, test)}
                                  draggable={false}
                                  className="h-16 w-14 sm:h-20 sm:w-16 rounded-xl border border-neutral-200 bg-[#f7f7f7] object-cover"
                                />
                              ))}
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <p className="text-sm sm:text-base text-neutral-700">
              Terdapat <strong className="text-[#1c1c1c]">tujuh bagian</strong> dalam tes ini. Instruksi
              akan berubah pada setiap bagian. Perhatikan dengan saksama!
            </p>

            <div className="flex flex-col items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => setStage("block_intro")}
                className="inline-flex min-w-[180px] items-center justify-center gap-2 rounded-full bg-[#1c1c1c] px-8 py-3.5 text-sm font-semibold text-white shadow-sm transition hover:bg-neutral-800 active:scale-[0.99]"
              >
                Lanjutkan
                <ChevronRight className="h-4 w-4" />
              </button>
              <p className="hidden sm:block text-xs text-neutral-400">
                Atau tekan{" "}
                <kbd className="font-mono px-1.5 py-0.5 rounded bg-[#f7f7f7] border border-neutral-200 text-neutral-600">
                  Spasi
                </kbd>{" "}
                /{" "}
                <kbd className="font-mono px-1.5 py-0.5 rounded bg-[#f7f7f7] border border-neutral-200 text-neutral-600">
                  Enter
                </kbd>
              </p>
            </div>
          </div>
        </div>
      </main>
    );
  }

  // ------------------------- STAGE 3: BLOCK INTRO -------------------------
  if (stage === "block_intro" && currentBlockDef) {
    const isReversedNotice = currentBlockDef.blockNumber === 5;

    return (
      <main className="min-h-dvh flex flex-col justify-between bg-[#f4f4f4] px-4 py-6 sm:px-8 sm:py-8">
        {/* Top Left/Right Mapping */}
        <div className="mx-auto w-full max-w-4xl space-y-4">
          <div className="flex items-center justify-between text-xs font-semibold text-neutral-500">
            <span>Blok {currentBlockDef.blockNumber} dari 7</span>
            <span>{currentBlockDef.trialCount} percobaan</span>
          </div>
          <div className="h-2.5 w-full rounded-full bg-track-striped overflow-hidden p-0.5">
            <div
              className="h-full rounded-full bg-coral-striped transition-all duration-300"
              style={{
                width: `${((currentBlockDef.blockNumber - 1) / 7) * 100}%`,
              }}
            />
          </div>

          <div className="grid grid-cols-2 gap-3.5 sm:gap-5 pt-2">
            <div className="bento-card p-5 text-left">
              <div className="inline-flex items-center rounded-full bg-[#f7f7f7] px-2.5 py-1 text-[10px] font-mono font-semibold uppercase tracking-wider text-neutral-500 mb-2">
                Tombol E / Kiri
              </div>
              <div className="flex flex-col gap-1">
                {currentBlockDef.leftCategories.map((cat, idx) => (
                  <div key={cat} className="flex flex-col">
                    {idx > 0 && (
                      <span className="text-[11px] font-medium text-neutral-400 my-0.5">
                        atau
                      </span>
                    )}
                    <CategoryBadge category={cat} config={test} size="md" />
                  </div>
                ))}
              </div>
            </div>

            <div className="bento-card p-5 text-right">
              <div className="inline-flex items-center rounded-full bg-[#f7f7f7] px-2.5 py-1 text-[10px] font-mono font-semibold uppercase tracking-wider text-neutral-500 mb-2">
                Tombol I / Kanan
              </div>
              <div className="flex flex-col gap-1 items-end">
                {currentBlockDef.rightCategories.map((cat, idx) => (
                  <div key={cat} className="flex flex-col items-end">
                    {idx > 0 && (
                      <span className="text-[11px] font-medium text-neutral-400 my-0.5">
                        atau
                      </span>
                    )}
                    <CategoryBadge category={cat} config={test} size="md" />
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Center Instruction Card */}
        <div className="bento-card mx-auto my-6 w-full max-w-2xl p-6 sm:p-8 text-center space-y-5">
          {isReversedNotice && (
            <div className="inline-flex items-center gap-2 rounded-full bg-[#fff5f2] border border-[#f15a29]/30 px-4 py-1.5 text-xs font-bold uppercase tracking-wide text-[#f15a29]">
              <AlertTriangle className="h-4 w-4" />
              Perhatian: Posisi Kategori Ditukar
            </div>
          )}

          <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#1c1c1c]">
            {currentBlockDef.title}
          </h2>
          <p className="text-sm sm:text-base text-neutral-600 leading-relaxed">
            {currentBlockDef.description}
          </p>

          {preloadProgress.failedCount > 0 && currentBlockDef.blockNumber === 1 && (
            <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-2xl px-3.5 py-2.5">
              {preloadProgress.failedCount} gambar gagal dimuat dari server.
              Pastikan koneksi internet stabil.
            </p>
          )}

          <div className="rounded-2xl bg-[#f7f7f7] px-5 py-4 text-sm text-neutral-600 space-y-2 text-left">
            <p>
              &bull; Tekan{" "}
              <kbd className="font-mono font-bold px-1.5 py-0.5 rounded-md bg-white border border-neutral-200 text-[#1c1c1c]">
                E
              </kbd>{" "}
              (atau ketuk tombol <strong>KIRI</strong>) untuk kategori kiri.
            </p>
            <p>
              &bull; Tekan{" "}
              <kbd className="font-mono font-bold px-1.5 py-0.5 rounded-md bg-white border border-neutral-200 text-[#1c1c1c]">
                I
              </kbd>{" "}
              (atau ketuk tombol <strong>KANAN</strong>) untuk kategori kanan.
            </p>
            <p>
              &bull; Jika muncul tanda <strong className="text-red-600">X</strong> merah, segera tekan tombol yang benar untuk melanjutkan.
            </p>
          </div>
        </div>

        {/* Start Action */}
        <div className="mx-auto w-full max-w-md space-y-2 text-center pb-[env(safe-area-inset-bottom)]">
          <button
            type="button"
            onClick={() => startBlock(blockIndex)}
            className="w-full rounded-full bg-[#1c1c1c] px-6 py-4 text-base font-semibold text-white shadow-sm transition hover:bg-neutral-800 active:scale-[0.99] iat-tap-button"
          >
            Mulai Blok {currentBlockDef.blockNumber}
          </button>
          <p className="text-xs text-neutral-400 hidden sm:block">
            Atau tekan{" "}
            <kbd className="font-mono px-1.5 py-0.5 rounded bg-white border border-neutral-200 text-neutral-600">
              Spasi
            </kbd>{" "}
            /{" "}
            <kbd className="font-mono px-1.5 py-0.5 rounded bg-white border border-neutral-200 text-neutral-600">
              Enter
            </kbd>
          </p>
        </div>
      </main>
    );
  }

  // ------------------------- STAGE 4: ACTIVE IAT TRIAL -------------------------
  if (stage === "running" && currentBlockDef) {
    const stim = currentTrial?.stimulus ?? null;
    const isStimAttr = stim ? isAttributeCategory(stim.category) : false;

    return (
      <main className="iat-arena fixed inset-0 flex flex-col justify-between bg-white overflow-hidden">
        {/* Top Fixed Category Header */}
        <header className="w-full px-4 pt-4 sm:px-8 sm:pt-6">
          <div className="mx-auto max-w-5xl grid grid-cols-2 items-start gap-4">
            <div className="text-left">
              <div className="text-[10px] sm:text-xs font-mono font-medium uppercase tracking-wider text-slate-400">
                Tekan E
              </div>
              <div className="mt-0.5 flex flex-col items-start">
                {currentBlockDef.leftCategories.map((cat, idx) => (
                  <div key={cat} className="flex flex-col items-start">
                    {idx > 0 && (
                      <span className="text-[10px] sm:text-xs font-medium text-slate-400 leading-tight">
                        atau
                      </span>
                    )}
                    <CategoryBadge category={cat} config={test} size="lg" />
                  </div>
                ))}
              </div>
            </div>

            <div className="text-right">
              <div className="text-[10px] sm:text-xs font-mono font-medium uppercase tracking-wider text-slate-400">
                Tekan I
              </div>
              <div className="mt-0.5 flex flex-col items-end">
                {currentBlockDef.rightCategories.map((cat, idx) => (
                  <div key={cat} className="flex flex-col items-end">
                    {idx > 0 && (
                      <span className="text-[10px] sm:text-xs font-medium text-slate-400 leading-tight">
                        atau
                      </span>
                    )}
                    <CategoryBadge category={cat} config={test} size="lg" />
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Subtle progress bar */}
          <div className="mx-auto mt-3 max-w-5xl h-1 rounded-full bg-slate-100 overflow-hidden">
            <div
              className="h-full bg-slate-300 transition-[width] duration-150"
              style={{
                width: `${
                  ((trialIdxInBlock + (inIti ? 1 : 0)) /
                    currentBlockDef.trialCount) *
                  100
                }%`,
              }}
            />
          </div>
        </header>

        {/* Center Stimulus Stage */}
        <section className="flex-1 flex flex-col items-center justify-center px-6">
          <div className="min-h-[180px] sm:min-h-[240px] flex flex-col items-center justify-center">
            {!inIti && stim && (
              <>
                {stim.type === "image" ? (
                  <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50 shadow-sm">
                    <img
                      src={stim.content}
                      alt="Stimulus IAT"
                      draggable={false}
                      className="max-h-48 sm:max-h-64 max-w-[75vw] sm:max-w-xs object-contain"
                    />
                  </div>
                ) : (
                  <div
                    className={`text-center text-3xl sm:text-5xl font-bold tracking-tight ${
                      isStimAttr ? "text-emerald-700" : "text-blue-700"
                    }`}
                  >
                    {stim.content}
                  </div>
                )}
              </>
            )}
          </div>

          {/* Fixed-height Error X Slot so layout never shifts */}
          <div className="mt-4 h-14 sm:h-16 flex items-center justify-center">
            {showErrorX && (
              <div
                aria-live="assertive"
                className="flex items-center justify-center text-red-600"
              >
                <X className="h-12 w-12 sm:h-14 sm:w-14 stroke-[3.5]" />
              </div>
            )}
          </div>
        </section>

        {/* Large Fixed Bottom Touch Controls (Mobile & Optional Mouse) */}
        <footer className="w-full px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2">
          <div className="mx-auto max-w-5xl grid grid-cols-2 gap-3 sm:gap-6">
            <button
              type="button"
              onPointerDown={(e) => {
                if (e.button !== 0 && e.pointerType === "mouse") return;
                e.preventDefault();
                handleResponse("left");
              }}
              className={`iat-tap-button flex h-24 sm:h-16 flex-col sm:flex-row items-center justify-center gap-1 sm:gap-2.5 rounded-full border text-base font-bold transition-colors ${
                pressedSide === "left"
                  ? "border-[#1c1c1c] bg-[#1c1c1c] text-white"
                  : "border-neutral-200 bg-[#f7f7f7] text-[#1c1c1c] hover:bg-neutral-200/70 active:bg-[#1c1c1c] active:text-white active:border-[#1c1c1c]"
              }`}
              aria-label="Pilih Kiri (E)"
            >
              <span className="font-mono text-xs px-2 py-0.5 rounded-full border border-current/25">
                E
              </span>
              <span>KIRI</span>
            </button>

            <button
              type="button"
              onPointerDown={(e) => {
                if (e.button !== 0 && e.pointerType === "mouse") return;
                e.preventDefault();
                handleResponse("right");
              }}
              className={`iat-tap-button flex h-24 sm:h-16 flex-col sm:flex-row items-center justify-center gap-1 sm:gap-2.5 rounded-full border text-base font-bold transition-colors ${
                pressedSide === "right"
                  ? "border-[#1c1c1c] bg-[#1c1c1c] text-white"
                  : "border-neutral-200 bg-[#f7f7f7] text-[#1c1c1c] hover:bg-neutral-200/70 active:bg-[#1c1c1c] active:text-white active:border-[#1c1c1c]"
              }`}
              aria-label="Pilih Kanan (I)"
            >
              <span className="font-mono text-xs px-2 py-0.5 rounded-full border border-current/25">
                I
              </span>
              <span>KANAN</span>
            </button>
          </div>
          <p className="mt-2 text-center text-[10px] font-mono text-slate-400">
            Blok {currentBlockDef.blockNumber}/7 &middot; Percobaan{" "}
            {Math.min(trialIdxInBlock + 1, currentBlockDef.trialCount)}/
            {currentBlockDef.trialCount}
          </p>
        </footer>
      </main>
    );
  }

  // ------------------------- STAGE 5: SAVING RESULT -------------------------
  if (stage === "saving") {
    return (
      <main className="min-h-dvh flex items-center justify-center bg-[#f4f4f4] px-6">
        <div className="bento-card w-full max-w-md p-8 text-center space-y-4">
          {saveError ? (
            <>
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-rose-50 text-rose-600">
                <AlertTriangle className="h-6 w-6" />
              </div>
              <h2 className="text-lg font-bold text-[#1c1c1c]">
                Gagal Menyimpan Hasil
              </h2>
              <p className="text-sm text-neutral-600">
                Data tes Anda masih aman di peramban ini. Pastikan koneksi
                internet aktif, lalu klik tombol di bawah untuk menyimpan ulang.
              </p>
              <p className="rounded-2xl bg-rose-50 border border-rose-100 px-3.5 py-2.5 font-mono text-xs text-rose-700 break-words">
                {saveError}
              </p>
              <div className="flex flex-col gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    if (dScoreResult) {
                      void persistResult(
                        completedTrialsRef.current,
                        blockOrderRef.current,
                        dScoreResult,
                        demographicsRef.current
                      );
                    }
                  }}
                  className="inline-flex items-center justify-center gap-2 rounded-full bg-[#1c1c1c] px-5 py-3 text-sm font-semibold text-white hover:bg-neutral-800"
                >
                  <RefreshCw className="h-4 w-4" />
                  Coba Simpan Ulang
                </button>
                <button
                  type="button"
                  onClick={() => setStage("feedback")}
                  className="text-xs font-medium text-neutral-500 hover:text-[#1c1c1c] py-1"
                >
                  Lihat hasil tanpa menyimpan
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#fff5f2] text-[#f15a29]">
                <Loader2 className="h-6 w-6 animate-spin" />
              </div>
              <h2 className="text-lg font-bold text-[#1c1c1c]">
                Menghitung &amp; Menyimpan Hasil
              </h2>
              <p className="text-sm text-neutral-500">
                Mohon tunggu sebentar, sesi Anda sedang direkam secara anonim.
              </p>
            </>
          )}
        </div>
      </main>
    );
  }

  // ------------------------- STAGE 6: FEEDBACK SCREEN -------------------------
  return (
    <main className="min-h-dvh bg-[#f4f4f4] px-4 py-8 sm:py-12">
      <div className="mx-auto max-w-3xl space-y-5">
        {/* Header confirmation */}
        <div className="text-center space-y-2 pb-1">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-50 text-emerald-600 border border-emerald-200/70">
            <CheckCircle2 className="h-6 w-6" />
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#1c1c1c]">
            Terima Kasih Atas Partisipasi Anda!
          </h1>
          <p className="text-sm text-neutral-500">
            {savedResultId
              ? "Respons anonim Anda telah berhasil direkam untuk penelitian ini."
              : "Seluruh 7 blok tes telah selesai."}
          </p>
        </div>

        {/* Save error retry banner (score & interpretation remain visible!) */}
        {saveError && !savedResultId && (
          <div className="rounded-3xl border border-rose-200 bg-rose-50 p-5 text-sm text-rose-900 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex gap-3">
              <AlertTriangle className="h-5 w-5 text-rose-600 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="font-bold">
                  Hasil belum tersimpan ke server
                </p>
                <p className="text-xs text-rose-800">
                  Skor dan interpretasi Anda tetap ditampilkan di bawah ini.
                  Silakan coba simpan ulang jika koneksi sudah stabil.
                </p>
                <p className="font-mono text-[11px] text-rose-700 break-words">
                  {saveError}
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={isRetryingSave}
              onClick={() => {
                if (dScoreResult) {
                  void persistResult(
                    completedTrialsRef.current,
                    blockOrderRef.current,
                    dScoreResult,
                    demographicsRef.current,
                    { isRetry: true }
                  );
                }
              }}
              className="inline-flex shrink-0 items-center justify-center gap-2 rounded-full bg-[#1c1c1c] px-4 py-2.5 text-xs font-semibold text-white hover:bg-neutral-800 transition disabled:opacity-60"
            >
              {isRetryingSave ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" />
              )}
              {isRetryingSave ? "Menyimpan..." : "Coba Simpan Ulang"}
            </button>
          </div>
        )}

        {/* Validity Warning */}
        {dScoreResult && !dScoreResult.isValid && (
          <div className="rounded-3xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900 flex gap-3">
            <AlertTriangle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold">Catatan Validitas Respons</p>
              <p className="mt-0.5 text-amber-800">
                Lebih dari 10% respons kritis Anda sangat cepat (&lt;300 ms,{" "}
                <strong>{dScoreResult.fastTrialPct.toFixed(1)}%</strong>).
                Sesuai kriteria Greenwald et al. (2003), sesi ini ditandai
                sebagai <strong>eksklusi</strong> untuk analisis utama.
              </p>
            </div>
          </div>
        )}

        {/* Top Bento: Hero Coral D-score + Mini Metrics */}
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
          <div className="sm:col-span-5 bg-hero-coral rounded-3xl p-6 text-white shadow-[0_10px_28px_rgba(241,90,41,0.22)] flex flex-col justify-between gap-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-white/90">
                Skor D Anda
              </span>
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-white/20">
                <Activity className="h-4 w-4" />
              </span>
            </div>
            <div>
              <div className="font-mono text-5xl font-bold tracking-tight tabular-nums">
                {dScoreResult?.dScore !== null && dScoreResult?.dScore !== undefined
                  ? `${dScoreResult.dScore > 0 ? "+" : ""}${dScoreResult.dScore.toFixed(2)}`
                  : "N/A"}
              </div>
              <p className="mt-2 inline-flex rounded-full bg-white/20 px-3 py-1 text-xs font-semibold">
                {dScoreResult?.shortLabel}
              </p>
            </div>
          </div>

          <div className="sm:col-span-7 grid grid-cols-2 gap-3.5">
            <div className="bento-card p-5 flex flex-col justify-between">
              <span className="text-xs font-medium text-neutral-500">
                Total Percobaan
              </span>
              <span className="font-mono text-3xl font-bold text-[#1c1c1c] tabular-nums mt-2">
                {completedTrialsRef.current.length}
              </span>
            </div>
            <div className="bento-card p-5 flex flex-col justify-between">
              <span className="text-xs font-medium text-neutral-500">
                Status Validitas
              </span>
              <span
                className={`inline-flex self-start items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold mt-2 ${
                  dScoreResult?.isValid
                    ? "bg-emerald-50 text-emerald-700"
                    : "bg-amber-50 text-amber-700"
                }`}
              >
                <span
                  className={`h-2 w-2 rounded-full ${
                    dScoreResult?.isValid ? "bg-emerald-500" : "bg-amber-500"
                  }`}
                />
                {dScoreResult?.isValid ? "Valid" : "Eksklusi"}
              </span>
            </div>
            <div className="bento-card p-5 flex flex-col justify-between">
              <span className="text-xs font-medium text-neutral-500">
                Respons &lt;300 ms
              </span>
              <span className="font-mono text-2xl font-bold text-[#1c1c1c] tabular-nums mt-2">
                {dScoreResult?.fastTrialPct.toFixed(1) ?? "0.0"}%
              </span>
            </div>
            <div className="bento-card p-5 flex flex-col justify-between">
              <span className="text-xs font-medium text-neutral-500">
                Tingkat Galat
              </span>
              <span className="font-mono text-2xl font-bold text-[#1c1c1c] tabular-nums mt-2">
                {dScoreResult?.errorRatePct.toFixed(1) ?? "0.0"}%
              </span>
            </div>
          </div>
        </div>

        {/* Visual Gauge Card */}
        <div className="bento-card p-6 sm:p-8 space-y-5">
          <div className="space-y-1">
            <h2 className="text-base font-bold text-[#1c1c1c]">
              Interpretasi Skor D
            </h2>
            <p className="text-sm text-neutral-600 leading-relaxed">
              {dScoreResult?.interpretation}
            </p>
          </div>
          <div className="rounded-2xl bg-[#f7f7f7] p-4 sm:p-6">
            <DScoreGauge
              dScore={dScoreResult?.dScore ?? null}
              targetALabel={test.target_a_label}
              targetBLabel={test.target_b_label}
              attrALabel={test.attr_a_label}
            />
          </div>
        </div>

        {/* Debriefing Card */}
        <div className="bento-card p-6 space-y-3">
          <h3 className="text-sm font-bold text-[#1c1c1c]">
            Catatan Interpretasi Ilmiah (Debriefing)
          </h3>
          <p className="text-xs leading-relaxed text-neutral-600">
            Skor IAT mengukur kekuatan asosiasi otomatis yang dapat dipengaruhi
            oleh paparan budaya, media, maupun kondisi saat tes. Hasil satu sesi
            bukan merupakan ukuran pasti sikap sadar Anda, bukan diagnosis
            psikologis, dan tidak mencerminkan nilai moral seseorang.
          </p>
          {savedResultId && (
            <p className="font-mono text-[11px] text-neutral-400">
              ID Sesi Anonim: {savedResultId.slice(0, 8)} &middot; Urutan blok:{" "}
              {blockOrder === "congruent_first"
                ? "Congruent First"
                : "Incongruent First"}
            </p>
          )}
          <div className="pt-2">
            <button
              type="button"
              onClick={handleRestart}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-full bg-[#1c1c1c] px-6 py-3 text-sm font-semibold text-white hover:bg-neutral-800 transition"
            >
              <RefreshCw className="h-4 w-4" />
              Ulangi Tes
            </button>
          </div>
        </div>
      </div>
    </main>
  );
}
