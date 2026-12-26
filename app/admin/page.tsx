import { redirect } from "next/navigation";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { fetchPrimaryTestForAdmin } from "@/lib/supabase/queries";
import { AdminNav } from "@/components/admin/AdminNav";
import { AdminCMS } from "@/components/admin/AdminCMS";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    redirect("/admin/login?error=config");
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/admin/login?next=/admin");
  }

  const { test, stimuli, error } = await fetchPrimaryTestForAdmin();

  return (
    <div className="min-h-dvh bg-[#f4f4f4]">
      <AdminNav userEmail={user.email} />
      <AdminCMS
        initialTest={test}
        initialStimuli={stimuli}
        dbError={error}
      />
    </div>
  );
}
