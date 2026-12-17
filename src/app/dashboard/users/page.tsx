import Link from "next/link";
import { appRoleFromDatabase, requireManager } from "@/lib/auth/profile";
import { createSupabaseServiceClient } from "@/lib/supabase/service";
import { UserManagement } from "./user-management";

export default async function UsersPage() {
  const manager = await requireManager();
  const service = createSupabaseServiceClient();

  const { data: profiles, error: profilesError } = await service
    .from("profiles")
    .select("id,first_name,last_name,email,role,active,receives_response_notifications,account_access(method)")
    .order("active", { ascending: false })
    .order("last_name")
    .order("first_name");

  if (profilesError) throw profilesError;

  return (
    <main className="min-h-screen bg-[#f5f7fb] px-6 py-8">
      <div className="mx-auto max-w-6xl">
        <header className="mb-8 flex flex-wrap items-start justify-between gap-4">
          <div>
            <Link
              href="/dashboard"
              className="text-sm font-semibold text-[#d43c2f] hover:underline"
            >
              ← Dashboard
            </Link>
            <h1 className="mt-3 text-3xl font-semibold text-[#1b3272]">
              Utenti e ruoli
            </h1>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">
              Crea gli utenti autorizzati, assegna il ruolo, gestisci gli accessi e scegli
              quali manager ricevono le notifiche delle risposte agli inviti.
              Gli autorizzatori vedono solo le proposte di invito assegnate e decidono chi invitare.
            </p>
          </div>
        </header>

        <UserManagement
          currentProfileId={manager.id}
          users={profiles.map((profile) => {
            const role = appRoleFromDatabase(profile.role);
            if (!role) throw new Error("Ruolo utente sconosciuto");
            return {
              id: profile.id,
              first_name: profile.first_name,
              last_name: profile.last_name,
              active: profile.active,
              role,
              receives_response_notifications: profile.receives_response_notifications,
              method: (Array.isArray(profile.account_access)
                ? profile.account_access[0] : profile.account_access)?.method ?? "legacy",
              email: profile.email ?? "",
            };
          })}
        />
      </div>
    </main>
  );
}
