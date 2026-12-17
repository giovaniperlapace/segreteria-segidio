import Link from "next/link";
import { activeAccount } from "@/lib/auth/account";
import { requireProfile } from "@/lib/auth/profile";
import { PasswordForm } from "./password-form";

export default async function ProfilePage() {
  const profile = await requireProfile();
  const account = await activeAccount("id", profile.id);
  return (
    <main className="min-h-screen bg-[#f5f7fb] px-4 py-8">
      <div className="mx-auto max-w-2xl">
        <Link href="/dashboard" className="text-sm font-semibold text-[#d43c2f] hover:underline">
          ← {profile.role === "manager" ? "Dashboard" : "Proposte di invito"}
        </Link>
        <h1 className="mt-3 text-3xl font-semibold text-[#1b3272]">Il mio profilo</h1>
        <p className="mt-3 font-semibold text-slate-800">
          {profile.full_name} · {profile.role === "manager" ? "Manager" : "Autorizzatore"}
        </p>
        <p className="break-all text-sm text-slate-600">{profile.email}</p>
        <section className="mt-6 rounded-2xl border border-[#d9e1f2] bg-white p-5 text-slate-700 shadow-sm">
          {account?.method === "password" ? (
            <PasswordForm email={account.email} />
          ) : account?.method === "google" ? (
            <p>Accedi solo con Google. Il tuo account non ha una password per la Segreteria.</p>
          ) : (
            <Link href="/login?mode=request" className="font-semibold text-[#1b3272] hover:underline">
              Richiedi il link per impostare la prima password
            </Link>
          )}
        </section>
      </div>
    </main>
  );
}
