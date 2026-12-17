# AGENTS.md - Segreteria Segidio

## Scopo di questo file

Questo file serve come contesto operativo rapido per le sessioni Codex sul progetto **Segreteria Segidio**. Non sostituisce `PIANO_DI_LAVORO.md`: finche' quel file esiste, va letto per il piano completo. Quando il piano sara' realizzato, `PIANO_DI_LAVORO.md` potra' essere eliminato e questo file restera' come riferimento permanente.

## Ruoli e rubrica dal 17 dicembre 2026

- **Manager** gestisce utenti, rubrica, eventi, proposte e inviti. Crea gli account in **Utenti e ruoli**.
- **Autorizzatore** è il ruolo applicativo dedicato alle proposte di invito. Vede solo gli eventi per cui ha ricevuto proposte, consulta le relative schede in sola lettura e decide chi invitare. La gestione e l’invio degli inviti spettano al manager.
- **Referente** è una persona censita nella rubrica dei referenti interni. I manager possono associarla a più contatti e usarla come filtro. La scheda del referente non è un account, non assegna permessi e non determina a chi arrivano le proposte.

Il ruolo Autorizzatore si chiama `authorizer` nel codice. Il valore storico `reference` in `profiles.role` serve solo alla compatibilità del database. Non rappresenta una relazione con `internal_references`.

## Stato attuale

