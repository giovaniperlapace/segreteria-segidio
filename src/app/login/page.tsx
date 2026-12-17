import Link from "next/link";
import { BrandLogo } from "@/app/brand-logo";
import { googleEnabled } from "@/lib/auth/account";
import { LoginForm } from "./login-form";

const messages = new Map([
  ["access", "Accesso non autorizzato. Usa l’indirizzo abilitato dalla Segreteria."],
  ["google", "Accesso con Google non completato. Riprova."],
  ["old", "Il vecchio link di accesso non è più valido. Imposta una password o accedi con Google."],
]);

export default async function LoginPage({ searchParams }: {
  searchParams: Promise<{ mode?: string; status?: string; error?: string }>;
}) {
  const { mode, status, error } = await searchParams;
  const view = mode === "activate" || mode === "reset" || mode === "request" ? mode : "login";
  const title = {
    login: "Accedi alla Segreteria",
    activate: "Attiva il tuo account",
    reset: "Reimposta la password",
    request: "Imposta la password",
  }[view];

  return (
    <main className="flex min-h-svh items-center justify-center bg-[#f5f7fb] px-4 py-8">
      <section className="w-full max-w-md rounded-3xl border border-[#d9e1f2] bg-white p-6 shadow-xl shadow-[#1b3272]/10 sm:p-8">
        <div className="mb-5 flex justify-center"><BrandLogo size="login" /></div>
        <h1 className="mb-5 text-center text-2xl font-semibold tracking-tight text-[#1b3272] sm:text-3xl">
          {title}
        </h1>
        {view === "login" && (
          <p className="mb-5 text-center text-sm text-slate-600">
            Archivio riservato di Segreteria Segidio per la gestione di contatti, eventi e inviti.
          </p>
        )}
        {error && <p role="alert" className="mb-4 text-sm text-red-700">{messages.get(error) ?? "Accesso non riuscito."}</p>}
        {status === "sent" && (
          <p role="status" className="mb-5 rounded-xl bg-emerald-50 p-4 text-sm text-emerald-900">
            Se l’indirizzo è abilitato alla password, riceverai un link via email. Se hai scelto Google, continua con Google.
          </p>
        )}
        <LoginForm key={view} view={view} google={view !== "request" && view !== "reset" && await googleEnabled()} />
        <Link href="/privacy" className="mt-5 block text-center text-sm text-slate-600 underline">
          Privacy e accesso
        </Link>
      </section>
    </main>
  );
}
