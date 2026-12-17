# Segreteria Segidio

Applicazione web per gestione contatti, eventi, liste invitati e risposte.

Produzione: [https://archivio-segreteria.segidio.org](https://archivio-segreteria.segidio.org)

## Setup locale

```bash
npm run dev
```

Aprire [http://localhost:3000](http://localhost:3000).

## Contesto progetto

Leggere prima:

- `AGENTS.md`
- `PIANO_DI_LAVORO.md`, finche' presente

## Stack

- Next.js 16 App Router
- React 19
- TypeScript
- Tailwind CSS 4
- Supabase

## Variabili

Copiare `.env.example` in `.env.local` e valorizzare le chiavi solo localmente.

Non committare file `.env`.

## Comandi

```bash
npm run lint
npm run build
```

## Ruoli e rubrica dal 17 dicembre 2026

- **Manager** gestisce utenti, rubrica, eventi, proposte e inviti. Crea gli account in **Utenti e ruoli**.
- **Autorizzatore** è il ruolo applicativo dedicato alle proposte di invito. Vede solo gli eventi per cui ha ricevuto proposte, consulta le relative schede in sola lettura e decide chi invitare. La gestione e l’invio degli inviti spettano al manager.
- **Referente** è una persona censita nella rubrica dei referenti interni. I manager possono associarla a più contatti e usarla come filtro. La scheda del referente non è un account, non assegna permessi e non determina a chi arrivano le proposte.

Il ruolo Autorizzatore si chiama `authorizer` nel codice. Il valore storico `reference` in `profiles.role` serve solo alla compatibilità del database. Non rappresenta una relazione con `internal_references`.

## Accesso alla Segreteria

L’email autorizzata è il nome utente. Il manager sceglie il ruolo alla creazione del profilo.

- **Imposta password** è la scelta predefinita. Il manager inserisce e conferma la password e la comunica direttamente all’utente tramite un canale sicuro. La password non è più visibile dopo la creazione. L’utente accede subito e può mantenere la password o cambiarla da **Il mio profilo → Cambia password** confermando quella attuale.
- **Invia invito** invia un link tramite Postmark. Se l’invio fallisce, il profilo resta creato e il manager può usare **Reinvia invito** dopo un minuto.
- Il link di attivazione dura 24 ore. La prima password deve avere almeno 12 caratteri e non superare 72 byte. Il salvataggio avvia anche la sessione.
- Chi sceglie Google al primo accesso usa sempre Google con lo stesso indirizzo verificato. L’app esclude questi profili dal recupero password. Chi ha già impostato la password può usare anche Google.
- Gli utenti che prima accedevano via email possono usare **Prima password o password dimenticata?** oppure Google. Dopo l’attivazione via password, lo stesso comando invia un link di recupero valido un’ora.
- Solo l’ultimo link è valido. Il database conserva il digest SHA-256. Le vecchie email di login non aprono sessioni con la nuova versione.
- Lo script di emergenza `npm run user:provision` non invia email. Dopo il provisioning usare la procedura di prima password o Google.

### Configurazione Google sul Supabase self-hosted

Configurare un client OAuth **Applicazione web** dedicato, con pubblico coerente con gli account autorizzati. In Google Cloud registrare come URI di reindirizzamento `https://supabase-segreteria.stefano-orlando.it/auth/v1/callback`.

Sul servizio Auth di Coolify impostare le seguenti variabili seguendo la [guida Supabase per OAuth self-hosted](https://supabase.com/docs/guides/self-hosting/self-hosted-oauth).

| Variabile Auth | Valore |
| --- | --- |
| `GOTRUE_EXTERNAL_GOOGLE_ENABLED` | `true` |
| `GOTRUE_EXTERNAL_GOOGLE_CLIENT_ID` | ID client web dedicato |
| `GOTRUE_EXTERNAL_GOOGLE_SECRET` | Segreto del client in Coolify |
| `GOTRUE_EXTERNAL_GOOGLE_REDIRECT_URI` | `https://supabase-segreteria.stefano-orlando.it/auth/v1/callback` |
| `GOTRUE_URI_ALLOW_LIST` | Includere `https://archivio-segreteria.segidio.org/auth/callback` e, per il collaudo, `http://localhost:3000/auth/callback` |
| `GOTRUE_DISABLE_SIGNUP` | `true` per riservare la creazione degli utenti ai manager |

Tenere Google come unico provider OAuth e mantenere abilitato il provider email per le password. Dopo il riavvio di Auth verificare che `/auth/v1/settings` riporti Google abilitato e le registrazioni chiuse. L’app aggiorna la disponibilità del pulsante entro circa un minuto. Il client secret resta in Auth. Next.js usa `APP_URL` come origine attendibile per inviti e callback, con `VERCEL_URL` come alternativa in Preview. Ogni origine utilizzata deve essere autorizzata in Auth.

### Verifica e rilascio

- Migrazione `supabase/migrations/20261217210000_account_access.sql`. I profili senza metodo scelto restano compatibili con la precedente versione. Chi attiva la nuova modalità non può più accedere tramite i vecchi token OTP. Evitare di attivare account reali da localhost prima del rilascio, perché il database è condiviso.
- Eseguire `node scripts/tests/account-access.mjs` e `node scripts/tests/postmark.mjs`. Solo su un cluster PostgreSQL temporaneo vuoto eseguire `psql -v ON_ERROR_STOP=1 -f scripts/tests/account-access.sql` per le policy e i ruoli.
- Dopo la configurazione Google provare con utenti controllati il primo accesso da invito, un’identità errata, il secondo accesso, la disattivazione e il blocco del recupero password per Google. Verificare anche la consegna Postmark e il login con password su un profilo separato.