- Il progetto ha completato le Milestone 1-14: setup, ambiente, schema MVP, autenticazione, gestione utenti, CRUD archivio, import contatti Access, audit, gestione eventi con storico inviti Access, costruzione avanzata delle liste invitati, gestione manuale di inviti/risposte, dashboard MVP, export/stampe base e hardening con deploy.
- La Milestone 15 post-MVP e' stata avviata il 2026-06-16: template email riutilizzabili, invio inviti da scheda evento, batch controllati, retry, log invii e allegati per batch. Il provider scelto e' lo stesso SMTP Gmail gia' usato per i magic link, con lo stesso account.
- La Milestone 16 post-MVP e' stata implementata il 2026-06-17: le email invito includono un link pubblico personale, `/risposta/[token]` registra `Partecipo`/`Non partecipo`/`Probabilmente partecipo`, il valore corrente distingue origine admin o partecipante, lo storico mantiene tutti gli inserimenti e i manager attivi ricevono notifica email.
- Dal 2026-09-04 il link pubblico consente anche all'invitato che non partecipa di indicare un delegato con nome, cognome ed email. Il delegato resta legato esclusivamente all'invito/evento, non viene creato nell'archivio contatti, compare nello storico, nelle viste operative, nelle notifiche e negli export partecipanti.
- Dal 2026-09-05 anche il manager puo' registrare una delega dalla voce `Delega` del menu Presenza nella scheda invito; nome, cognome ed email sono obbligatori, mentre Ruolo/Carica e' facoltativo sia qui sia nel link pubblico.
- E' inizializzato come repository Git su branch `main`, con remote `origin` su GitHub.
- L'app Next.js e' scaffoldata nella root con App Router, React 19, TypeScript, Tailwind CSS 4 ed ESLint.
- Per l’accesso attuale con password o Google e il recupero delle credenziali consultare `README.md`.
- La dashboard manager espone nell'ordine contatti, riferimenti, eventi, storico e impostazioni. Utenti/ruoli e gruppi sono raggiungibili dalla sezione Settings.
- I profili utente hanno `first_name` e `last_name` separati; `full_name` resta sincronizzato per compatibilita'.
- L'archivio e' stato ripopolato dal database Access dati corretto `old_software/DbSegreteria2.mdb` con 12.956 contatti legacy, 54 gruppi, 12.946 relazioni contatto-gruppo, 297 riferimenti interni normalizzati e 13.439 relazioni contatto-riferimento.
- La Milestone 9 ha importato 484 eventi legacy e 181.588 relazioni evento-contatto valide da `PersoneInviti`; 88 email mancanti sono state recuperate in modo conservativo da `SpedizioniEmail`. I vecchi flag Access non sono stati importati.
- Le pagine eventi, contatti e riferimenti usano il pattern standard tabella/schede dove pertinente e popup modificabile per i dettagli. Le liste invitati evento supportano ricerca, filtri, ordinamento, flag per-evento e apertura della scheda completa del contatto.
- La Milestone 10 aggiunge `/dashboard/events/[eventId]/build`: filtri combinabili per ricerca, stato, priorita', dati mancanti, gruppi, referenti ed eventi passati con risposta/presenza; selezione massiva; inviti diretti idempotenti; proposte separate assegnate a uno o più autorizzatori; conversione delle proposte approvate in inviti.
- Gli autorizzatori approvano o escludono le proposte da `/dashboard/proposals`. Le proposte non entrano nei conteggi invitati finche' il manager non le converte esplicitamente.
- La lista evento mostra insieme inviti effettivi e proposte pendenti, distinguendo gli stati `Da invitare`, `Invitato` e `Da approvare`. Il manager puo' cambiare stato massivamente anche alle proposte, registrare approvazioni ricevute fuori dall'app e annullare l'ultima modifica massiva.
- La Milestone 11 rende coerente il ciclo manuale invito/risposta: le risposte sono registrabili solo per lo stato `Invitato`; sono disponibili modifica singola e massiva, note risposta, accompagnatori sulla risposta singola, autore/data, undo, filtri e conteggi completi `Partecipa`/`Non partecipa`/`Forse`/`Nessuna risposta`. La lista evento offre viste a schede e tabella, ordinamento separato per nome/cognome/carica, colonne operative nascondibili con ripristino e note risposta visibili in entrambe le viste. Il conteggio `Partecipa` conta i partecipanti attesi, includendo eventuali accompagnatori.
- Il manager dispone del cruscotto operativo. L’autorizzatore entra in `/dashboard/proposals` e apre `/dashboard/proposals/[eventId]` per consultare le schede e confermare le scelte. Nessun accesso a rubrica, export o gestione eventi.
- La Milestone 13 ha introdotto export e stampe base in PDF/XLSX per contatti e liste evento, inclusi contatti con dati mancanti, etichette, invitati, risposte, partecipanti, follow-up, non invitati e proposte. Gli export rispettano i filtri e i permessi del ruolo corrente.
- La Milestone 14 e' stata chiusa il 2026-06-16 con hardening e deploy produzione: lint, TypeScript, build locale e build Vercel puliti; controllo bundle senza segreti server-side; smoke test locale non invasivi; test RLS read-only in transazione con rollback su manager/ruolo limitato dell’epoca/anonimo; deploy Vercel Production `dpl_9nJLftFTXK4fHQkFVGTGgZdcAnMu` pronto e alias attivo su `https://archivio-segreteria.segidio.org`.
- Esiste `PIANO_DI_LAVORO.md`, creato a partire dai tre transcript vocali presenti nella root.
- Esiste `.env.example` con le variabili Supabase previste.
- Esiste `.env.local` locale con valori reali Supabase, ma e' gitignored e non va stampato o committato.
- Il progetto Vercel `giovaniperlapaces-projects/segreteria-segidio` e' linkato localmente in `.vercel/project.json` (gitignored).
- Il dominio di produzione e' `https://archivio-segreteria.segidio.org`.
- Il dominio custom serve la versione aggiornata con `/login`, `/auth/callback`, `/dashboard` e API magic link.
- L'unica repository ufficiale e' la repository pubblica `https://github.com/giovaniperlapace/segreteria-segidio`; il progetto Vercel e' collegato a questa repository sul branch Production `main` e i push attivano il deploy automatico.
- Le variabili Supabase sono state impostate su Vercel in Production, Development e Preview.
- Esiste la prima migration MVP in `supabase/migrations/20260602163000_initial_mvp_schema.sql`.
- La migration MVP e' stata applicata in modo persistente al database self-hosted.
- Esistono client Supabase browser, server e service-role separati.
- Il login attuale usa password o Google. Le indicazioni storiche sui magic link sono superate.
- Il primo profilo manager e' `segreteriagenerale@santegidio.org`.

File di contesto da leggere all'inizio di una sessione:

1. `AGENTS.md`
2. `PIANO_DI_LAVORO.md`, se ancora presente
3. I tre file `.txt` solo se serve ricostruire l'origine dei requisiti

## Visione sintetica dell'app

Segreteria Segidio e' una web app per gestire:

