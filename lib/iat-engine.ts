import type {
  BlockDefinition,
  BlockOrder,
  Side,
  Stimulus,
  StimulusCategory,
  TestConfig,
  TestMode,
} from "./types";

export const STANDARD_TRIAL_COUNTS = [20, 20, 20, 40, 40, 20, 40] as const;
export const DEMO_TRIAL_COUNTS = [4, 4, 6, 8, 6, 6, 8] as const;

export const CATEGORY_KEYS: StimulusCategory[] = [
  "target_a",
  "target_b",
  "attr_a",
  "attr_b",
];

export const DEFAULT_TEST_CONFIG: TestConfig = {
  id: "default-demo",
  title: "Implicit Association Test (IAT) — Sikap Implisit Politik",
  target_a_label: "Jokowi",
  target_b_label: "Prabowo",
  attr_a_label: "Positif",
  attr_b_label: "Negatif",
  consent_text:
    "Anda diundang untuk berpartisipasi dalam penelitian skripsi psikologi mengenai sikap implisit menggunakan metode Implicit Association Test (IAT).\n\n1. Partisipasi bersifat sukarela dan anonim.\n2. Tes membutuhkan waktu sekitar 5–7 menit.\n3. Tidak ada identitas pribadi yang disimpan.\n\nDengan mencentang persetujuan di bawah, Anda bersedia mengikuti tes ini.",
  instructions_text:
    "Letakkan jari telunjuk kiri di tombol E (Kiri) dan jari telunjuk kanan di tombol I (Kanan). Di ponsel, gunakan tombol sentuh besar di bagian bawah layar. Jawab secepat dan seakurat mungkin. Jika salah, tanda X merah akan muncul hingga Anda menekan tombol yang benar.",
  test_mode: "standard",
  is_active: true,
  created_at: new Date(0).toISOString(),
};

export function getCategoryLabel(
  category: StimulusCategory,
  config: Pick<
    TestConfig,
    "target_a_label" | "target_b_label" | "attr_a_label" | "attr_b_label"
  >
): string {
  switch (category) {
    case "target_a":
      return config.target_a_label;
    case "target_b":
      return config.target_b_label;
    case "attr_a":
      return config.attr_a_label;
    case "attr_b":
      return config.attr_b_label;
  }
}

export function isAttributeCategory(category: StimulusCategory): boolean {
  return category === "attr_a" || category === "attr_b";
}

export function pickRandomBlockOrder(): BlockOrder {
  if (typeof crypto !== "undefined" && crypto.getRandomValues) {
    const arr = new Uint8Array(1);
    crypto.getRandomValues(arr);
    return arr[0] % 2 === 0 ? "congruent_first" : "incongruent_first";
  }
  return Math.random() < 0.5 ? "congruent_first" : "incongruent_first";
}

