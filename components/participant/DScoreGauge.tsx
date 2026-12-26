"use client";

interface DScoreGaugeProps {
  dScore: number | null;
  targetALabel: string;
  targetBLabel: string;
  attrALabel: string;
}

export function DScoreGauge({
  dScore,
  targetALabel,
  targetBLabel,
  attrALabel,
}: DScoreGaugeProps) {
  const clamped = dScore === null ? 0 : Math.max(-2, Math.min(2, dScore));
  const markerPct = ((clamped + 2) / 4) * 100;

  return (
    <div className="w-full space-y-3">
      {/* Pole labels */}
      <div className="flex items-end justify-between gap-4 text-xs sm:text-sm">
        <div className="text-left">
          <div className="font-bold text-[#1c1c1c]">{targetBLabel}</div>
          <div className="text-neutral-500 text-xs">lebih dekat ke {attrALabel}</div>
        </div>
        <div className="text-center text-neutral-400 font-medium text-xs">
          Netral
        </div>
        <div className="text-right">
          <div className="font-bold text-[#1c1c1c]">{targetALabel}</div>
          <div className="text-neutral-500 text-xs">lebih dekat ke {attrALabel}</div>
        </div>
      </div>

      {/* Linear gauge from -2.0 to +2.0 */}
      <div className="relative pt-6 pb-2">
        {dScore !== null && (
          <div
            className="absolute top-0 -translate-x-1/2 flex flex-col items-center transition-all duration-700 ease-out"
            style={{ left: `${markerPct}%` }}
            aria-label={`Posisi skor D: ${dScore.toFixed(2)}`}
          >
            <span className="font-mono text-xs font-bold px-2.5 py-0.5 rounded-full bg-[#1c1c1c] text-white shadow-sm whitespace-nowrap tabular-nums">
              {dScore > 0 ? `+${dScore.toFixed(2)}` : dScore.toFixed(2)}
            </span>
            <span className="w-0 h-0 border-l-[5px] border-l-transparent border-r-[5px] border-r-transparent border-t-[6px] border-t-[#1c1c1c]" />
          </div>
        )}

        {/* Segmented track */}
        <div className="relative h-4 w-full overflow-hidden rounded-full flex bg-[#ededed]">
          {/* -2.0 to -0.65 (Strong B) */}
          <div className="h-full bg-[#1c1c1c]" style={{ width: "33.75%" }} />
          {/* -0.65 to -0.35 (Moderate B) */}
          <div className="h-full bg-[#4a4a4a]" style={{ width: "7.5%" }} />
          {/* -0.35 to -0.15 (Slight B) */}
          <div className="h-full bg-[#a3a3a3]" style={{ width: "5%" }} />
          {/* -0.15 to +0.15 (Neutral) */}
          <div className="h-full bg-[#e5e5e5]" style={{ width: "7.5%" }} />
          {/* +0.15 to +0.35 (Slight A) */}
          <div className="h-full bg-[#ffb8a1]" style={{ width: "5%" }} />
          {/* +0.35 to +0.65 (Moderate A) */}
          <div className="h-full bg-[#ff7a4f]" style={{ width: "7.5%" }} />
          {/* +0.65 to +2.0 (Strong A) */}
          <div className="h-full bg-[#f15a29]" style={{ width: "33.75%" }} />

          {/* Center zero line */}
          <div className="absolute inset-y-0 left-1/2 w-0.5 -translate-x-1/2 bg-white/90" />
        </div>

        {/* Scale ticks */}
        <div className="relative mt-2 h-4 font-mono text-[10px] sm:text-[11px] text-neutral-400">
          <span className="absolute left-0">-2.0</span>
          <span
            className="absolute -translate-x-1/2 hidden sm:inline"
            style={{ left: "33.75%" }}
          >
            -0.65
          </span>
          <span className="absolute -translate-x-1/2" style={{ left: "50%" }}>
            0.00
          </span>
          <span
            className="absolute -translate-x-1/2 hidden sm:inline"
            style={{ left: "66.25%" }}
          >
            +0.65
          </span>
          <span className="absolute right-0">+2.0</span>
        </div>
      </div>

      {/* Legend */}
      <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 text-[11px] text-neutral-500 pt-1">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-[#e5e5e5]" />
          |D| &lt; 0.15 Netral
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-[#ffb8a1]" />
          0.15–0.34 Lemah
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-[#ff7a4f]" />
          0.35–0.64 Sedang
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-[#f15a29]" />
          &ge; 0.65 Kuat
        </span>
      </div>
    </div>
  );
}