- contatti/invitati;
- gruppi e categorie flessibili;
- riferimenti interni dell'organizzazione;
- eventi;
- liste invitati per evento;
- inviti, risposte e partecipazioni;
- dashboard operative;
- storico modifiche;
- stampe/export;
- controlli su dati mancanti e possibili dimenticanze.

Il problema principale da risolvere e' ridurre lavoro manuale e liste cartacee: oggi gli invitati vengono spesso selezionati uno per uno, verificati con gli autorizzatori e aggiornati manualmente.

## Stack previsto

- Next.js 16 App Router
- React 19
- TypeScript
- Tailwind CSS 4
- Supabase
- Supabase self-hosted/gestito su VM Hetzner tramite Coolify
- Deploy Vercel
- Repository ufficiale: `https://github.com/giovaniperlapace/segreteria-segidio`
- Supabase URL previsto: `https://supabase-segreteria.stefano-orlando.it`
- Coolify URL: `https://coolify.stefano-orlando.it/`

## MVP da tenere come bussola

L'MVP deve restare realistico e non inglobare subito tutte le funzioni avanzate.

Include:

- autenticazione;
- ruoli Manager e Autorizzatore;
- schema database iniziale;
- contatti con gruppi e riferimenti;
- stato contatto attivo/non attivo;
- eventi semplici;
- selezione invitati con filtri base;
- lista invitati per evento;
- gestione manuale stato invito/risposta;
- dashboard base;
- viste dati mancanti;
- export/stampe semplici;
- audit minimo delle modifiche.

Post-MVP:

- invio email robusto con batch, retry e logging;
- risposta automatica via link pubblico;
- lettura periodica della casella inviti per evidenziare risposte email non arrivate dal link pubblico;
- template email avanzati e allegati;
- validazione delle liste da parte degli autorizzatori;
- segmenti evento;
- QR code e check-in;
- alert su contatti importanti;
- deduplica;
- storico avanzato persona/carica/istituzione;
- import Excel/CSV;
- reportistica avanzata.

## Eventi compositi — 2026-09-07

- Creazione/modifica evento: `parts` contiene fino a cinque parti con ID stabile e nome; `[]` mantiene il comportamento degli eventi semplici.
- Inviti: `part_responses` conserva solo le parti invitate, ciascuna con risposta e delegato facoltativo. La selezione è disponibile nell'aggiunta singola, nella costruzione lista e nella conversione delle proposte approvate; dalla scheda invito si modificano selezione e risposte.
- Il link pubblico mostra solo le parti invitate. Il salvataggio tramite RPC valida il token e aggiorna risposte, storico e uso del token nella stessa transazione. I delegati restano esclusivamente nell'invito e nello storico.
- Il riepilogo generale conta gli inviti attesi ad almeno una parte; i conteggi per parte includono i delegati. Email, storico, filtri ed export riportano le parti. La risposta massiva e l'undo legacy sono disabilitati per i compositi, per non sovrascrivere risposte distinte.
- Le parti già incluse in inviti non possono essere rimosse; un evento semplice già dotato di inviti non può essere convertito in composito. Una nuova parte aggiunta dopo la creazione degli inviti va selezionata esplicitamente negli inviti esistenti.
- Migration additiva `20260907120000_composite_events.sql` verificata su database temporaneo separato e applicata al Supabase condiviso. Collaudo utente su localhost completato e rilascio su `main` autorizzato; localhost usa lo stesso database della produzione.
- Test: `node scripts/tests/composite-events.mjs`; `scripts/tests/composite-events.sql` va eseguito esclusivamente su database isolato con schema applicativo aggiornato, termina con rollback.

## Prossimo lavoro consigliato

La prossima sessione dovrebbe collaudare Milestone 15 + Milestone 16 con un evento di prova o controllato:

1. verificare `git status` e rivedere `PIANO_DI_LAVORO.md`;
2. controllare e adattare il template base da `/dashboard/email-templates`;
3. preparare un batch da una scheda evento con pochi destinatari controllati e allegato piccolo;
4. inviare un solo blocco, verificando log, stato invito, link pubblico nella mail e retry su eventuali errori;
5. registrare una risposta dal link pubblico, verificando risposta corrente, origine `Ricevuta dal partecipante`, storico e notifica email ai manager;
6. modificare poi la stessa risposta da admin, verificando che l'ultimo valore faccia fede e che lo storico conservi entrambe le righe;
7. evitare email di prova a `segreteriagenerale@santegidio.org`: usare indirizzi controllati.

