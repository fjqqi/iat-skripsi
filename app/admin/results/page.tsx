import { redirect } from "next/navigation";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import {
  fetchPrimaryTestForAdmin,
  fetchResultsForAdmin,
} from "@/lib/supabase/queries";
import { AdminNav } from "@/components/admin/AdminNav";
import { ResultsDashboard } from "@/components/admin/ResultsDashboard";

export const dynamic = "force-dynamic";

export default async function AdminResultsPage() {
  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    redirect("/admin/login?error=config");
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/admin/login?next=/admin/results");
  }

  const { test } = await fetchPrimaryTestForAdmin();
  const { results, error } = await fetchResultsForAdmin(test?.id);

  return (
    <div className="min-h-dvh bg-[#f4f4f4]">
      <AdminNav userEmail={user.email} />
      <ResultsDashboard results={results} test={test} dbError={error} />
    </div>
  );
}
