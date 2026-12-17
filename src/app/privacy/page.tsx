import Link from "next/link";
import { BrandLogo } from "@/app/brand-logo";

export const metadata = { title: "Privacy e accesso | Archivio Segreteria" };

export default function PrivacyPage() {
  return (
    <main className="mx-auto w-full max-w-2xl px-5 py-10 sm:py-16">
      <article className="space-y-5 rounded-3xl border border-slate-200 bg-white p-6 leading-7 text-slate-700 sm:p-10">
        <BrandLogo />
        <h1 className="text-3xl font-semibold text-[#1b3272]">Privacy e accesso a Archivio Segreteria</h1>
        <p>
          Archivio Segreteria è l’archivio riservato della Comunità di Sant’Egidio per la gestione di
          contatti, eventi e inviti. L’amministratore abilita gli utenti e assegna a ciascuno un ruolo.
        </p>
        <h2 className="text-xl font-semibold text-[#1b3272]">Quali dati usa il login</h2>
        <p>
          Il profilo contiene nome, cognome, indirizzo email, ruolo e stato di attivazione.
          L’amministratore può assegnarti una password alla creazione dell’account.
          Puoi cambiarla in qualsiasi momento dal tuo profilo. Supabase Auth gestisce
          l’autenticazione e conserva una rappresentazione crittografica della password. Postmark riceve l’indirizzo email e il contenuto dei
          messaggi di attivazione e recupero per poterli consegnare.
        </p>
        <h2 className="text-xl font-semibold text-[#1b3272]">Se accedi con Google</h2>
        <p>
          Google comunica a Supabase Auth l’identificativo dell’account, l’indirizzo email,
          la conferma della sua verifica e i dati di base del profilo, come nome e immagine se disponibili.
          Il servizio associa l’identità Google al profilo autorizzato per riconoscerti agli accessi successivi.
          L’app verifica la corrispondenza dell’email e lo stato del profilo prima di aprire la sessione.
        </p>
        <p>
          I dati Google servono per identificarti e gestire l’accesso. Il login non richiede
          di leggere la posta, i contatti, i calendari o i file del tuo account Google.
          Puoi revocare il collegamento dalle impostazioni di sicurezza di Google.
          Se hai scelto di accedere solo con Google, la revoca può impedirti di entrare.
        </p>
        <h2 className="text-xl font-semibold text-[#1b3272]">Sessioni e gestione dei dati</h2>
        <p>
          L’app è ospitata su Vercel e usa cookie tecnici per completare il login e mantenere la sessione.
          Puoi terminarla con il pulsante “Esci”. La disattivazione blocca l’accesso e conserva il profilo
          e lo storico delle operazioni. Revocare il collegamento a Google non cancella il profilo locale.
        </p>
        <p>
          Per assistenza, correzione o cancellazione dei dati dell’account, scrivi a{" "}
          <a className="break-all underline" href="mailto:info@giovaniperlapace.it">info@giovaniperlapace.it</a>.
        </p>
        <Link className="inline-block font-semibold text-[#1b3272] underline" href="/login">Torna al login</Link>
      </article>
    </main>
  );
}