Restano inoltre da rivedere i valori paese legacy non normalizzati (`UE`, `SMOM`, `OLP`, `ONU`, `Jugoslavia`, `Polisario`) e le decisioni GDPR/data retention.

## Regole operative importanti

- Prima di modificare file, capire lo stato del progetto con `pwd`, `rg --files` e, se Git esiste, `git status`.
- Non revertire modifiche dell'utente.
- Non fare scaffolding, migration o deploy se la richiesta e' solo di analisi.
- Non introdurre funzionalita' fuori milestone.
- Non committare automaticamente se l'utente non lo chiede.
- Non committare segreti o file `.env`.
- Usare `.env.example` per documentare variabili.
- Tenere i diff piccoli e leggibili.
- Dopo modifiche applicative eseguire controlli adeguati: TypeScript, lint, build, test.
- Prima di applicare migration, mostrarle o rivederle con attenzione.
- Quando una migration `.sql` e' necessaria per il lavoro richiesto e non e' distruttiva, applicarla senza attendere un ulteriore ok esplicito dopo averla rivista.
- Non applicare migration distruttive senza conferma esplicita.
- Non toccare produzione per operazioni distruttive, deploy o modifiche fuori scope senza conferma esplicita.
- Distinguere sempre locale, preview/staging e produzione.

## Sicurezza e Supabase

- Usare Supabase Auth.
- Creare profili applicativi collegati agli utenti auth.
- Ruoli applicativi `manager` e `authorizer`.
- Abilitare RLS sulle tabelle sensibili.
- Il manager puo' vedere e gestire tutto.
- Le proposte assegnate al profilo determinano l’accesso dell’autorizzatore. Controllare account, evento e proposta anche lato database.
- Proteggere pagine, server actions e API routes lato server.
- La service role key deve stare solo lato server.
- Verificare le policy RLS con utenti diversi.
- Considerare GDPR, minimizzazione dei dati, storico modifiche e accessi ai dati personali.

## Modello dati concettuale

Le tabelle da considerare, partendo dal piano:

- `profiles`
- `contacts`
- `contact_versions`
- `groups`
- `contact_groups`
- `internal_references`
- `contact_references`
- `events`
- `event_invitations`
- `audit_logs`

Da prevedere per il post-MVP:

- `organizations`
- `positions`
- `event_segments`
- `invitation_proposals`
- `invitation_responses`
- `email_templates`
- `email_logs`
- `checkins`
- `attachments`

Scelta progettuale da non dimenticare: nel MVP si puo' tenere `contacts` come record corrente con storico minimo; la separazione piu' raffinata tra persona fisica, carica e istituzione va progettata senza bloccare lo sviluppo iniziale.

Migration MVP creata:

- `supabase/migrations/20260602163000_initial_mvp_schema.sql`
- `supabase/migrations/20260604120000_auth_profiles_hardening.sql`
- `supabase/migrations/20260604180000_manager_user_administration.sql`
- `supabase/migrations/20260605100000_split_profile_names.sql`
- `supabase/migrations/20260605120000_contact_language_settings.sql`
- `supabase/migrations/20260605130000_legacy_access_import_upsert.sql`
- `supabase/migrations/20260606120000_real_access_import_fields.sql`
- `supabase/migrations/20260606150000_contact_history_audit_actor.sql`
- `supabase/migrations/20260606170000_events_legacy_history.sql`
- `supabase/migrations/20260607120000_invitation_proposals_and_bulk_selection.sql`
- `supabase/migrations/20260607160000_manager_proposal_override.sql`
- `supabase/migrations/20260608120000_export_contact_position.sql`
- `supabase/migrations/20260613100000_contact_position_copy_mode.sql`
- `supabase/migrations/20260613113000_missing_required_email_2.sql`
- `supabase/migrations/20260613150000_dashboard_performance_rpc.sql`
- `supabase/migrations/20260613170000_multi_reference_contact_filter.sql`
- `supabase/migrations/20260613190000_manual_invitation_responses.sql`
- `supabase/migrations/20260613203000_invitation_companions.sql`
- `supabase/migrations/20260616160000_email_templates_batches.sql`
- `supabase/migrations/20260617100000_public_invitation_responses.sql`
- `supabase/migrations/20260903233000_email_templates_soft_delete.sql`
- `supabase/migrations/20260904100000_public_invitation_delegates.sql`
- `supabase/migrations/20260905100000_delegate_role_and_admin_entry.sql`
- `supabase/migrations/20260905120000_email_batch_recipient_targets.sql`
- `supabase/migrations/20261217220000_invitation_authorizers.sql` assegna le proposte ai profili.
- `supabase/migrations/20261217230000_authorizer_proposal_dashboard.sql` rimuove i collegamenti tra referenti e utenti, limita le schede alle proposte ricevute e salva le scelte in una transazione.

