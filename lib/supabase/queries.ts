import { createServerSupabaseClient } from "./server";
import { isSupabaseConfigured } from "./env";
import type { ResultRow, Stimulus, TestConfig } from "../types";

export interface ActiveTestPayload {
  configured: boolean;
  error: string | null;
  test: TestConfig | null;
  stimuli: Stimulus[];
}

export async function fetchActiveTest(): Promise<ActiveTestPayload> {
  if (!isSupabaseConfigured()) {
    return {
      configured: false,
      error: "Variabel lingkungan Supabase belum dikonfigurasi.",
      test: null,
      stimuli: [],
    };
  }

  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return {
      configured: false,
      error: "Gagal menginisialisasi klien Supabase.",
      test: null,
      stimuli: [],
    };
  }

  const { data: testRow, error: testError } = await supabase
    .from("tests")
    .select("*")
    .eq("is_active", true)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (testError) {
    return {
      configured: true,
      error: testError.message,
      test: null,
      stimuli: [],
    };
  }

  if (!testRow) {
    return {
      configured: true,
      error: null,
      test: null,
      stimuli: [],
    };
  }

  const { data: stimuliRows, error: stimuliError } = await supabase
    .from("stimuli")
    .select("*")
    .eq("test_id", testRow.id);

  if (stimuliError) {
    return {
      configured: true,
      error: stimuliError.message,
      test: testRow as TestConfig,
      stimuli: [],
    };
  }

  const sortedStimuli = ((stimuliRows ?? []) as Stimulus[]).sort((a, b) => {
    if (a.created_at && b.created_at) {
      return a.created_at.localeCompare(b.created_at);
    }
    return a.id.localeCompare(b.id);
  });

  return {
    configured: true,
    error: null,
    test: {
      ...(testRow as TestConfig),
      instructions_text: (testRow as TestConfig).instructions_text ?? "",
      test_mode:
        (testRow as TestConfig).test_mode === "demo" ? "demo" : "standard",
    },
    stimuli: sortedStimuli,
  };
}

export async function fetchPrimaryTestForAdmin(): Promise<ActiveTestPayload> {
  if (!isSupabaseConfigured()) {
    return {
      configured: false,
      error: "Variabel lingkungan Supabase belum dikonfigurasi.",
      test: null,
      stimuli: [],
    };
  }

  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return {
      configured: false,
      error: "Gagal menginisialisasi klien Supabase.",
      test: null,
      stimuli: [],
    };
  }

  // Prefer active test; fall back to most recent test so admin can reactivate it
  const { data: testRow, error: testError } = await supabase
    .from("tests")
    .select("*")
    .order("is_active", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (testError) {
    return {
      configured: true,
      error: testError.message,
      test: null,
      stimuli: [],
    };
  }

  if (!testRow) {
    return {
      configured: true,
      error: null,
      test: null,
      stimuli: [],
    };
  }

  const { data: stimuliRows, error: stimuliError } = await supabase
    .from("stimuli")
    .select("*")
    .eq("test_id", testRow.id);

  const sortedStimuli = ((stimuliRows ?? []) as Stimulus[]).sort((a, b) => {
    if (a.created_at && b.created_at) {
      return a.created_at.localeCompare(b.created_at);
    }
    return a.id.localeCompare(b.id);
  });

  return {
    configured: true,
    error: stimuliError ? stimuliError.message : null,
    test: {
      ...(testRow as TestConfig),
      instructions_text: (testRow as TestConfig).instructions_text ?? "",
      test_mode:
        (testRow as TestConfig).test_mode === "demo" ? "demo" : "standard",
    },
    stimuli: sortedStimuli,
  };
}

export async function fetchResultsForAdmin(testId?: string): Promise<{
  results: ResultRow[];
  error: string | null;
}> {
  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return { results: [], error: "Supabase belum dikonfigurasi." };
  }

  let query = supabase
    .from("results")
    .select("*")
    .order("created_at", { ascending: false });

  if (testId) {
    query = query.eq("test_id", testId);
  }

  const { data, error } = await query;
  if (error) {
    return { results: [], error: error.message };
  }

  return { results: (data ?? []) as ResultRow[], error: null };
}