export function getBlockDefinitions(
  blockOrder: BlockOrder,
  mode: TestMode
): BlockDefinition[] {
  const counts =
    mode === "demo" ? DEMO_TRIAL_COUNTS : STANDARD_TRIAL_COUNTS;

  const isCongruentFirst = blockOrder === "congruent_first";

  // Target assignment in Block 1 / 3 / 4
  const initialLeftTarget: StimulusCategory = isCongruentFirst
    ? "target_a"
    : "target_b";
  const initialRightTarget: StimulusCategory = isCongruentFirst
    ? "target_b"
    : "target_a";

  // Reversed target assignment in Block 5 / 6 / 7
  const reversedLeftTarget: StimulusCategory = initialRightTarget;
  const reversedRightTarget: StimulusCategory = initialLeftTarget;

  return [
    {
      blockNumber: 1,
      title: "Blok 1 dari 7 — Latihan Target",
      description:
        "Kategorikan setiap item target secepat dan seakurat mungkin.",
      isCombined: false,
      isPractice: true,
      trialCount: counts[0],
      leftCategories: [initialLeftTarget],
      rightCategories: [initialRightTarget],
    },
    {
      blockNumber: 2,
      title: "Blok 2 dari 7 — Latihan Atribut",
      description:
        "Sekarang kategorikan setiap kata atribut ke sisi kiri atau kanan.",
      isCombined: false,
      isPractice: true,
      trialCount: counts[1],
      leftCategories: ["attr_a"],
      rightCategories: ["attr_b"],
    },
    {
      blockNumber: 3,
      title: "Blok 3 dari 7 — Latihan Gabungan",
      description:
        "Kedua jenis kategori digabung! Perhatikan label di kiri dan kanan atas.",
      isCombined: true,
      isPractice: true,
      trialCount: counts[2],
      leftCategories: [initialLeftTarget, "attr_a"],
      rightCategories: [initialRightTarget, "attr_b"],
    },
    {
      blockNumber: 4,
      title: "Blok 4 dari 7 — Tes Gabungan",
      description:
        "Ulangi tugas yang sama dengan fokus penuh. Jawab secepat dan seakurat mungkin.",
      isCombined: true,
      isPractice: false,
      trialCount: counts[3],
      leftCategories: [initialLeftTarget, "attr_a"],
      rightCategories: [initialRightTarget, "attr_b"],
    },
    {
      blockNumber: 5,
      title: "Blok 5 dari 7 — Latihan Target Terbalik",
      description:
        "PERHATIAN! Posisi kategori target sekarang DITUKAR. Perhatikan label baru di kiri dan kanan atas.",
      isCombined: false,
      isPractice: true,
      trialCount: counts[4],
      leftCategories: [reversedLeftTarget],
      rightCategories: [reversedRightTarget],
    },
    {
      blockNumber: 6,
      title: "Blok 6 dari 7 — Latihan Gabungan Terbalik",
      description:
        "Sekarang gabungkan kategori target yang sudah ditukar dengan kategori atribut.",
      isCombined: true,
      isPractice: true,
      trialCount: counts[5],
      leftCategories: [reversedLeftTarget, "attr_a"],
      rightCategories: [reversedRightTarget, "attr_b"],
    },
    {
      blockNumber: 7,
      title: "Blok 7 dari 7 — Tes Gabungan Terbalik",
      description:
        "Blok terakhir! Pertahankan kecepatan dan ketelitian Anda hingga selesai.",
      isCombined: true,
      isPractice: false,
      trialCount: counts[6],
      leftCategories: [reversedLeftTarget, "attr_a"],
      rightCategories: [reversedRightTarget, "attr_b"],
    },
  ];
}

export interface PlannedTrial {
  blockNumber: number;
  trialIndex: number; // 1-based within block
  globalIndex: number; // 1-based overall
  stimulus: Stimulus;
  expectedSide: Side;
}

function shuffle<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function pickFromBag(
  pool: Stimulus[],
  bag: Stimulus[],
  lastStimulusId: string | null
): { item: Stimulus; nextBag: Stimulus[] } {
  let working = bag.length > 0 ? [...bag] : shuffle(pool);
  let pickIdx = 0;

  if (lastStimulusId && working.length > 1 && working[0].id === lastStimulusId) {
    pickIdx = 1;
  }

  const [item] = working.splice(pickIdx, 1);

  if (working.length === 0) {
    working = shuffle(pool);
  }

  return { item, nextBag: working };
}

/**
 * Generates a balanced, randomized trial schedule for a single IAT block.
 * In combined blocks (3, 4, 6, 7), stimuli strictly alternate between
 * Target (odd trials) and Attribute (even trials) per Greenwald et al. (2003).
 */
