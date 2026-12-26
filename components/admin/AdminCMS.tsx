"use client";

import { useState } from "react";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  FlaskConical,
  Image as ImageIcon,
  Layers,
  Loader2,
  Pencil,
  Plus,
  Save,
  Trash2,
  Type,
  Upload,
  X,
  Zap,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { STIMULI_BUCKET } from "@/lib/supabase/env";
import { DEFAULT_TEST_CONFIG } from "@/lib/iat-engine";
import type {
  Stimulus,
  StimulusCategory,
  TestConfig,
  TestMode,
} from "@/lib/types";

interface AdminCMSProps {
  initialTest: TestConfig | null;
  initialStimuli: Stimulus[];
  dbError?: string | null;
}

const CATEGORY_META: {
  key: StimulusCategory;
  title: string;
  tagColor: string;
}[] = [
  { key: "target_a", title: "Target A", tagColor: "bg-sky-50 text-sky-700" },
  { key: "target_b", title: "Target B", tagColor: "bg-sky-50 text-sky-700" },
  { key: "attr_a", title: "Atribut A", tagColor: "bg-emerald-50 text-emerald-700" },
  { key: "attr_b", title: "Atribut B", tagColor: "bg-emerald-50 text-emerald-700" },
];

function extractStoragePath(publicUrl: string): string | null {
  const marker = `/storage/v1/object/public/${STIMULI_BUCKET}/`;
  const idx = publicUrl.indexOf(marker);
  if (idx === -1) return null;
  return decodeURIComponent(publicUrl.slice(idx + marker.length));
}