Include:

- enum applicativi per ruoli, stati contatto, priorita', eventi, inviti, risposte e presenze;
- tabelle `profiles`, `internal_references`, `groups`, `contacts`, `contact_groups`, `contact_references`, `events`, `event_invitations`, `contact_versions`, `audit_logs`;
- vista `contacts_missing_required_data`;
- trigger `updated_at`, storico contatti e audit log;
- helper RLS `is_manager`, `can_access_contact`, `can_access_event`. La funzione storica `current_internal_reference_id` restituisce sempre `NULL`.
- policy RLS per manager e autorizzatori.
- tabella impostazioni `contact_languages` per alimentare il selettore lingua;
- indice unico pieno su `contacts.legacy_access_id` per import idempotenti via PostgREST.
- funzioni trigger aggiornate per attribuire autore a versioni contatto e audit anche nelle scritture server-side con service role.
- campi legacy eventi e storico inviti, flag operativo per-evento e indici per import idempotente.
- tabella `invitation_proposals`, stati pending/approved/excluded, audit e policy RLS per manager e autorizzatore assegnato.
- override controllato per consentire al manager di registrare decisioni sulle proposte ricevute verbalmente o via email.
- funzioni RPC e indici per dashboard, ricerca contatti paginata e selezione candidati evento su dataset reale.
- funzioni per esportare carica/istituzione da un contatto a un nuovo record, con modalita' trasferimento o copia.
- `email_2` incluso tra i campi richiesti/monitorati per i dati mancanti.
- metadati manuali di stato/risposta sugli inviti, nota risposta, attribuzione audit e funzione di conteggio completa per evento.
- accompagnatori per risposta singola, con conteggio partecipanti derivato da invitato piu' accompagnatori.
- template email, batch invio evento, allegati conservati per batch, log consegne e retry manuale a blocchi.
- token pubblici hashati per risposte invito, pagina pubblica `/risposta/[token]`, origine corrente della risposta e storico `invitation_responses`.
- soft-delete dei template email, che li esclude dalla gestione e dai nuovi invii senza perdere i riferimenti nei batch e nei log storici.
- dati evento-specifici del delegato (`delegate_first_name`, `delegate_last_name`, `delegate_email`) sull'invito corrente e nello storico risposte, senza inserimento nella tabella `contacts`.
- ruolo/carica facoltativo del delegato (`delegate_role`) e inserimento della delega dalla scheda invito manager.
- destinatari email estesi a tutti i partecipanti (delegati inclusi) o a tutti gli invitati senza distinzione di risposta.
- link pubblico di risposta omesso automaticamente dalle nuove email indirizzate a chi ha gia' confermato la propria partecipazione o quella di un delegato.

Le migration sono state applicate con `psql` nel container `supabase-db-c13y7vgiy5k5gbs9r9edpgeu`. Dopo l'applicazione sono state verificate le tabelle core, RLS attiva sulle tabelle sensibili, nessuna foreign key senza indice e smoke test senza lasciare dati fittizi.

## Import Access completato

La Milestone 7 e' stata corretta il 2026-06-05: `old_software/Segreteria2.mdb` e' solo il database interfaccia e non va usato come fonte dati. Il primo import da `EXPO2000` e' stato eliminato dalle tabelle operative. La fonte corretta e' `old_software/DbSegreteria2.mdb`, tabella principale `Persone`, importata tramite:

```bash
python3 scripts/export_legacy_access_contacts.py --mdb old_software/DbSegreteria2.mdb --out old_software/export
python3 scripts/import_legacy_access_contacts.py --apply --allow-insecure-tls
```

