import Link from "next/link";
import { BrandLogo } from "@/app/brand-logo";

export const metadata = {
  title: "Archivio Segreteria | Comunità di Sant’Egidio",
  description: "La Segreteria della Comunità di Sant’Egidio gestisce qui la rubrica, gli inviti agli eventi e le risposte degli invitati.",
};

export default function Home() {
  return (
    <main className="flex min-h-svh items-center justify-center bg-[#f5f7fb] px-4 py-8">
      <section className="w-full max-w-xl rounded-3xl border border-[#d9e1f2] bg-white px-6 py-9 text-center shadow-xl shadow-[#1b3272]/10 sm:p-12">
        <div className="flex justify-center"><BrandLogo size="login" /></div>
        <h1 className="mt-7 text-3xl font-semibold tracking-tight text-[#1b3272] sm:text-4xl">
          Archivio Segreteria
        </h1>
        <p className="mt-4 leading-7 text-slate-700">
          La Segreteria della Comunità di Sant’Egidio usa questa applicazione per
          aggiornare la rubrica, organizzare gli eventi, inviare gli inviti e
          raccogliere le risposte.
        </p>
        <div className="mt-7 border-t border-slate-200 pt-6">
          <p className="text-sm leading-6 text-slate-600">
            L’accesso è riservato agli utenti autorizzati. Puoi usare la password
            o il tuo account Google per confermare la tua identità.
          </p>
          <Link
            href="/login"
            className="mt-5 block rounded-xl bg-[#1b3272] px-6 py-3 font-semibold text-white hover:bg-[#142653] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#1b3272]"
          >
            Accedi
          </Link>
          <Link href="/privacy" className="mt-5 inline-block text-sm text-slate-600 underline underline-offset-4 hover:text-[#1b3272]">
            Informativa sulla privacy
          </Link>
        </div>
      </section>
    </main>
  );
}
