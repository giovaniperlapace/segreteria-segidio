import Link from "next/link";
import { requireManager } from "@/lib/auth/profile";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { SettingsManagement } from "./settings-management";

export default async function SettingsPage() {
  await requireManager();
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("manager_settings");
  if (error) throw error;

  return (
    <main className="min-h-screen bg-[#f5f7fb] px-4 py-8 sm:px-6">
      <div className="mx-auto max-w-6xl">
        <header className="mb-8">
          <Link href="/dashboard" className="text-sm font-semibold text-[#d43c2f] hover:underline">
            ← Dashboard
          </Link>
          <h1 className="mt-3 text-3xl font-semibold text-[#1b3272]">Settings</h1>
          <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-600">
            Impostazioni riutilizzabili dell&apos;archivio: lingue e gruppi operativi.
          </p>
        </header>
        <SettingsManagement languages={data.languages} groups={data.groups} />
      </div>
    </main>
  );
}