Risultato persistente sul database self-hosted:

- 12.956 contatti con `legacy_access_id = Persone.IdPersona` valorizzato e univoco;
- 4.104 contatti attivi e 8.852 contatti non attivi (`contacts.status = 'standby'`, etichetta UI "Non attivo");
- 54 gruppi derivati da `Gruppi`;
- 12.946 relazioni `contact_groups` derivate da `Persone.IdGruppo`;
- 297 riferimenti interni normalizzati derivati da `Persone.Contatti`;
- 13.439 relazioni `contact_references`.
- i riferimenti legacy composti con virgola sono stati splittati in referenti atomici; i punti interrogativi nei nomi riferimento sono stati rimossi (`Vincenzo?` -> `Vincenzo`).

I riferimenti interni hanno `first_name` e `last_name` separati, con `full_name` mantenuto sincronizzato. La pagina `/dashboard/references` mostra una tabella di consultazione; cliccando una riga si apre la scheda modificabile con i contatti associati. La scheda non prevede la creazione o il collegamento di utenti.

Le pagine che leggono molti record usano fetch paginato per evitare il limite PostgREST di 1000 righe per query.

Contatti e riferimenti interni supportano eliminazione operativa tramite soft delete (`deleted_at`, `deleted_by_profile_id`): spariscono da liste e selettori, ma restano nel database per storico/audit. Non esiste una funzione UI di riattivazione.

`Persone.Attivo = S` viene importato come attivo; `N`/`n` viene importato come `standby` e mostrato nell'app come "Non attivo".

Lingue e paesi legacy sono stati normalizzati solo per alias certi verso le opzioni UI. Valori non-paese o ambigui conservati per revisione post-import: `UE`, `SMOM`, `OLP`, `ONU`, `Jugoslavia`, `Polisario`.

## Import eventi Access completato

La Milestone 9 e' stata completata il 2026-06-06 usando `old_software/DbSegreteria2.mdb`:

```bash
python3 scripts/import_legacy_access_events.py --apply --allow-insecure-tls --recover-missing-emails
```

Risultato persistente sul database self-hosted:

- 484 eventi importati da `Eventi`;
- 181.588 inviti storici validi importati da `PersoneInviti`;
- risposte normalizzate: 156.191 senza risposta, 15.786 partecipazioni dichiarate, 9.492 rifiuti e 119 risposte forse;
- presenze normalizzate: 435 presenti, 25 assenti e 181.128 non verificate;
- 88 indirizzi email mancanti recuperati in modo conservativo da `SpedizioniEmail`;
- righe orfane o incomplete scartate senza creare record fittizi;
- nessun vecchio valore `Flag` Access importato.

Il nuovo flag `event_invitations.attention_flag`, con nota opzionale, e' relativo esclusivamente al contatto dentro lo specifico evento. Gli eventi e gli inviti possono essere consultati e modificati da `/dashboard/events`; ogni contatto mostra lo storico recente degli eventi nel proprio popup.

## Autenticazione e provisioning utenti

- Il ruolo è assegnato dal manager. L’accesso avviene con password o Google secondo la modalità dell’account.
- Solo i profili attivi possono accedere.
- Quando si fanno prove operative del login/magic link, non inviare mail di prova a `segreteriagenerale@santegidio.org`: usare `steorlando@gmail.com`.
- Per la gestione degli accessi e dei link di attivazione consultare `README.md`.
- `/auth/callback` completa l’accesso tramite Google.
- `/dashboard` e' protetta lato proxy e lato server.
- Manager e autorizzatori vedono le funzioni del proprio ruolo.
- I manager gestiscono utenti autorizzati, ruoli e disattivazioni da `/dashboard/users`.
- L'ultimo manager attivo non puo' essere disattivato o declassato.
- Per aggiungere o aggiornare un utente autorizzato:

```bash
npm run user:provision -- email@example.org manager Nome Cognome
npm run user:provision -- email@example.org authorizer Nome Cognome
```

- Il comando crea, se necessario, l'utente Supabase Auth e fa upsert del profilo applicativo.
- Per i link di attivazione, gli invii e l’archiviazione consultare `README.md` e `POSTMARK.md`.
- `APP_URL` definisce l'origine dei magic link: in Production deve essere `https://archivio-segreteria.segidio.org`, in Development `http://localhost:3000`.
- In Preview `APP_URL` deve restare assente, cosi' ogni deployment usa automaticamente la propria origine Vercel.

