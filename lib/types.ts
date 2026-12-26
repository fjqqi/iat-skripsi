export type StimulusCategory = "target_a" | "target_b" | "attr_a" | "attr_b";
export type StimulusType = "text" | "image";
export type TestMode = "standard" | "demo";
export type BlockOrder = "congruent_first" | "incongruent_first";
export type Side = "left" | "right";

export interface TestConfig {
  id: string;
  title: string;
  target_a_label: string;
  target_b_label: string;
  attr_a_label: string;
  attr_b_label: string;
  consent_text: string;
  instructions_text: string;
  test_mode: TestMode;
  is_active: boolean;
  created_at: string;
  updated_at?: string;
}

export interface Stimulus {
  id: string;
  test_id: string;
  category: StimulusCategory;
  type: StimulusType;
  content: string;
  created_at?: string;
}

export interface Demographics {
  birth_month?: number | null; // 1..12
  birth_year?: number | null; // YYYY
  gender?: string;
  region?: string;
}

export interface TrialRecord {
  block: number; // 1..7
  trial_index: number; // 1-based within block
  global_index: number; // 1-based across entire session
  category: StimulusCategory;
  stimulus_id: string;
  stimulus: string; // text content or image URL
  stimulus_type: StimulusType;
  expected_side: Side;
  rt_ms: number; // latency in ms from stimulus presentation to correct response (error penalty included)
  error: boolean; // true if participant pressed wrong key at least once on this trial
}

export interface ResultRow {
  id: string;
  test_id: string;
  demographics: Demographics;
  block_order: BlockOrder;
  d_score: number | null;
  is_valid: boolean;
  trials: TrialRecord[];
  created_at: string;
}

export interface BlockDefinition {
  blockNumber: number; // 1..7
  title: string;
  description: string;
  isCombined: boolean;
  isPractice: boolean;
  trialCount: number;
  leftCategories: StimulusCategory[];
  rightCategories: StimulusCategory[];
}