export function generateBlockTrials(
  block: BlockDefinition,
  stimuliByCategory: Record<StimulusCategory, Stimulus[]>,
  startGlobalIndex: number
): PlannedTrial[] {
  const sideMap = new Map<StimulusCategory, Side>();
  block.leftCategories.forEach((cat) => sideMap.set(cat, "left"));
  block.rightCategories.forEach((cat) => sideMap.set(cat, "right"));

  const bags = new Map<StimulusCategory, Stimulus[]>();
  const lastIdByGroup: Record<string, string | null> = {
    target: null,
    attr: null,
    single: null,
  };

  const getItem = (cat: StimulusCategory, groupKey: string): Stimulus => {
    const pool = stimuliByCategory[cat];
    if (!pool || pool.length === 0) {
      throw new Error(`Tidak ada stimulus untuk kategori "${cat}".`);
    }
    const currentBag = bags.get(cat) ?? shuffle(pool);
    const { item, nextBag } = pickFromBag(
      pool,
      currentBag,
      lastIdByGroup[groupKey]
    );
    bags.set(cat, nextBag);
    lastIdByGroup[groupKey] = item.id;
    return item;
  };

  const trials: PlannedTrial[] = [];

  if (block.isCombined) {
    const targetCats: StimulusCategory[] = ["target_a", "target_b"];
    const attrCats: StimulusCategory[] = ["attr_a", "attr_b"];

    const targetCount = Math.ceil(block.trialCount / 2);
    const attrCount = Math.floor(block.trialCount / 2);

    const targetSeq: StimulusCategory[] = shuffle([
      ...Array(Math.ceil(targetCount / 2)).fill(targetCats[0]),
      ...Array(Math.floor(targetCount / 2)).fill(targetCats[1]),
    ]).slice(0, targetCount);

    const attrSeq: StimulusCategory[] = shuffle([
      ...Array(Math.ceil(attrCount / 2)).fill(attrCats[0]),
      ...Array(Math.floor(attrCount / 2)).fill(attrCats[1]),
    ]).slice(0, attrCount);

    let tIdx = 0;
    let aIdx = 0;

    for (let i = 0; i < block.trialCount; i++) {
      const isTargetTurn = i % 2 === 0;
      const cat = isTargetTurn
        ? targetSeq[tIdx++ % targetSeq.length]
        : attrSeq[aIdx++ % attrSeq.length];
      const stimulus = getItem(cat, isTargetTurn ? "target" : "attr");
      trials.push({
        blockNumber: block.blockNumber,
        trialIndex: i + 1,
        globalIndex: startGlobalIndex + i,
        stimulus,
        expectedSide: sideMap.get(cat) ?? "left",
      });
    }
  } else {
    const cats = [...block.leftCategories, ...block.rightCategories];
    const perCat = Math.ceil(block.trialCount / cats.length);
    const seq: StimulusCategory[] = shuffle(
      cats.flatMap((c) => Array(perCat).fill(c))
    ).slice(0, block.trialCount);

    for (let i = 0; i < block.trialCount; i++) {
      const cat = seq[i];
      const stimulus = getItem(cat, "single");
      trials.push({
        blockNumber: block.blockNumber,
        trialIndex: i + 1,
        globalIndex: startGlobalIndex + i,
        stimulus,
        expectedSide: sideMap.get(cat) ?? "left",
      });
    }
  }

  return trials;
}

export function groupStimuliByCategory(
  stimuli: Stimulus[]
): Record<StimulusCategory, Stimulus[]> {
  return {
    target_a: stimuli.filter((s) => s.category === "target_a"),
    target_b: stimuli.filter((s) => s.category === "target_b"),
    attr_a: stimuli.filter((s) => s.category === "attr_a"),
    attr_b: stimuli.filter((s) => s.category === "attr_b"),
  };
}

export function hasCompleteStimuli(stimuli: Stimulus[]): {
  ok: boolean;
  missing: StimulusCategory[];
} {
  const grouped = groupStimuliByCategory(stimuli);
  const missing = CATEGORY_KEYS.filter((cat) => grouped[cat].length === 0);
  return { ok: missing.length === 0, missing };
}