## Vercel env vars

Quando si aggiornano variabili Vercel, preferire il flusso CLI non interattivo.

Account/scope attuale:

- account CLI: `giovaniperlapace`
- scope Vercel: `giovaniperlapaces-projects`
- progetto: `segreteria-segidio`

Prima confermare account/scope e link progetto:

```bash
npx vercel whoami
npx vercel project ls --scope giovaniperlapaces-projects
npx vercel link --yes --project segreteria-segidio --scope giovaniperlapaces-projects
```

Tenere i segreti in variabili shell e non stamparli. Usare `--value`, `--force`, `--yes`:

```bash
scope=giovaniperlapaces-projects
npx vercel env add NEXT_PUBLIC_SUPABASE_URL production --value "$url" --force --yes --scope "$scope"
npx vercel env add SUPABASE_URL production --value "$url" --force --yes --scope "$scope"
npx vercel env add NEXT_PUBLIC_SUPABASE_ANON_KEY production --value "$anon_key" --force --yes --scope "$scope"
npx vercel env add SUPABASE_ANON_KEY production --value "$anon_key" --force --yes --scope "$scope"
npx vercel env add SUPABASE_SERVICE_ROLE_KEY production --value "$service_key" --force --yes --scope "$scope"
npx vercel env add APP_URL production --value "https://archivio-segreteria.segidio.org" --force --yes --scope "$scope"
```

Ripetere per `development`. Per `preview`, Vercel puo' chiedere il branch anche con `--value`. In questa repo il metodo non interattivo che ha funzionato e':

```bash
npx vercel env add NEXT_PUBLIC_SUPABASE_URL preview "" --value "$url" --force --yes --scope "$scope"
```

L'argomento branch vuoto (`""`) applica la variabile a tutti i branch Preview.

Prima di deploy da sorgente locale, creare `.vercelignore` se manca:

```gitignore
.env
.env.*
```

## Credenziali e accessi

Supabase di questo progetto:

- URL: `https://supabase-segreteria.stefano-orlando.it`
- Coolify project/container suffix: `c13y7vgiy5k5gbs9r9edpgeu`
- container Kong: `supabase-kong-c13y7vgiy5k5gbs9r9edpgeu`

Per recuperare le chiavi self-hosted Supabase, usare SSH/Docker sul server Hetzner e leggere `ANON_KEY` e `SERVICE_KEY` dal container Kong. Non stamparle in chat.

Il file Coolify API locale previsto e' `/Users/stefanolaptop/.config/coolify/codex.env`; al momento della Milestone 2 il token API ha risposto `401`, mentre SSH root verso `178.105.59.79` funzionava.

Se servono dati Supabase, database o Coolify, cercarli tramite Coolify/SSH solo se l'accesso e' disponibile e solo quando la milestone lo richiede.

Se non si riesce ad accedere, non inventare credenziali o workaround. Dire chiaramente cosa manca:

- token GitHub;
- login Coolify;
- API token Coolify;
- Supabase access token;
- database password;
- connection string;
- service role key;
- anon key;
- project ref;
- variabili d'ambiente gia' configurate;
- permessi mancanti.

## Decisioni aperte da ricordare

- Provider email.
- Gestione allegati.
- Lettura inbox inviti: Gmail API o IMAP, frequenza controllo, codice invito e retention messaggi.
- Campi contatto obbligatori.
- Separazione persona/carica/istituzione.
- Livello di storico nel MVP.
- Import dati iniziali.
- Formato export/stampe.
- Ambiente staging.
- Policy GDPR/data retention.
- Segmenti evento nel MVP o post-MVP.

## Criterio di qualita'

Ogni blocco deve lasciare il progetto piu' chiaro di prima: scope piccolo, controlli eseguiti, nessun segreto, permessi ragionati, e una spiegazione sintetica di cosa e' cambiato e cosa resta da fare.

## Origine pubblica dei link email

