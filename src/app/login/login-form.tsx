"use client";

import { useActionState } from "react";
import { loginAction } from "./actions";

const input = "mt-1.5 w-full rounded-xl border border-slate-300 px-4 py-3 text-base outline-none focus:border-[#1b3272] focus:ring-2 focus:ring-blue-100";
const label = "block text-sm font-medium text-slate-700";
const link = "block text-center text-sm font-semibold text-[#1b3272] hover:underline";

export function LoginForm({ view, google }: {
  view: "login" | "request" | "activate" | "reset";
  google: boolean;
}) {
  const setup = view === "activate" || view === "reset";
  const [message, action, pending] = useActionState(async (state: string, form: FormData) => {
    if (setup) {
      const token = window.location.hash.slice(1);
      if (!token) return "Link incompleto. Riapri il link ricevuto via email.";
      form.set("token", token);
    }
    return loginAction(state, form);
  }, "");

  return (
    <div className="space-y-5">
      {view === "request" && (
        <p className="text-sm leading-6 text-slate-600">
          Inserisci l’email autorizzata per ricevere un link e scegliere la prima password o cambiarla.
        </p>
      )}
      {view === "activate" && (
        <p className="text-sm leading-6 text-slate-600">
          Scegli una password per accedere con l’email che ha ricevuto l’invito. Se preferisci Google, usa lo stesso indirizzo e accederai sempre con Google.
        </p>
      )}
      <form action={action} className="space-y-4">
        {!setup && (
          <label className={label}>Email
            <input required type="email" name="email" autoComplete="username" maxLength={254} className={input} />
          </label>
        )}
        {view !== "request" && (
          <label className={label}>{setup ? "Nuova password" : "Password"}
            <input required type="password" name="password" autoComplete={setup ? "new-password" : "current-password"}
              minLength={setup ? 12 : undefined} maxLength={setup ? 72 : undefined} className={input} />
            {setup && <span className="mt-1 block font-normal text-slate-500">Almeno 12 caratteri</span>}
          </label>
        )}
        {setup && (
          <label className={label}>Conferma password
            <input required type="password" name="confirm" autoComplete="new-password" minLength={12} maxLength={72} className={input} />
          </label>
        )}
        <button type="submit" name="intent" value={setup ? "setup" : view} disabled={pending}
          className="w-full rounded-xl bg-[#1b3272] px-4 py-3 font-semibold text-white hover:bg-[#263f86] disabled:opacity-60">
          {setup ? "Salva password e accedi" : view === "request" ? "Invia il link" : "Accedi"}
        </button>
      </form>
      {message && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">{message}</p>}
      {(view === "login" || view === "activate") && (
        <>
          <div className="flex items-center gap-3 text-sm text-slate-500">
            <hr className="flex-1 border-slate-200" />oppure<hr className="flex-1 border-slate-200" />
          </div>
          <form action={action}>
            <button type="submit" name="intent" value="google" disabled={!google || pending}
              className="w-full rounded-xl border border-slate-300 px-4 py-3 font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-60">
              Continua con Google
            </button>
            {!google && <p className="mt-2 text-center text-sm text-slate-600">Accesso Google al momento non disponibile.</p>}
          </form>
        </>
      )}
      {view !== "request" && (
        <a className={link} href="/login?mode=request">
          {setup ? "Richiedi un nuovo link" : "Prima password o password dimenticata?"}
        </a>
      )}
      {view !== "login" && <a className={link} href="/login">Torna al login</a>}
    </div>
  );
}