export function AdminCMS({
  initialTest,
  initialStimuli,
  dbError,
}: AdminCMSProps) {
  const [test, setTest] = useState<TestConfig | null>(initialTest);
  const [stimuli, setStimuli] = useState<Stimulus[]>(initialStimuli);

  const [title, setTitle] = useState(
    initialTest?.title ?? DEFAULT_TEST_CONFIG.title
  );
  const [isActive, setIsActive] = useState(
    initialTest?.is_active ?? DEFAULT_TEST_CONFIG.is_active
  );
  const [testMode, setTestMode] = useState<TestMode>(
    initialTest?.test_mode ?? "standard"
  );
  const [targetALabel, setTargetALabel] = useState(
    initialTest?.target_a_label ?? DEFAULT_TEST_CONFIG.target_a_label
  );
  const [targetBLabel, setTargetBLabel] = useState(
    initialTest?.target_b_label ?? DEFAULT_TEST_CONFIG.target_b_label
  );
  const [attrALabel, setAttrALabel] = useState(
    initialTest?.attr_a_label ?? DEFAULT_TEST_CONFIG.attr_a_label
  );
  const [attrBLabel, setAttrBLabel] = useState(
    initialTest?.attr_b_label ?? DEFAULT_TEST_CONFIG.attr_b_label
  );
  const [consentText, setConsentText] = useState(
    initialTest?.consent_text ?? DEFAULT_TEST_CONFIG.consent_text
  );
  const [instructionsText, setInstructionsText] = useState(
    initialTest?.instructions_text ?? DEFAULT_TEST_CONFIG.instructions_text
  );

  const [savingTest, setSavingTest] = useState(false);
  const [savingMode, setSavingMode] = useState<TestMode | null>(null);
  const [savingActive, setSavingActive] = useState(false);
  const [toast, setToast] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  const [activeCategory, setActiveCategory] =
    useState<StimulusCategory>("target_a");
  const [newWord, setNewWord] = useState("");
  const [addingStimulus, setAddingStimulus] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState("");
  const [busyStimulusId, setBusyStimulusId] = useState<string | null>(null);

  const showToast = (type: "success" | "error", message: string) => {
    setToast({ type, message });
    setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
    }, 4500);
  };

  const getLabelForCategory = (cat: StimulusCategory) => {
    switch (cat) {
      case "target_a":
        return targetALabel || "Target A";
      case "target_b":
        return targetBLabel || "Target B";
      case "attr_a":
        return attrALabel || "Atribut A";
      case "attr_b":
        return attrBLabel || "Atribut B";
    }
  };

  const handleSwitchMode = async (nextMode: TestMode) => {
    if (nextMode === testMode || savingMode) return;
    const prevMode = testMode;
    setTestMode(nextMode);

    if (!test) return;

    setSavingMode(nextMode);
    try {
      const supabase = createClient();
      const { data, error } = await supabase
        .from("tests")
        .update({ test_mode: nextMode })
        .eq("id", test.id)
        .select("*")
        .single();

      if (error) throw error;
      setTest(data as TestConfig);
      showToast(
        "success",
        nextMode === "demo"
          ? "Mode langsung diubah ke Quick Demo (42 percobaan)."
          : "Mode langsung diubah ke Standard IAT (200 percobaan)."
      );
    } catch (err) {
      setTestMode(prevMode);
      showToast(
        "error",
        err instanceof Error
          ? `Gagal mengubah mode: ${err.message}`
          : "Gagal mengubah mode tes."
      );
    } finally {
      setSavingMode(null);
    }
  };

  const handleToggleActive = async (nextActive: boolean) => {
    if (savingActive) return;
    const prevActive = isActive;
    setIsActive(nextActive);

    if (!test) return;

    setSavingActive(true);
    try {
      const supabase = createClient();
      const { data, error } = await supabase
        .from("tests")
        .update({ is_active: nextActive })
        .eq("id", test.id)
        .select("*")
        .single();

      if (error) throw error;
      setTest(data as TestConfig);
      showToast(
        "success",
        nextActive
          ? "Tes diaktifkan dan dapat diakses partisipan."
          : "Tes dinonaktifkan sementara."
      );
    } catch (err) {
      setIsActive(prevActive);
      showToast(
        "error",
        err instanceof Error
          ? `Gagal mengubah status aktif: ${err.message}`
          : "Gagal mengubah status aktif tes."
      );
    } finally {
      setSavingActive(false);
    }
  };

  const handleSaveTest = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingTest(true);
    setToast(null);

    try {
      const supabase = createClient();
      const payload = {
        title: title.trim(),
        target_a_label: targetALabel.trim(),
        target_b_label: targetBLabel.trim(),
        attr_a_label: attrALabel.trim(),
        attr_b_label: attrBLabel.trim(),
        consent_text: consentText.trim(),
        instructions_text: instructionsText.trim(),
        test_mode: testMode,
        is_active: isActive,
      };

      if (test) {
        const { data, error } = await supabase
          .from("tests")
          .update(payload)
          .eq("id", test.id)
          .select("*")
          .single();

        if (error) throw error;
        setTest(data as TestConfig);
        showToast("success", "Pengaturan tes berhasil disimpan.");
      } else {
        const { data, error } = await supabase
          .from("tests")
          .insert(payload)
          .select("*")
          .single();

        if (error) throw error;
        setTest(data as TestConfig);
        showToast("success", "Konfigurasi tes baru berhasil dibuat.");
      }
    } catch (err) {
      showToast(
        "error",
        err instanceof Error
          ? err.message
          : "Gagal menyimpan pengaturan tes."
      );
    } finally {
      setSavingTest(false);
    }
  };

  const handleAddTextStimulus = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!test || !newWord.trim()) return;
    setAddingStimulus(true);

    try {
      const supabase = createClient();
      const { data, error } = await supabase
        .from("stimuli")
        .insert({
          test_id: test.id,
          category: activeCategory,
          type: "text",
          content: newWord.trim(),
        })
        .select("*")
        .single();

      if (error) throw error;
      setStimuli((prev) => [...prev, data as Stimulus]);
      setNewWord("");
      showToast("success", "Stimulus kata berhasil ditambahkan.");
    } catch (err) {
      showToast(
        "error",
        err instanceof Error ? err.message : "Gagal menambah stimulus."
      );
    } finally {
      setAddingStimulus(false);
    }
  };

  const handleImageUpload = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !test) return;

    if (!file.type.startsWith("image/")) {
      showToast("error", "File harus berupa gambar (PNG, JPG, WebP, atau GIF).");
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      showToast("error", "Ukuran gambar maksimal 5 MB.");
      return;
    }

    setUploadingImage(true);
    try {
      const supabase = createClient();
      const ext = file.name.split(".").pop()?.toLowerCase() || "png";
      const safeExt = ext.replace(/[^a-z0-9]/g, "") || "png";
      const uniqueId =
        typeof crypto !== "undefined" && crypto.randomUUID
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const filePath = `${test.id}/${activeCategory}/${uniqueId}.${safeExt}`;

      const { error: uploadError } = await supabase.storage
        .from(STIMULI_BUCKET)
        .upload(filePath, file, {
          cacheControl: "31536000",
          upsert: false,
          contentType: file.type,
        });

      if (uploadError) throw uploadError;

      const {
        data: { publicUrl },
      } = supabase.storage.from(STIMULI_BUCKET).getPublicUrl(filePath);

      const { data: inserted, error: insertError } = await supabase
        .from("stimuli")
        .insert({
          test_id: test.id,
          category: activeCategory,
          type: "image",
          content: publicUrl,
        })
        .select("*")
        .single();

      if (insertError) throw insertError;
      setStimuli((prev) => [...prev, inserted as Stimulus]);
      showToast("success", "Gambar stimulus berhasil diunggah.");
    } catch (err) {
      showToast(
        "error",
        err instanceof Error
          ? err.message
          : "Gagal mengunggah gambar ke Supabase Storage."
      );
    } finally {
      setUploadingImage(false);
    }
  };

  const handleSaveEdit = async (stimulus: Stimulus) => {
    if (!editingText.trim()) return;
    setBusyStimulusId(stimulus.id);
    try {
      const supabase = createClient();
      const { data, error } = await supabase
        .from("stimuli")
        .update({ content: editingText.trim() })
        .eq("id", stimulus.id)
        .select("*")
        .single();

      if (error) throw error;
      setStimuli((prev) =>
        prev.map((s) => (s.id === stimulus.id ? (data as Stimulus) : s))
      );
      setEditingId(null);
      setEditingText("");
      showToast("success", "Stimulus berhasil diperbarui.");
    } catch (err) {
      showToast(
        "error",
        err instanceof Error ? err.message : "Gagal memperbarui stimulus."
      );
    } finally {
      setBusyStimulusId(null);
    }
  };

  const handleDeleteStimulus = async (stimulus: Stimulus) => {
    setBusyStimulusId(stimulus.id);
    try {
      const supabase = createClient();
      const { error } = await supabase
        .from("stimuli")
        .delete()
        .eq("id", stimulus.id);

      if (error) throw error;

      if (stimulus.type === "image") {
        const storagePath = extractStoragePath(stimulus.content);
        if (storagePath) {
          await supabase.storage.from(STIMULI_BUCKET).remove([storagePath]);
        }
      }

      setStimuli((prev) => prev.filter((s) => s.id !== stimulus.id));
      showToast("success", "Stimulus berhasil dihapus.");
    } catch (err) {
      showToast(
        "error",
        err instanceof Error ? err.message : "Gagal menghapus stimulus."
      );
    } finally {
      setBusyStimulusId(null);
    }
  };

  const categoryStimuli = stimuli.filter((s) => s.category === activeCategory);
  const imageStimuliCount = stimuli.filter((s) => s.type === "image").length;
  const textStimuliCount = stimuli.length - imageStimuliCount;

  return (
    <div className="mx-auto max-w-[1280px] xl:pl-20 px-4 py-6 sm:px-6 space-y-6">
      {/* Greeting Header */}
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#1c1c1c]">
            Kelola Tes &amp; Stimulus
          </h1>
          <p className="mt-1 text-sm text-neutral-500">
            Atur konfigurasi IAT, lembar persetujuan, dan kumpulan kata atau gambar stimulus.
          </p>
        </div>

        <span
          className={`inline-flex items-center gap-2 self-start rounded-full px-3.5 py-1.5 text-xs font-semibold ${
            isActive
              ? "bg-emerald-50 text-emerald-700"
              : "bg-neutral-200/80 text-neutral-600"
          }`}
        >
          <span
            className={`h-2 w-2 rounded-full ${
              isActive ? "bg-emerald-500" : "bg-neutral-400"
            }`}
          />
          {isActive ? "Tes Sedang Aktif" : "Tes Nonaktif"}
        </span>
      </div>

      {dbError && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700 flex items-start gap-2.5">
          <AlertCircle className="h-5 w-5 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Gagal memuat database</p>
            <p className="font-mono text-xs mt-0.5">{dbError}</p>
          </div>
        </div>
      )}

      {toast && (
        <div
          className={`fixed bottom-5 right-5 z-50 flex items-center gap-2.5 rounded-full border px-5 py-3 text-sm font-medium shadow-lg ${
            toast.type === "success"
              ? "border-emerald-200 bg-white text-emerald-700"
              : "border-rose-200 bg-white text-rose-700"
          }`}
        >
          {toast.type === "success" ? (
            <CheckCircle2 className="h-4 w-4 text-emerald-500" />
          ) : (
            <AlertCircle className="h-4 w-4 text-rose-500" />
          )}
          <span>{toast.message}</span>
        </div>
      )}

      {/* Top Bento Row: Mode Switcher + Mini Metrics */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-4 bento-card p-6 flex flex-col justify-between gap-4">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-xs font-medium text-neutral-500">
                Total Stimulus
              </p>
              <p className="mt-1 text-4xl font-bold tracking-tight text-[#1c1c1c] tabular-nums">
                {stimuli.length}
              </p>
            </div>
            <span className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-[#f7f7f7] text-neutral-600">
              <Layers className="h-5 w-5" />
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="rounded-2xl bg-[#f7f7f7] p-3">
              <p className="text-[11px] font-medium text-neutral-500">Teks</p>
              <p className="mt-0.5 text-lg font-bold text-[#1c1c1c] tabular-nums">
                {textStimuliCount}
              </p>
            </div>
            <div className="rounded-2xl bg-[#f7f7f7] p-3">
              <p className="text-[11px] font-medium text-neutral-500">Gambar</p>
              <p className="mt-0.5 text-lg font-bold text-[#1c1c1c] tabular-nums">
                {imageStimuliCount}
              </p>
            </div>
          </div>
        </div>

        <div className="lg:col-span-8 grid grid-cols-1 sm:grid-cols-2 gap-4">
          <button
            type="button"
            disabled={savingMode !== null}
            onClick={() => void handleSwitchMode("standard")}
            className={`rounded-3xl p-6 text-left transition flex flex-col justify-between min-h-[156px] cursor-pointer disabled:cursor-wait ${
              testMode === "standard"
                ? "bg-hero-coral text-white shadow-[0_10px_28px_rgba(241,90,41,0.22)]"
                : "bento-card text-[#1c1c1c] hover:border-neutral-300"
            }`}
          >
            <div className="flex items-center justify-between w-full gap-2">
              <div className="flex items-center gap-2">
                <span
                  className={`text-sm font-medium ${
                    testMode === "standard" ? "text-white/90" : "text-neutral-500"
                  }`}
                >
                  Standard IAT
                </span>
                {testMode === "standard" && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-white/20 px-2 py-0.5 text-[10px] font-semibold text-white">
                    {savingMode === "standard" ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <Check className="h-3 w-3" />
                    )}
                    {savingMode === "standard" ? "Menyimpan..." : "Aktif"}
                  </span>
                )}
              </div>
              <span
                className={`inline-flex h-9 w-9 items-center justify-center rounded-full shrink-0 ${
                  testMode === "standard"
                    ? "bg-white/20 text-white"
                    : "bg-[#f7f7f7] text-neutral-600"
                }`}
              >
                <FlaskConical className="h-4.5 w-4.5" />
              </span>
            </div>
            <div>
              <div className="text-3xl font-bold tabular-nums tracking-tight">
                200{" "}
                <span
                  className={`text-base font-medium ${
                    testMode === "standard" ? "text-white/85" : "text-neutral-500"
                  }`}
                >
                  percobaan
                </span>
              </div>
              <p
                className={`mt-1.5 font-mono text-xs ${
                  testMode === "standard" ? "text-white/80" : "text-neutral-500"
                }`}
              >
                20 / 20 / 20 / 40 / 40 / 20 / 40 &middot; Pengambilan data
              </p>
            </div>
          </button>

          <button
            type="button"
            disabled={savingMode !== null}
            onClick={() => void handleSwitchMode("demo")}
            className={`rounded-3xl p-6 text-left transition flex flex-col justify-between min-h-[156px] cursor-pointer disabled:cursor-wait ${
              testMode === "demo"
                ? "bg-hero-coral text-white shadow-[0_10px_28px_rgba(241,90,41,0.22)]"
                : "bento-card text-[#1c1c1c] hover:border-neutral-300"
            }`}
          >
            <div className="flex items-center justify-between w-full gap-2">
              <div className="flex items-center gap-2">
                <span
                  className={`text-sm font-medium ${
                    testMode === "demo" ? "text-white/90" : "text-neutral-500"
                  }`}
                >
                  Quick Demo
                </span>
                {testMode === "demo" && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-white/20 px-2 py-0.5 text-[10px] font-semibold text-white">
                    {savingMode === "demo" ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <Check className="h-3 w-3" />
                    )}
                    {savingMode === "demo" ? "Menyimpan..." : "Aktif"}
                  </span>
                )}
              </div>
              <span
                className={`inline-flex h-9 w-9 items-center justify-center rounded-full shrink-0 ${
                  testMode === "demo"
                    ? "bg-white/20 text-white"
                    : "bg-[#f7f7f7] text-neutral-600"
                }`}
              >
                <Zap className="h-4.5 w-4.5" />
              </span>
            </div>
            <div>
              <div className="text-3xl font-bold tabular-nums tracking-tight">
                42{" "}
                <span
                  className={`text-base font-medium ${
                    testMode === "demo" ? "text-white/85" : "text-neutral-500"
                  }`}
                >
                  percobaan
                </span>
              </div>
              <p
                className={`mt-1.5 font-mono text-xs ${
                  testMode === "demo" ? "text-white/80" : "text-neutral-500"
                }`}
              >
                4 / 4 / 6 / 8 / 6 / 6 / 8 &middot; Uji coba cepat
              </p>
            </div>
          </button>
        </div>
      </div>

      {/* Test Configuration Card */}
      <form onSubmit={handleSaveTest} className="bento-card p-6 sm:p-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-[#1c1c1c]">
              Konfigurasi Tes
            </h2>
            <p className="text-xs text-neutral-500 mt-0.5">
              Perubahan langsung tampil di halaman partisipan (<code className="font-mono">/</code>).
            </p>
          </div>

          <label className="inline-flex items-center gap-3 cursor-pointer select-none rounded-full bg-[#f7f7f7] px-4 py-2">
            <span className="text-xs font-semibold text-neutral-700 inline-flex items-center gap-1.5">
              {savingActive && <Loader2 className="h-3 w-3 animate-spin" />}
              Status Aktif
            </span>
            <input
              type="checkbox"
              checked={isActive}
              disabled={savingActive}
              onChange={(e) => void handleToggleActive(e.target.checked)}
              className="sr-only peer"
            />
            <span className="relative h-5 w-10 rounded-full bg-neutral-300 transition-colors peer-checked:bg-[#f15a29] after:absolute after:top-0.5 after:left-0.5 after:h-4 after:w-4 after:rounded-full after:bg-white after:shadow-xs after:transition-transform peer-checked:after:translate-x-5" />
          </label>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="test-title"
            className="block text-xs font-semibold uppercase tracking-wide text-neutral-500"
          >
            Judul Penelitian / Tes
          </label>
          <input
            id="test-title"
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="w-full rounded-2xl border border-neutral-200 bg-[#f7f7f7] px-4 py-3 text-sm text-[#1c1c1c] focus:border-[#1c1c1c] focus:bg-white focus:outline-none transition"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div className="space-y-1.5">
            <label
              htmlFor="label-target-a"
              className="block text-xs font-semibold text-sky-700"
            >
              Target A
            </label>
            <input
              id="label-target-a"
              type="text"
              required
              value={targetALabel}
              onChange={(e) => setTargetALabel(e.target.value)}
              placeholder="Jokowi"
              className="w-full rounded-2xl border border-neutral-200 bg-[#f7f7f7] px-4 py-2.5 text-sm text-[#1c1c1c] focus:border-sky-600 focus:bg-white focus:outline-none transition"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="label-target-b"
              className="block text-xs font-semibold text-sky-700"
            >
              Target B
            </label>
            <input
              id="label-target-b"
              type="text"
              required
              value={targetBLabel}
              onChange={(e) => setTargetBLabel(e.target.value)}
              placeholder="Prabowo"
              className="w-full rounded-2xl border border-neutral-200 bg-[#f7f7f7] px-4 py-2.5 text-sm text-[#1c1c1c] focus:border-sky-600 focus:bg-white focus:outline-none transition"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="label-attr-a"
              className="block text-xs font-semibold text-emerald-700"
            >
              Atribut A
            </label>
            <input
              id="label-attr-a"
              type="text"
              required
              value={attrALabel}
              onChange={(e) => setAttrALabel(e.target.value)}
              placeholder="Positif"
              className="w-full rounded-2xl border border-neutral-200 bg-[#f7f7f7] px-4 py-2.5 text-sm text-[#1c1c1c] focus:border-emerald-600 focus:bg-white focus:outline-none transition"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="label-attr-b"
              className="block text-xs font-semibold text-emerald-700"
            >
              Atribut B
            </label>
            <input
              id="label-attr-b"
              type="text"
              required
              value={attrBLabel}
              onChange={(e) => setAttrBLabel(e.target.value)}
              placeholder="Negatif"
              className="w-full rounded-2xl border border-neutral-200 bg-[#f7f7f7] px-4 py-2.5 text-sm text-[#1c1c1c] focus:border-emerald-600 focus:bg-white focus:outline-none transition"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label
              htmlFor="consent-text"
              className="block text-xs font-semibold uppercase tracking-wide text-neutral-500"
            >
              Teks Informed Consent
            </label>
            <textarea
              id="consent-text"
              rows={6}
              required
              value={consentText}
              onChange={(e) => setConsentText(e.target.value)}
              className="w-full rounded-2xl border border-neutral-200 bg-[#f7f7f7] px-4 py-3 text-sm leading-relaxed text-[#1c1c1c] focus:border-[#1c1c1c] focus:bg-white focus:outline-none transition"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="instructions-text"
              className="block text-xs font-semibold uppercase tracking-wide text-neutral-500"
            >
              Teks Instruksi Awal
            </label>
            <textarea
              id="instructions-text"
              rows={6}
              value={instructionsText}
              onChange={(e) => setInstructionsText(e.target.value)}
              className="w-full rounded-2xl border border-neutral-200 bg-[#f7f7f7] px-4 py-3 text-sm leading-relaxed text-[#1c1c1c] focus:border-[#1c1c1c] focus:bg-white focus:outline-none transition"
            />
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={savingTest}
            className="inline-flex items-center gap-2 rounded-full bg-[#1c1c1c] px-6 py-3 text-sm font-semibold text-white hover:bg-neutral-800 transition disabled:opacity-60"
          >
            {savingTest ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Menyimpan...
              </>
            ) : (
              <>
                <Save className="h-4 w-4" />
                {test ? "Simpan Pengaturan" : "Buat Konfigurasi Tes"}
              </>
            )}
          </button>
        </div>
      </form>

      {/* Stimuli Manager Card */}
      <section className="bento-card p-6 sm:p-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <h2 className="text-lg font-bold text-[#1c1c1c]">
              Stimulus Kata &amp; Gambar
            </h2>
            <p className="text-xs text-neutral-500 mt-0.5">
              Bucket Supabase Storage:{" "}
              <code className="font-mono rounded-md bg-[#f7f7f7] px-1.5 py-0.5 text-neutral-700">
                {STIMULI_BUCKET}
              </code>{" "}
              (maks 5 MB/gambar).
            </p>
          </div>
        </div>

        {!test ? (
          <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
            Simpan konfigurasi tes terlebih dahulu sebelum menambahkan stimulus.
          </div>
        ) : (
          <>
            {/* Category Mini Bento Tabs */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              {CATEGORY_META.map((meta) => {
                const count = stimuli.filter(
                  (s) => s.category === meta.key
                ).length;
                const isSelected = activeCategory === meta.key;

                return (
                  <button
                    key={meta.key}
                    type="button"
                    onClick={() => {
                      setActiveCategory(meta.key);
                      setEditingId(null);
                    }}
                    className={`rounded-2xl p-4 text-left transition border ${
                      isSelected
                        ? "border-[#1c1c1c] bg-[#1c1c1c] text-white shadow-sm"
                        : "border-neutral-200/80 bg-[#f7f7f7] text-[#1c1c1c] hover:bg-neutral-100"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`text-[10px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full ${
                          isSelected ? "bg-white/15 text-white" : meta.tagColor
                        }`}
                      >
                        {meta.title}
                      </span>
                      <span
                        className={`font-mono text-xs font-bold tabular-nums ${
                          count === 0
                            ? isSelected
                              ? "text-[#ff7a4f]"
                              : "text-[#f15a29]"
                            : isSelected
                            ? "text-white/80"
                            : "text-neutral-500"
                        }`}
                      >
                        {count}
                      </span>
                    </div>
                    <div className="mt-2.5 text-sm font-bold truncate">
                      {getLabelForCategory(meta.key)}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Add Stimulus Bar */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 rounded-2xl bg-[#f7f7f7] p-3.5">
              <form
                onSubmit={handleAddTextStimulus}
                className="md:col-span-2 flex flex-col sm:flex-row gap-2.5"
              >
                <div className="relative flex-1">
                  <Type className="absolute left-4 top-1/2 -translate-y-1/2 h-4 w-4 text-neutral-400" />
                  <input
                    type="text"
                    value={newWord}
                    onChange={(e) => setNewWord(e.target.value)}
                    placeholder={`Tambah kata untuk "${getLabelForCategory(activeCategory)}"...`}
                    className="w-full rounded-full border border-neutral-200 bg-white pl-10 pr-4 py-2.5 text-sm text-[#1c1c1c] focus:border-[#1c1c1c] focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={addingStimulus || !newWord.trim()}
                  className="inline-flex items-center justify-center gap-1.5 rounded-full bg-[#1c1c1c] px-5 py-2.5 text-sm font-semibold text-white hover:bg-neutral-800 disabled:opacity-45 shrink-0"
                >
                  {addingStimulus ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Plus className="h-4 w-4" />
                  )}
                  Tambah
                </button>
              </form>

              <label
                className={`inline-flex items-center justify-center gap-2 rounded-full border border-neutral-300 bg-white px-5 py-2.5 text-sm font-semibold text-[#1c1c1c] hover:border-[#f15a29] hover:text-[#f15a29] cursor-pointer transition ${
                  uploadingImage ? "opacity-60 pointer-events-none" : ""
                }`}
              >
                {uploadingImage ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Mengunggah...
                  </>
                ) : (
                  <>
                    <Upload className="h-4 w-4" />
                    Upload Gambar
                  </>
                )}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  onChange={handleImageUpload}
                  className="sr-only"
                />
              </label>
            </div>

            {/* Stimulus Grid */}
            {categoryStimuli.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-neutral-300 py-12 text-center text-sm text-neutral-500">
                Belum ada stimulus pada kategori{" "}
                <strong className="text-[#1c1c1c]">
                  {getLabelForCategory(activeCategory)}
                </strong>
                . Tambahkan minimal satu kata atau gambar.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                {categoryStimuli.map((item) => {
                  const isEditing = editingId === item.id;
                  const isBusy = busyStimulusId === item.id;

                  return (
                    <div
                      key={item.id}
                      className="rounded-2xl border border-neutral-200/80 bg-[#f7f7f7] p-4 flex flex-col justify-between gap-3"
                    >
                      {item.type === "image" ? (
                        <div className="space-y-2">
                          <div className="flex items-center gap-1.5 text-[11px] font-medium text-neutral-500">
                            <ImageIcon className="h-3.5 w-3.5" />
                            Gambar
                          </div>
                          <div className="aspect-4/3 w-full overflow-hidden rounded-xl bg-white border border-neutral-200/60 flex items-center justify-center">
                            <img
                              src={item.content}
                              alt="Preview stimulus"
                              className="h-full w-full object-contain"
                            />
                          </div>
                        </div>
                      ) : isEditing ? (
                        <div className="flex items-center gap-1.5">
                          <input
                            type="text"
                            value={editingText}
                            onChange={(e) => setEditingText(e.target.value)}
                            autoFocus
                            className="flex-1 rounded-full border border-neutral-300 bg-white px-3.5 py-1.5 text-sm focus:border-[#1c1c1c] focus:outline-none"
                          />
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleSaveEdit(item)}
                            className="rounded-full bg-[#1c1c1c] p-2 text-white hover:bg-neutral-800"
                            aria-label="Simpan"
                          >
                            <Check className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingId(null);
                              setEditingText("");
                            }}
                            className="rounded-full bg-white p-2 text-neutral-600 hover:bg-neutral-200"
                            aria-label="Batal"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ) : (
                        <div className="space-y-1">
                          <div className="flex items-center gap-1.5 text-[11px] font-medium text-neutral-500">
                            <Type className="h-3.5 w-3.5" />
                            Teks
                          </div>
                          <div className="text-base font-bold text-[#1c1c1c] break-words">
                            {item.content}
                          </div>
                        </div>
                      )}

                      <div className="flex items-center justify-end gap-1.5 pt-2 border-t border-neutral-200/70">
                        {item.type === "text" && !isEditing && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingId(item.id);
                              setEditingText(item.content);
                            }}
                            className="inline-flex items-center gap-1 rounded-full bg-white px-3 py-1 text-xs font-medium text-neutral-700 hover:bg-neutral-200/60"
                          >
                            <Pencil className="h-3 w-3" />
                            Edit
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleDeleteStimulus(item)}
                          className="inline-flex items-center gap-1 rounded-full bg-white px-3 py-1 text-xs font-medium text-rose-600 hover:bg-rose-50 disabled:opacity-50"
                        >
                          {isBusy ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : (
                            <Trash2 className="h-3 w-3" />
                          )}
                          Hapus
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}
      </section>
    </div>
  );
}
