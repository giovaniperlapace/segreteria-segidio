"use client";

import { useState } from "react";
import { inputClass, SubmitButton } from "./archive-ui";

export function PasswordFields({ initial = false }: { initial?: boolean }) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="space-y-2">
      <div className="grid gap-3 sm:grid-cols-2" onInput={event => {
        const form = (event.target as HTMLInputElement).form;
        const confirm = form?.elements.namedItem("confirm");
        const password = form?.elements.namedItem("password");
        if (confirm instanceof HTMLInputElement && password instanceof HTMLInputElement) {
          confirm.setCustomValidity(confirm.value && confirm.value !== password.value
            ? "Le password non coincidono." : "");
        }
      }}>
        <label className="text-sm font-medium text-slate-700">
          {initial ? "Password iniziale" : "Nuova password"}
          <input required name="password" type={visible ? "text" : "password"}
            minLength={12} maxLength={72} autoComplete="new-password" className={inputClass} />
        </label>
        <label className="text-sm font-medium text-slate-700">
          Conferma password
          <input required name="confirm" type={visible ? "text" : "password"}
            minLength={12} maxLength={72} autoComplete="new-password" className={inputClass} />
        </label>
      </div>
      <div className="flex flex-wrap justify-between gap-2 text-sm text-slate-600">
        <p>Almeno 12 caratteri, massimo 72 byte.</p>
        <button type="button" className="font-semibold text-[#1b3272] hover:underline"
          onClick={() => setVisible(!visible)}>
          {visible ? "Nascondi password" : "Mostra password"}
        </button>
      </div>
    </div>
  );
}

export function NewAccountFields({ pending, reference = false }: { pending: boolean; reference?: boolean }) {
  const [mode, setMode] = useState("password");
  const options = [
    ["password", "Imposta password"],
    ["invite", "Invia invito"],
    ...(reference ? [["link", "Collega account esistente"]] : []),
  ];
  return (
    <>
      <fieldset disabled={pending} className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
        <legend className="px-1 text-sm font-semibold text-[#1b3272]">Accesso all’account</legend>
        <div className="flex flex-wrap gap-x-6 gap-y-2">
          {options.map(([value, label]) => (
            <label key={value} className="flex cursor-pointer items-center gap-2 text-sm font-semibold text-[#1b3272]">
              <input type="radio" name="accessMode" value={value} checked={mode === value}
                onChange={() => setMode(value)} className="h-4 w-4 accent-[#1b3272]" />
              {label}
            </label>
          ))}
        </div>
        {mode === "password" ? (
          <>
            <p className="text-sm text-slate-600">
              Comunica la password di persona o tramite un canale sicuro. Dopo il salvataggio non potrai più vederla.
              L’utente può tenerla oppure cambiarla dal profilo. Nessuna email verrà inviata.
            </p>
            <PasswordFields initial />
          </>
        ) : (
          <p className="text-sm text-slate-600">
            {mode === "invite"
              ? "L’utente riceverà un link valido 24 ore per scegliere una password o accedere solo con Google."
              : "Usa l’email di un autorizzatore già registrato. Le credenziali rimarranno invariate."}
          </p>
        )}
      </fieldset>
      <SubmitButton pending={pending}>
        {mode === "link" ? "Collega account" : mode === "invite" ? "Crea utente e invia invito" : "Crea utente con password"}
      </SubmitButton>
    </>
  );
}