- `PUBLIC_APP_URL` definisce il dominio raggiungibile dai destinatari degli inviti, anche quando il manager opera da localhost. Valore previsto: `https://archivio-segreteria.segidio.org`.
- `APP_URL` resta separato per il login locale. La generazione dei link evento sostituisce automaticamente le origini localhost/loopback con il dominio pubblico, anche nei retry di email non ancora inviate.
- Le email già consegnate con localhost non possono essere cambiate: il percorso e il token funzionano sul dominio pubblico; occorre comunicarne il link corretto o reinviare su richiesta esplicita.

## Accompagnatori per parte — 2026-10-05

- Le risposte `attending` in `part_responses` supportano `companionCount` (0–20) e `companionNames` facoltativo (massimo 2000 caratteri), sia nel modulo manager sia nel link pubblico.
- Ogni parte conserva i propri accompagnatori. Le altre risposte e gli inviti non confermati li azzerano; lo storico conserva gli snapshot precedenti.
- `event_part_counts` include gli accompagnatori nei partecipanti della singola parte. Il riepilogo generale mantiene il conteggio degli inviti attesi ad almeno una parte. Gli export indicano accompagnatori e totali per parte, senza deduplicazioni arbitrarie tra parti.
- Migration `20261005120000_part_companions.sql` applicata al database condiviso dopo verifica su database isolato, con test storico, conteggi, validazione e RLS. Commit, push e deploy su produzione autorizzati il 2026-10-05.

## Integrazione Postmark — 2026-10-09

- Implementata sostituzione SMTP Gmail con API HTTP Postmark: server dedicato `21096792`, `outbound` per magic link/notifiche e `broadcast` per inviti.
- Mittente/Reply-To `segreteriagenerale@santegidio.org`; DKIM e Return-Path del dominio già verificati. Tracking disattivato, disiscrizione broadcast gestita da Postmark.
- Nuovi log per singolo indirizzo, claim condizionali, risultati parziali, suppression senza retry, pausa su rate limit e blocco dei reinvii con esito incerto. Allegati: massimo 6 MiB complessivi.
- `/auth/callback` richiede conferma POST per proteggere il token dagli scanner.
- Configurazione e procedura di verifica/riconciliazione: `POSTMARK.md`. Variabili documentate in `.env.example`; nessuna migration necessaria.
- Commit, push e deploy autorizzati dall’utente il 2026-10-09. Verificare il deployment Production del commit rilasciato e il dominio pubblico prima di considerare concluso il rilascio.

## Copia Posta inviata e riscontri — 2026-10-22

- Implementata archiviazione delle comunicazioni evento tramite IMAP Gmail nella cartella `\Sent`, usando il MIME originale Postmark con data e allegati; nessun invio SMTP. Magic link e notifiche transazionali esclusi.
- Coda atomica al salvataggio dell'accettazione, snapshot persistente, lease e riconciliazione Message-ID; errori di archivio non rendono reinviabile l'email.
- Aggiunti esiti di consegna persistenti, webhook autenticato e recupero della singola copia dalla finestra `Vedi testo`, riservato ai manager.
- Migration additiva `20261022120000_email_sent_archive.sql` verificata su database isolato e applicata al database condiviso. Recupero reale del log 1972 verificato in Posta inviata con MIME/allegato originale, una sola copia e riscontro di consegna. Nessuna email reinviata.
- Rilascio in produzione autorizzato il 22 ottobre: configurazione Vercel Production, webhook Postmark broadcast e timer permanente Hetzner `segidio-email-archive.timer` ogni cinque minuti. Il worker automatico esclude i recuperi storici, affidati al job dedicato. Configurazione e utility in `POSTMARK.md`.
- Recupero storico autorizzato il 22 ottobre: 197 copie complete verificate (122 comunicazioni e 75 notifiche); 97 comunicazioni restano accodate per rispettare i 500 MB/giorno IMAP Gmail. Timer temporaneo Hetzner `segidio-archive-backfill.timer`, prossima esecuzione 23 ottobre ore 14:00 Roma; report e stato corrente in `POSTMARK.md` e `/root/segidio-backfill-20261022/report.json`. Nessun rilascio dell'app implicito in questa operazione.
- Postmark tronca i MIME a 512 KiB: il worker ora rifiuta sorgenti incompleti e recupera corpi verificati e allegati originali del batch con nomi/dimensioni coerenti. Le copie ricostruite hanno Message-ID di archivio e intestazioni esplicite; test reali SHA-256 sugli allegati letti da Gmail superati.
