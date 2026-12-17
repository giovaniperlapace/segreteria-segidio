# Piano di lavoro - Segreteria Segidio

> Dal 17 dicembre 2026 i ruoli applicativi sono **Manager** e **Autorizzatore**. Il **referente** è un dato della rubrica associato ai contatti e non ha un account applicativo. Questa decisione sostituisce le precedenti indicazioni sui ruoli.

## 1. Premessa e metodo di lavoro

Questa prima fase serve a trasformare le trascrizioni vocali in una direzione di sviluppo ordinata. L'applicazione dovra' sostituire un sistema oggi molto manuale, quindi il metodo migliore e' procedere per milestone piccole, verificabili e reversibili, evitando di costruire subito tutte le funzioni avanzate.

Regole di lavoro consigliate con Codex:

- lavorare sempre per blocchi brevi, con obiettivo, output atteso e criteri di accettazione chiari;
- non fare grandi modifiche non richieste e non introdurre refactor estesi fuori scope;
- mantenere sincronizzazione costante con GitHub quando la repository sara' inizializzata;
- fare commit frequenti, descrittivi e legati a una singola milestone;
- verificare `git status` prima e dopo ogni blocco di lavoro;
- produrre diff leggibili, evitando cambiamenti mescolati tra loro;
- controllare sempre le migration prima di applicarle;
- applicare le migration `.sql` necessarie e non distruttive senza attendere un ulteriore ok esplicito dopo review;
- non applicare migration distruttive senza conferma esplicita;
- non toccare produzione per operazioni distruttive, deploy o modifiche fuori scope senza conferma;
- distinguere ambiente locale, staging/preview e produzione;
- non committare segreti, chiavi Supabase, password database o token;
- usare `.env.example` per documentare le variabili necessarie;
- validare TypeScript, lint, build e test dopo ogni milestone significativa;
- documentare ogni decisione tecnica rilevante;
- chiedere chiarimenti quando servono credenziali o decisioni di prodotto;
- preferire implementazioni semplici ma solide;
- mantenere guardrails su privacy, sicurezza, ruoli e accesso ai dati.

Le Milestone 1-14 sono completate. L'MVP e' gia' in produzione su `https://archivio-segreteria.segidio.org` ed e' usato operativamente per gestire i contatti; i blocchi successivi sono post-MVP e vanno introdotti con particolare attenzione a compatibilita', rollback e continuita' del flusso manuale esistente.

## 2. Sintesi della visione dell'app

Segreteria Segidio e' una web app per gestire eventi, contatti istituzionali, inviti, risposte e liste operative. L'obiettivo e' ridurre il lavoro manuale oggi necessario per selezionare invitati, verificare liste con gli autorizzatori, inviare comunicazioni, registrare risposte e ricostruire lo storico di partecipazioni e modifiche.

La visione centrale e' avere un archivio contatti interrogabile in modo flessibile: per gruppo, per riferimento interno, per evento passato, per stato di invito, per risposta, per partecipazione effettiva e per dati mancanti. L'app deve permettere al manager di creare eventi, generare liste di invitati tramite filtri combinati, gestire inviti e risposte, produrre stampe/export e mantenere lo storico dei contatti.

Nel tempo l'app dovra' supportare email con link di risposta, workflow di conferma da parte degli autorizzatori, segmenti di evento, QR code/check-in, alert intelligenti e reportistica piu' avanzata.

## 3. Glossario dei concetti

- **Contatto/invitato**: persona o contatto istituzionale presente nell'archivio e potenzialmente invitabile a uno o piu' eventi.
- **Persona fisica**: individuo reale, con nome, cognome, recapiti personali o professionali e storico dei ruoli ricoperti.
- **Carica**: ruolo istituzionale o organizzativo, per esempio "Ministro dell'Istruzione"; puo' cambiare persona mantenendo parte dei dati dell'ufficio.
- **Istituzione**: ente, ambasciata, ufficio, organizzazione o struttura collegata a una persona o carica.
- **Gruppo/categoria**: classificazione flessibile dei contatti, per esempio ambasciatori, persone religiose, persone politiche, ambasciate.
- **Referente interno** è una persona della rubrica dei referenti, associabile a uno o più contatti. La scheda non ha un account né permessi applicativi.
- **Autorizzatore** è il ruolo applicativo che dal 17 dicembre 2026 identifica chi valuta le proposte di invito assegnate al proprio account. Può consultare le schede corrispondenti in sola lettura.
- **Manager**: utente amministrativo/operativo che vede tutto, crea eventi, gestisce contatti, liste, inviti, risposte, dashboard e storico.
- **Evento**: iniziativa a cui invitare contatti, con titolo, data, luogo, stato e lista invitati.
- **Segmento evento**: parte distinta di un evento, per esempio liturgia, ricevimento o liturgia + ricevimento.
- **Invito**: associazione tra evento e contatto, con stato di selezione, invio, risposta e partecipazione.
- **Flag invito**: attenzione operativa relativa a uno specifico contatto dentro uno specifico evento; non e' una proprieta' permanente del contatto.
- **Proposta di invito** è la richiesta del manager a un autorizzatore di decidere se invitare una persona a un evento.
- **Risposta**: esito comunicato dall'invitato: partecipo, non partecipo, forse o altra opzione da definire.
- **Partecipazione/check-in**: conferma dell'effettiva presenza all'evento o a un segmento.
- **Non attivo**: stato di contatto non operativo, non mostrato normalmente tra i potenziali invitati.
- **Storico/versione**: registrazione delle modifiche nel tempo per sapere cosa e' cambiato, quando e da chi.

## 4. MVP proposto

L'MVP deve coprire il lavoro operativo minimo senza inglobare subito le funzioni piu' complesse. La priorita' e' costruire un archivio contatti affidabile, creare eventi, selezionare invitati con filtri utili e gestire manualmente inviti e risposte.

Scope MVP consigliato:

- autenticazione con Supabase Auth;
- ruoli applicativi Manager e Autorizzatore;
- interfaccia riservata ai manager per creare e disattivare utenti e assegnare i ruoli;
- schema database iniziale con contatti, gruppi, riferimenti, eventi, inviti e audit minimo;
- gestione contatti con campi principali: nome, cognome, email, telefono, indirizzo, carica, istituzione, nazione, lingua, note, stato attivo/non attivo, priorita', dati mancanti;
- associazione molti-a-molti tra contatti e gruppi;
- associazione molti-a-molti tra contatti e riferimenti interni;
- viste separate per contatti attivi, contatti non attivi e contatti con dati mancanti;
- CRUD gruppi/categorie, con rinomina e disattivazione logica;
- CRUD riferimenti interni;
- CRUD eventi semplici, senza segmenti obbligatori;
- creazione lista invitati per evento con filtri base: gruppo, riferimento, stato contatto, priorita', dati mancanti;
- filtro per evento passato, stato risposta passato e partecipazione passata;
- gestione manuale stato invito/risposta: da invitare, invitato, partecipera', non partecipera', forse, nessuna risposta;
- storico importato degli inviti e delle presenze Access, cosi' ogni contatto mostri a quali eventi passati e' stato invitato e a quali ha partecipato;
- registrazione manuale del proponente/riferimento che ha suggerito l'invito;
- dashboard base per eventi futuri/attivi e conteggi risposte;
- export/stampa semplice di liste contatti e liste evento;
- audit minimo delle modifiche principali: chi, quando, tabella, record, tipo modifica.

Non entra nell'MVP:

- invio email robusto in produzione con batch/retry;
- link pubblico automatico per le risposte;
- allegati email;
- validazione delle liste da parte degli autorizzatori, introdotta nella Milestone 10;
- segmenti evento complessi;
- QR code e check-in;
- alert intelligenti;
- deduplica avanzata;
- modellazione completa persona/carica/istituzione.

## 5. Funzionalita' post-MVP

Le funzioni successive vanno introdotte dopo avere validato l'MVP con dati reali e flussi manuali.

- **Risposta automatica via link email**: pulsanti sicuri per registrare partecipo/non partecipo/forse o scelta segmento.
- **Invio email robusto**: provider da scegliere, invio a batch, code, retry, logging, gestione errori e reinvio.
- **Template email avanzati**: variabili, formule personalizzate, versioni dei template, anteprima e test.
- **Allegati**: gestione file associati a inviti o eventi.
- **Approvazione delle proposte**. Il manager seleziona i nominativi e gli autorizzatori. Ogni autorizzatore valuta le proposte ricevute per evento.
- **Segmenti evento**: liturgia, ricevimento, combinazioni e risposte per segmento.
- **QR code e check-in**: carta d'ingresso, scansione, registrazione presenza e report presenze.
- **Alert contatti importanti**: avvisi su persone invitate spesso o considerate prioritarie ma escluse da un nuovo evento.
- **Deduplica**: rilevamento contatti simili per email, nome, istituzione, carica o telefono.
- **Storico avanzato persona/carica/istituzione**: separazione piu' precisa tra individuo, ruolo e ufficio.
- **Reportistica avanzata**: analisi per gruppo, riferimento, evento, trend risposte e partecipazioni.
- **Import Excel/CSV**: import guidato con validazione, anteprima e deduplica.
- **Integrazione email/Gmail/provider**: da valutare in base al canale reale di invio e ricezione.
- **Notifiche**: promemoria su dati mancanti, risposte non arrivate, invii falliti o liste da validare.

## 6. Ipotesi di modello dati

Questa e' una bozza concettuale. Non contiene migration SQL e andra' raffinata prima della prima migration.

| Tabella | Scopo | Campi principali | Relazioni | Fase | Dubbi |
| --- | --- | --- | --- | --- | --- |
| `profiles` | Account applicativo | `id`, nome, cognome, email, ruolo, attivo | Supabase Auth con lo stesso UUID | MVP | Manager o Autorizzatore |
| `contacts` | Versione corrente del contatto/invitato | nome, cognome, email, telefono, indirizzo, carica, istituzione, nazione, lingua, note, stato, priorita' | gruppi, riferimenti, inviti | MVP | separazione persona/carica rimandata o parziale |
| `contact_versions` | Storico dati contatto | `contact_id`, snapshot dati, autore, data, motivo | molti a uno con contatti | MVP minimo | decidere granularita' storico |
| `organizations` | Enti, istituzioni, ambasciate, uffici | nome, tipo, indirizzo, paese, note | contatti e cariche | Post-MVP o MVP leggero | quanto normalizzare subito |
| `positions` | Cariche istituzionali ricorrenti | titolo, organizzazione, dati ufficio, attiva | contatti/persona | Post-MVP | utile per ministri e ruoli che cambiano persona |
| `groups` | Gruppi/categorie flessibili | nome, descrizione, attivo | contatti | MVP | prevedere merge/rinomina senza perdere storico |
| `contact_groups` | Associazione contatti-gruppi | `contact_id`, `group_id`, date, note | molti-a-molti | MVP | storico assegnazioni da confermare |
| `internal_references` | Rubrica dei referenti interni | nome, cognome, email, attivo | contatti tramite `contact_references` | MVP | indipendente dagli utenti |
| `contact_references` | Associazione contatti-riferimenti | `contact_id`, `reference_id`, ruolo, note | molti-a-molti | MVP | gestire riferimento principale? |
| `events` | Eventi | titolo, descrizione, date, orari, luogo, stato, note, id evento legacy | inviti, segmenti | MVP | definire stati definitivi |
| `event_segments` | Segmenti di evento | `event_id`, nome, data/ora, luogo | inviti/risposte/check-in | Post-MVP | forse introdurla presto per Festa della Comunita' |
| `event_invitations` | Lista invitati per evento e storico partecipazioni | `event_id`, `contact_id`, stato invito, stato risposta, presenza, flag operativo, proponente, note, campi essenziali per import storico Access | evento, contatto, risposta | MVP | il flag e' relativo all'invito/evento, non al contatto; lo storico Access da importare serve solo per eventi, invitati e partecipazioni |
| `invitation_proposals` | Proposte di invito | evento, contatto, `authorizer_profile_id`, decisione, note | una proposta per evento, contatto e autorizzatore | Milestone 10 | assegnazione indipendente dalla rubrica dei referenti |
| `invitation_responses` | Storico risposte | invito, risposta, canale, data, token, note | invito | Post-MVP; nel MVP lo stato corrente e i metadati manuali sono in `event_invitations` | valutare storico completo, canale e token pubblico |
| `email_templates` | Template inviti/comunicazioni | nome, oggetto, corpo, variabili, attivo | email log/eventi | Post-MVP | provider e editor da scegliere |
| `email_logs` | Log invii email | destinatario, invito, template, stato, errore, provider id | inviti | Post-MVP | necessario per batch/retry |
| `checkins` | Presenze e QR code | invito, segmento, data/ora, operatore, note | inviti/segmenti | Post-MVP | flusso ingresso da progettare |
| `attachments` | Allegati email/eventi | nome file, storage path, tipo, evento/template | eventi/email | Post-MVP | storage e permessi |
| `audit_logs` | Audit generale | tabella, record, azione, prima/dopo, autore, data | tutte le entita' | MVP minimo | evitare log troppo pesanti |

Per l'MVP si puo' tenere `contacts` come record corrente e `contact_versions`/`audit_logs` come storico. La separazione piena tra persona fisica, carica e istituzione va prevista nel design, ma puo' essere implementata con gradualita' per evitare sovraingegnerizzazione iniziale.

## 7. Sicurezza, permessi e RLS Supabase

La sicurezza deve essere progettata dall'inizio, perche' l'app gestisce dati personali, recapiti e informazioni istituzionali.

- usare Supabase Auth per autenticazione;
- creare una tabella `profiles` collegata agli utenti auth;
- gestire i ruoli applicativi `manager` e `authorizer`;
- abilitare Row Level Security sulle tabelle sensibili;
- il manager puo' leggere e modificare tutti i dati operativi;
- limitare l’autorizzatore alle proposte assegnate, con accesso in sola lettura alle schede delle persone proposte. Vietare accesso diretto alla rubrica, modifiche ed esportazioni;
- proteggere pagine e layout lato server, non solo lato client;
- proteggere server actions/API routes con controllo ruolo;
- consentire la gestione di utenti e ruoli solo ai manager, tramite operazioni server-side;
- impedire che un manager disattivi o declassi accidentalmente l'ultimo manager attivo;
- usare la service role key solo lato server e mai nel client;
- conservare segreti solo in variabili d'ambiente;
- non stampare segreti nei log;
- tracciare modifiche critiche con audit log;
- valutare log accessi per operazioni sensibili;
- prevedere principi GDPR: minimizzazione dati, diritto di rettifica, accesso controllato, retention da definire;
- distinguere dati pubblicabili/stampabili da dati interni;
- verificare le policy RLS con manager, autorizzatori diversi, profili disattivati e accessi anonimi.

## 8. Milestone operative

### Milestone 1 - Setup repository e progetto

- **Obiettivo**: inizializzare repository e progetto Next.js 16.
- **Scope**: Next.js App Router, React 19, TypeScript, Tailwind CSS 4, convenzioni cartelle, `.env.example`, `.gitignore`, `.vercelignore`.
- **Output atteso**: app avviabile localmente con struttura pulita.
- **Criteri di accettazione**: dev server funzionante, build base riuscita, repo Git inizializzata.
- **Verifiche tecniche**: `git status`, TypeScript, lint, build.
- **Rischi**: mismatch versioni Next/React/Tailwind.
- **Decisioni aperte**: nome definitivo app e convenzioni UI.

### Milestone 2 - Ambiente, Supabase e variabili

- **Obiettivo**: collegare app e Supabase senza modifiche dati rischiose.
- **Scope**: Supabase URL, anon key, service role lato server, ambienti locale/preview/produzione.
- **Output atteso**: connessione documentata e variabili configurate.
- **Criteri di accettazione**: client server e client browser configurati correttamente.
- **Verifiche tecniche**: controllo env, build senza segreti nel bundle, nessuna chiave service role client-side.
- **Rischi**: credenziali mancanti, progetto Supabase non accessibile.
- **Decisioni aperte**: staging separato o solo preview Vercel.

### Milestone 3 - Modellazione database MVP

- **Obiettivo**: creare schema dati iniziale.
- **Scope**: profiles, contacts, groups, contact_groups, internal_references, contact_references, events, event_invitations, audit minimo.
- **Output atteso**: migration controllate e applicabili.
- **Criteri di accettazione**: schema coerente, relazioni molti-a-molti funzionanti, vincoli principali.
- **Verifiche tecniche**: review migration, applicazione locale/staging, test query base.
- **Rischi**: normalizzazione insufficiente o eccessiva.
- **Decisioni aperte**: livello iniziale di separazione persona/carica/istituzione.

### Milestone 4 - Autenticazione, profili e ruoli

- **Stato**: completata il 2026-06-04.
- **Obiettivo**. Garantire accesso protetto a manager e autorizzatori.
- **Scope**: interfaccia `/login` con inserimento email e feedback di invio/errore; richiesta e invio magic link; callback e sessione; profili, ruoli e navigazione condizionata; provisioning iniziale del primo manager tramite comando amministrativo.
- **Output atteso**: il primo manager provisionato puo' usare l'interfaccia di login e accedere alla dashboard; gli utenti autenticati vedono viste coerenti al ruolo.
- **Criteri di accettazione**: la pagina di login e' utilizzabile su desktop e mobile; solo email autorizzate e attive possono richiedere il magic link; il primo manager completa login e callback; il manager vede tutto e l’autorizzatore vede solo le proposte ricevute.
- **Verifiche tecniche**: test manuale completo del primo login manager, inclusi richiesta magic link, ricezione email, callback, sessione, dashboard e logout; tentativo con email non autorizzata; test con utenti diversi; test RLS.
- **Rischi**: permessi troppo larghi.
- **Decisioni adottate**: magic link senza password; nessun selettore ruolo al login; accesso consentito solo a profili pre-autorizzati; provisioning utenti tramite comando amministrativo.
- **Stato produzione**: dominio operativo `https://archivio-segreteria.segidio.org`; `APP_URL` Production configurata sul dominio custom; repository pubblica ufficiale unica `giovaniperlapace/segreteria-segidio`, collegata a Vercel sul branch Production `main` con deploy automatico verificato.

### Milestone 5 - Gestione utenti e ruoli da interfaccia manager

- **Stato**: implementata e verificata tecnicamente il 2026-06-04; resta il collaudo operativo con la creazione e il primo login di utenti reali.
- **Obiettivo**: rendere autonoma e sicura l'amministrazione degli accessi applicativi dopo il provisioning iniziale.
- **Ambito**. I manager possono elencare, creare, invitare e disattivare gli utenti e assegnare il ruolo Manager o Autorizzatore.
- **Output atteso**: un manager puo' gestire gli utenti autorizzati senza usare il comando amministrativo, che resta disponibile come strumento di emergenza/bootstrap.
- **Criteri di accettazione**: il primo manager effettua il login tramite l'interfaccia realizzata nella Milestone 4 e accede alla gestione utenti; solo i manager accedono alla pagina e alle operazioni; un nuovo utente creato dal manager puo' ricevere il magic link e accedere con il ruolo assegnato; un utente disattivato non puo' richiedere nuovi magic link; non e' possibile rimuovere o disattivare l'ultimo manager attivo.
- **Verifiche tecniche**. Primo accesso di un secondo manager e di un autorizzatore, controlli lato server, cambio ruolo, disattivazione, permessi, audit e indipendenza dalla rubrica dei referenti.
- **Rischi**: escalation di privilegi, account duplicati, perdita dell'ultimo accesso manager, disallineamento tra profilo applicativo e utente Supabase Auth.
- **Decisioni adottate**. La disattivazione conserva il profilo. L’email resta allineata a Supabase Auth. La creazione di un account lascia invariata la rubrica dei referenti.
- **Evoluzione adottata**: nome e cognome dei profili sono salvati separatamente per consentire comunicazioni personalizzate usando soltanto il nome; `full_name` resta sincronizzato per compatibilita' con audit e codice storico.
- **Collaudo operativo residuo**: creare dall'interfaccia almeno un manager e un autorizzatore reali, quindi verificare il loro primo login e la visibilita' coerente al ruolo.

### Milestone 6 - CRUD contatti, gruppi e riferimenti

- **Obiettivo**: costruire l'archivio operativo.
- **Scope**: contatti, gruppi, riferimenti, associazioni, attivo/non attivo, dati mancanti.
- **Output atteso**: archivio filtrabile e modificabile.
- **Criteri di accettazione**: creazione/modifica contatto, associazione a piu' gruppi e riferimenti, filtri base.
- **Verifiche tecniche**: validazione form, permessi, responsive UI.
- **Rischi**: campi obbligatori non chiari.
- **Decisioni aperte**: elenco definitivo campi obbligatori e priorita'.

### Milestone 7 - Import contatti dal vecchio Access

- **Obiettivo**: portare nel nuovo archivio i dati reali di contatti, gruppi e referenti interni senza perdere relazioni utili.
- **Stato 2026-06-05**: completata sul database self-hosted.
- **Scope**: esportazione dal database dati reale `old_software/DbSegreteria2.mdb`, revisione CSV, import di contatti/invitati da `Persone`, gruppi da `Gruppi`, relazioni contatto-gruppo derivate da `Persone.IdGruppo`, referenti interni derivati da `Persone.Contatti` e relazioni contatto-referente.
- **Output atteso**: archivio popolato con i contatti legacy e relazioni verificabili nella nuova app.
- **Criteri di accettazione**: `contacts.legacy_access_id` valorizzato e univoco, conteggi coerenti con l'export, nessun dato operativo/evento importato come campo contatto, referenti interni creati da valori distinti di `Contatto`, relazioni preservate in `contact_references`.
- **Verifiche tecniche**: eseguire `scripts/export_legacy_access_contacts.py`, controllare CSV generati in `old_software/export/`, importare in transazione o con script idempotente, confrontare conteggi, testare filtri per gruppo e referente, verificare RLS manager/riferimento sui dati importati.
- **Esito import corretto**: il primo import da `Segreteria2.mdb`/`EXPO2000` era basato su una tabella evento non valida ed e' stato sostituito il 2026-06-05. Il database operativo e' stato ripopolato da `DbSegreteria2.mdb` con 12.956 contatti, 54 gruppi, 12.946 relazioni contatto-gruppo, 297 referenti interni e 13.439 relazioni contatto-referente. I valori `Persone.Contatti` con virgole sono stati splittati in referenti distinti; i punti interrogativi nei nomi referente sono stati rimossi; `Attivo = N/n` e' importato come stato interno `standby`, mostrato nell'app come "Non attivo". Lingue e paesi sono normalizzati solo per alias certi, con `UE`, `SMOM`, `OLP`, `ONU`, `Jugoslavia`, `Polisario` conservati per revisione.
- **Rischi**: duplicati storici, valori sporchi nei referenti, campi obbligatori mancanti, email/telefoni non normalizzati, import ripetuto accidentalmente.
- **Decisioni aperte**: trattamento contatti senza nome/cognome ma con recapito o istituzione, revisione manuale dei valori paese non normalizzati.
- **Evoluzione decisa per Milestone 9**: lo storico eventi/inviti Access va importato nel nuovo database almeno per sapere, su ogni contatto, a quali eventi passati e' stato invitato e a quali ha partecipato. I dati orfani o sporchi vanno scartati o parcheggiati nel modo piu' semplice purche' non compromettano il funzionamento dell'app.

### Milestone 8 - Storicizzazione minima e audit

- **Obiettivo**: non perdere modifiche importanti.
- **Stato 2026-06-06**: implementata e verificata tecnicamente.
- **Scope**: snapshot contatto o audit log su modifica, autore, data, prima/dopo.
- **Output atteso**: storico consultabile almeno dal manager.
- **Criteri di accettazione**: ogni modifica contatto registra chi/quando/cosa.
- **Verifiche tecniche**: test modifica e recupero storico.
- **Esito**: aggiunta pagina manager `/dashboard/audit` con versioni contatto e audit generale; aggiunto link storico dalla scheda contatto e card dashboard; aggiornata la funzione trigger per attribuire l'autore anche quando le scritture server-side usano la service role; migration applicata al database self-hosted con smoke test in transazione e rollback.
- **Rischi**: audit troppo pesante o incompleto.
- **Decisioni aperte**: possibilita' di ripristino versione precedente gia' in MVP o post-MVP.

### Milestone 9 - Eventi, storico inviti e import Access

- **Stato 2026-06-06**: completata e verificata.
- **Obiettivo**: creare e gestire eventi semplici e rendere il database pronto a conservare lo storico Access di inviti e partecipazioni. Al termine della milestone ogni contatto deve poter mostrare a quali eventi passati e' stato invitato e a quali ha partecipato.
- **Sequenza di lavoro**:
  1. aggiornare lo schema database con migration non distruttiva per compatibilita' storico Access;
  2. sviluppare la UI manager per CRUD eventi e consultazione lista inviti/presenze;
  3. preparare e collaudare script di export/import storico da `old_software/DbSegreteria2.mdb`;
  4. importare eventi storici e relazioni invito/presenza nel database operativo dopo verifica dei conteggi.
- **Scope database**: aggiungere a `events` almeno `legacy_access_id` univoco, e se utile `legacy_event_type_id`/`legacy_event_type_name`; aggiungere a `event_invitations` un flag operativo relativo solo a quell'invito/evento, per esempio `attention_flag` boolean e `attention_note` testuale opzionale, pensato per l'uso futuro dell'app e non per importare i vecchi flag Access. Per l'import storico conservare solo i dati necessari a ricostruire elenco eventi passati, contatti invitati e partecipazione: id legacy evento/persona, stati normalizzati `invitation_status`, `response_status`, `attendance_status` ed eventuali raw essenziali di risposta/presenza (`legacy_invited_raw`, `legacy_viene_raw`, `legacy_presence_raw`) se servono a verificare o rifare il mapping.
- **Scope UI**: CRUD eventi con titolo, descrizione, data/ora, luogo, note e stato; lista eventi futuri/attivi/conclusi; scheda evento con conteggi invitati/risposte/presenze; scheda contatto con storico eventi a cui e' stato invitato e indicazione della partecipazione; controllo semplice per flaggare/sflaggare un invitato dentro un evento, con eventuale breve nota, e resa visiva discreta nelle liste/schede per gli invitati flaggati.
- **Scope import storico**: importare `Eventi` come eventi legacy; importare da `PersoneInviti` solo l'associazione evento-contatto e le informazioni utili a capire invito, risposta e partecipazione. Non importare i vecchi valori `Flag` Access. Importare righe solo quando `IdInvito` corrisponde a un evento importato e `IdPersona` corrisponde a un contatto gia' importato tramite `contacts.legacy_access_id`; scartare senza bloccare le righe senza evento/persona o con riferimenti orfani, producendo un report conteggiato. `PersoneEventi` non e' rilevante salvo nuova evidenza. Non importare lo storico `SpedizioniEmail` come log email evento.
- **Recupero email da Access**: prima o durante l'import storico, analizzare `SpedizioniEmail` solo come possibile fonte di indirizzi mancanti sui contatti. Non importare log o cronologia invii. Se un contatto non ha email e i log mostrano un destinatario ragionevolmente associabile a `IdPersona`, aggiornare `contacts.email` o `contacts.email_2` con regole conservative e report degli aggiornamenti; lasciare invariati i casi ambigui. Analisi preliminare: circa 94 contatti senza `eMail1/eMail2` in `Persone` sembrano avere almeno un indirizzo recuperabile da `SpedizioniEmail`.
- **Output atteso**: eventi CRUD funzionanti, storico Access importato, vista contatto utile per leggere inviti e presenze passate, report import con righe importate/scartate e motivazioni aggregate.
- **Criteri di accettazione**: evento creabile, modificabile e archiviabile; import idempotente basato su id legacy; nessun duplicato evento-contatto; un contatto mostra correttamente eventi passati invitati/partecipati; un invitato puo' essere flaggato solo nello specifico evento e appare evidenziato in modo leggero nelle liste pertinenti; le righe sporche non interrompono l'import e non creano record inutilizzabili.
- **Verifiche tecniche**: review migration; test mapping stati da valori Access (`Invitato`, `Viene`, `Presenza`, ed eventualmente `Liturgia`/`Ricevimento` solo se utili a dedurre partecipazione); confronto conteggi con export legacy; test query su contatto con molti eventi; test UI desktop/mobile; TypeScript, lint e build.
- **Rischi**: valori legacy sporchi in `Viene` e `Presenza`, perdita di sfumature operative non essenziali, import di indirizzi email non personali da log invii, query pesanti su 180k+ inviti storici.
- **Decisioni adottate**: importare solo l'informazione storica necessaria: eventi passati, contatti invitati e partecipazione/risposta; non importare i vecchi flag Access; trattare il flag come attenzione operativa futura sull'invito specifico, non come priorita' permanente del contatto; scartare dati orfani/sporchi con report invece di creare contatti/eventi fittizi; non importare lo storico email come log.
- **Esito database/import**: applicata la migration `20260606170000_events_legacy_history.sql`; importati 484 eventi e 181.588 inviti storici validi. Distribuzione risposte: 156.191 senza risposta, 15.786 partecipazioni dichiarate, 9.492 rifiuti, 119 forse. Distribuzione presenze: 435 presenti, 25 assenti, 181.128 non verificate. Recuperate 88 email mancanti con associazione conservativa da `SpedizioniEmail`.
- **Esito dati sporchi**: scartate e conteggiate senza bloccare l'import 904 righe riferite a contatti non importati, 427 riferite a eventi non importati, 318 senza evento e 60 senza persona. Non sono stati creati contatti o eventi fittizi.
- **Esito UI**: aggiunte viste eventi a schede e tabella con ricerca, ordinamento, filtri di stato e popup modificabile; aggiunta scheda evento con lista invitati a schede compatte o tabella, filtri per risposta/presenza/flag, ordinamento, popup invito e popup contatto completo; aggiunto storico eventi nel popup contatto; uniformati popup modificabili per contatti e referenti.
- **Verifica conclusiva**: import idempotente verificato, conteggi database controllati, lint, TypeScript e build superati; flussi principali verificati nel browser interno su desktop.

### Milestone 10 - Lista invitati con filtri base

- **Obiettivo**: ridurre selezione manuale nome per nome.
- **Scope**: selezione contatti per gruppo, riferimento, stato, priorita', dati mancanti ed eventi passati; aggiunta massiva a evento; proposte assegnate agli autorizzatori.
- **Output atteso**: lista invitati evento costruibile da filtri.
- **Criteri di accettazione**: il manager puo' filtrare, selezionare, aggiungere e rimuovere invitati.
- **Verifiche tecniche**: test combinazioni filtro, no duplicati nello stesso evento.
- **Rischi**: query complesse e UX confusa.
- **Decisioni aperte**: includere subito filtro per evento passato.
- **Stato**: completata il 2026-06-07.
- **Decisioni adottate**: incluso subito il filtro per eventi passati con risposta e presenza; filtri principali combinati in AND, con selezioni multiple di gruppi e referenti trattate in OR all'interno dello stesso filtro; esclusione automatica dei contatti gia' invitati; operazioni massive idempotenti.
- **Proposte**. Ogni riga di `invitation_proposals` riguarda un evento, un contatto e un autorizzatore. Gli stati sono `pending`, `approved`, `excluded`. Le proposte restano separate dagli inviti. Il manager può registrare anche approvazioni ricevute verbalmente o via email.
- **Esito lista evento**: inviti e proposte pendenti sono mostrati nella stessa tabella con stati distinti (`Da invitare`, `Invitato`, `Da approvare`) e autorizzatori visibili. Sono disponibili selezione multipla, cambio stato massivo anche per le proposte e undo dell'ultima modifica massiva.
- **Verifica conclusiva**: migration applicate al database self-hosted; RLS, policy, vincoli e idempotenza verificati; TypeScript, lint e build superati; flusso filtri e selezione verificato nel browser; conversione `Da approvare` -> `Da invitare` e relativo undo collaudati end-to-end con ripristino dei conteggi iniziali.

### Milestone 11 - Gestione manuale inviti e risposte

- **Stato**: completata il 2026-06-13.
- **Obiettivo**: tracciare stato invito e risposta senza automazione email.
- **Scope**: stati invito/risposta, note, proponente, inserimento manuale risposte.
- **Output atteso**: situazione evento sempre aggiornata.
- **Criteri di accettazione**: conteggi corretti per invitati, si', no, forse, nessuna risposta.
- **Verifiche tecniche**: test dashboard e filtri su risposta.
- **Rischi**: stati non allineati al processo reale.
- **Decisioni adottate**: il ciclo operativo usa `Da invitare` -> `Invitato`; una risposta e' applicabile solo agli invitati; gli stati risposta definitivi MVP sono `Partecipa`, `Non partecipa`, `Forse` e `Nessuna risposta`; tornando a uno stato precedente vengono azzerati risposta, presenza e relativi metadati. Gli accompagnatori sono gestiti solo nella risposta singola, partono da zero e incrementano il conteggio partecipanti di `Partecipa`.
- **Esito**: aggiunti riepilogo completo nella scheda evento, modifica singola e massiva delle risposte, nota risposta dedicata, accompagnatori con nomi sulla risposta singola, autore/data delle variazioni, undo, filtri coerenti e audit attribuito all'operatore. La lista evento dispone di viste a schede e tabella; il contatto riunisce nome, cognome, carica e istituzione mantenendo ordinamenti separati; le colonne operative sono nascondibili e ripristinabili; le note risposta sono visibili in entrambe le viste. Nelle schede, quando esiste una risposta effettiva il badge `Invitato` viene omesso e `Partecipa` e' evidenziato in verde. Le migration `20260613190000_manual_invitation_responses.sql` e `20260613203000_invitation_companions.sql` sono state applicate al database self-hosted.
- **Verifica conclusiva**: conteggi database, smoke test transazionale con rollback, audit autore, TypeScript, lint, build e flussi browser desktop/mobile superati; nessuna email automatica introdotta.

### Milestone 12 - Dashboard MVP

- **Stato**: completata il 2026-06-16.
- **Obiettivo**: dare visione operativa immediata.
- **Scope**: eventi attivi/futuri, conteggi inviti/risposte, dati mancanti, non attivi.
- **Output atteso**. Cruscotto manager e proposte per evento per l’autorizzatore.
- **Criteri di accettazione**: numeri coerenti con le liste.
- **Verifiche tecniche**: test query e casi vuoti.
- **Rischi**: dashboard troppo ricca per MVP.
- **Decisioni adottate**. Il manager vede contatti, dati mancanti, eventi, proposte e risposte. L’autorizzatore vede gli eventi con proposte assegnate, distinti per valutazioni in corso e completate.
- **Esito**: introdotto cruscotto manager con eventi prossimi, conteggi inviti/risposte/proposte e collegamenti diretti alle aree operative; dal 17 dicembre l’autorizzatore accede direttamente a `/dashboard/proposals`. Aggiunti indici e RPC per mantenere prestazioni accettabili su dati reali (`20260613150000_dashboard_performance_rpc.sql`, poi adattati da `20260613170000_multi_reference_contact_filter.sql` per filtri multi-referente).
- **Verifica conclusiva**: TypeScript, lint e build superati; query progettate per paginazione e conteggi su dataset reale; dashboard protetta dai controlli ruolo esistenti.

### Milestone 13 - Export e stampe base

- **Stato**: completata il 2026-06-16.
- **Obiettivo**: supportare lavoro offline e condivisione liste.
- **Scope**: export CSV/PDF o stampa browser di contatti, liste evento, risposte.
- **Output atteso**: liste con nome, cognome, carica, gruppo, riferimento, email presente/mancante, telefono presente/mancante.
- **Criteri di accettazione**: export leggibile e filtrato correttamente.
- **Verifiche tecniche**: test su categorie, riferimenti e risposte.
- **Rischi**: formato stampa non adatto agli usi reali.
- **Decisioni adottate**: priorita' a PDF e XLSX invece di CSV/stampa browser, per produrre file immediatamente condivisibili e leggibili. Gli export sono generati server-side con route dedicate e `Cache-Control: no-store`.
- **Esito**: aggiunti export contatti filtrati in PDF/XLSX, export contatti con dati mancanti, etichette contatti, liste evento, liste per gruppo, risposte, partecipanti con accompagnatori, follow-up, contatti non ancora invitati, proposte e etichette invitati. Tutti gli export sono riservati al manager.
- **Evoluzione collegata**: aggiunta anche la funzione operativa di export/copia carica-istituzione da un contatto a un nuovo record (`20260608120000_export_contact_position.sql` e `20260613100000_contact_position_copy_mode.sql`), utile nei casi legacy in cui cariche e persone devono essere separate senza perdere contesto.
- **Verifica conclusiva**: TypeScript, lint e build superati; export collegati alle UI contatti/evento; filtri e formati validati nel flusso applicativo.

### Milestone 14 - Hardening, test, build, deploy

- **Stato**: completata il 2026-06-16.
- **Obiettivo**: rendere l'MVP usabile in modo affidabile.
- **Scope**: test, error handling, permessi, build, deploy Vercel, checklist privacy.
- **Output atteso**: MVP deployato e verificato.
- **Criteri di accettazione**: build pulita, RLS testata, flussi principali funzionanti.
- **Verifiche tecniche**: TypeScript, lint, build, test manuali, test RLS, controllo bundle.
- **Rischi**: differenze tra locale e produzione.
- **Decisioni adottate**: hardening non invasivo, senza migration, senza modifiche dati e senza email di prova verso utenti reali, perche' l'MVP era gia' in uso in produzione. Deploy Production eseguito solo dopo build e controlli locali.
- **Esito verifiche locali**: `npm run lint` superato; `npx tsc --noEmit` superato dopo pulizia di artefatti `.next` duplicati; `npm run build` superato; controllo bundle completato senza trovare valori server-only nei bundle statici/app; smoke test locale su porta alternativa `3001` con `/login`, redirect protetto `/dashboard` -> `/login` e blocco `403` per magic link richiesto da email non autorizzata.
- **Esito RLS storico**. I test del 16 giugno riguardavano il precedente modello di accesso. Per il modello attuale valgono le verifiche di isolamento tra autorizzatori descritte nella Milestone 18.
- **Esito deploy**: `npx vercel link --yes --project segreteria-segidio --scope giovaniperlapaces-projects` confermato; `npx vercel deploy --prod -y --scope giovaniperlapaces-projects` completato con build remota pulita. Deployment Production `dpl_9nJLftFTXK4fHQkFVGTGgZdcAnMu`, URL `https://segreteria-segidio-ehy2uc3v0-giovaniperlapaces-projects.vercel.app`, alias attivi inclusi `https://archivio-segreteria.segidio.org` e `https://segreteria-segidio.vercel.app`.
- **Verifica conclusiva**: MVP production ready confermato senza cambiare dati applicativi; working tree pulito prima della documentazione finale; nessun segreto committato.

### Milestone 15 - Post-MVP email robuste e template

- **Stato 2026-06-16**: prima versione implementata e migration applicata al database self-hosted.
- **Obiettivo**: inviare comunicazioni dall'app in modo affidabile.
- **Scope**: provider email, template, batch, retry, logging, reinvio, allegati.
- **Output atteso**: invii tracciati e gestibili dalla scheda evento.
- **Criteri di accettazione**: invio a liste grandi tramite blocchi controllati, log errori chiaro, retry dei falliti, allegati inclusi nel batch.
- **Verifiche tecniche**: TypeScript, lint, build, applicazione migration, verifica read-only tabelle create.
- **Rischi**: deliverability, limiti provider, gestione allegati.
- **Decisioni adottate**: usare lo stesso SMTP Gmail dei magic link e lo stesso account mittente; non introdurre un provider nuovo in questa fase.
- **Esito**: aggiunta pagina manager `/dashboard/email-templates` per creare/modificare template con variabili; aggiunto pannello “Email inviti” nella scheda evento per preparare batch su tutti i `Da invitare`, sulle righe selezionate o sugli `Invitati senza risposta`; salvataggio allegati per batch; invio a blocchi di 25 email; log per destinatario con stato `queued`/`sent`/`failed`/`skipped`; retry manuale dei falliti; gli invii riusciti su righe `Da invitare` aggiornano lo stato invito a `Invitato`.
- **Limiti consapevoli**: le risposte via link pubblico restano Milestone 16; il primo collaudo operativo va fatto con destinatari controllati e allegati piccoli, evitando email di prova a `segreteriagenerale@santegidio.org`.

### Milestone 16 - Post-MVP risposte via link pubblico

- **Stato 2026-06-17**: implementata e migration applicata al database self-hosted.
- **Obiettivo**: registrare risposte direttamente dal destinatario.
- **Scope**: token sicuri, pagina pubblica, storico risposte, origine del valore corrente, notifica email ai manager.
- **Output atteso**: il link inserito nelle email invito apre un form pubblico con `Partecipo`, `Non partecipo` e `Probabilmente partecipo`; l'invio aggiorna la risposta dell'invito e notifica gli admin.
- **Criteri di accettazione**: l'ultimo inserimento fa fede sia se arriva dall'admin sia se arriva dal partecipante; la scheda evento distingue il valore corrente inserito dall'admin da quello ricevuto via link; lo storico mostra i valori precedenti con fonte e autore quando disponibile.
- **Verifiche tecniche**: dry-run migration con rollback, applicazione migration, verifica read-only tabelle/colonne/policy, lint, TypeScript e build.
- **Rischi**: privacy e link inoltrati; il link e' personale ma chi lo possiede puo' aggiornare la risposta dell'invito.
- **Decisioni adottate**: generare il token al momento dell'invio email, salvando nel database solo hash e prefisso; riusare il link gia' associato al log email nei retry; usare la rotta pubblica `/risposta/[token]`; notificare tutti i manager attivi con email valida; non gestire accompagnatori o segmenti dal link pubblico in questa milestone.

### Milestone 17 - Post-MVP lettura risposte email

- **Obiettivo**: intercettare le risposte arrivate via email normale, non tramite link pubblico, e portarle dentro il flusso operativo dell'app.
- **Scope**: accesso controllato alla casella usata per gli inviti, controllo periodico dell'inbox, riconoscimento evento/invitato tramite codice invito e/o mittente, salvataggio dei messaggi ricevuti, evidenza nella lista evento.
- **Output atteso**: gli invitati che rispondono via email vengono evidenziati nella scheda evento con data, mittente, anteprima del messaggio e stato operativo da gestire.
- **Criteri di accettazione**: l'app importa solo messaggi nuovi, collega in modo affidabile le email a evento e invitato quando possibile, evita duplicati, mostra i casi ambigui come "da associare" e consente all'admin di trasformare una mail ricevuta in risposta ufficiale.
- **Verifiche tecniche**: test con casella controllata, email con codice invito, email senza codice ma da mittente riconoscibile, duplicati/thread, messaggi ambigui, permessi e logging.
- **Rischi**: privacy della casella, ambiguita' del testo libero, risposte inoltrate da altri indirizzi, limiti Gmail/API e interpretazioni automatiche errate.
- **Decisioni aperte**: usare Gmail API o IMAP; frequenza del controllo; formato del codice invito; se proporre automaticamente `Partecipa`/`Non partecipa`/`Forse` o lasciare sempre conferma all'admin; retention dei messaggi importati.
- **Decisione di principio**: non aggiornare automaticamente la risposta ufficiale quando il testo e' ambiguo; evidenziare la mail e lasciare all'admin la conferma.

### Milestone 18 - Valutazione delle proposte per evento

- **Obiettivo**: sostituire verifica cartacea con flusso digitale.
- **Ambito**. Visualizzazione degli eventi assegnati, schede personali in sola lettura, approvazione o esclusione anche in gruppo, note facoltative.
- **Risultato**. Il manager consolida le liste dopo le valutazioni degli autorizzatori.
- **Criteri di accettazione**. Ogni autorizzatore vede solo i nominativi proposti al suo account per ciascun evento. Una proposta senza decisione resta in attesa.
- **Verifiche tecniche**. Controllare audit, isolamento tra eventi e account, blocco delle modifiche alla rubrica, salvataggio atomico e gestione di selezioni obsolete.
- **Responsabilità**. Il manager conferma la trasformazione delle proposte approvate in inviti e gestisce gli invii.

### Milestone 19 - Post-MVP segmenti, QR code e check-in

- **Avanzamento 2026-09-07**: implementati in locale eventi compositi fino a cinque parti, selezione delle parti per invito, risposte e deleghe per parte, storico atomico, conteggi e integrazione email/export. Migration applicata al database condiviso dopo test isolati. Collaudo utente su localhost completato; richiesta di commit, push e deploy ricevuta. QR code e check-in restano fuori da questo blocco.

- **Obiettivo**: gestire eventi complessi e presenze reali.
- **Scope**: segmenti, scelta segmento, QR code, scansione, check-in.
- **Output atteso**: presenza registrabile per segmento.
- **Criteri di accettazione**: QR identifica invito corretto e aggiorna presenza.
- **Verifiche tecniche**: test scansione, duplicati, offline/connessione.
- **Rischi**: gestione operativa all'ingresso.
- **Decisioni aperte**: dispositivi e processo check-in.

### Milestone 20 - Post-MVP alert, deduplica e reportistica avanzata

- **Obiettivo**: prevenire dimenticanze e migliorare qualita' dati.
- **Scope**: contatti importanti, inviti ricorrenti, deduplica, report evoluti.
- **Output atteso**: suggerimenti e controlli intelligenti.
- **Criteri di accettazione**: alert motivati da dati chiari e non invasivi.
- **Verifiche tecniche**: test su dataset storico.
- **Rischi**: falsi positivi e regole opache.
- **Decisioni aperte**: criteri di importanza e similarita' eventi.

## 9. Guardrails tecnici

- Non modificare schema database senza migration.
- Applicare le migration `.sql` necessarie e non distruttive dopo review.
- Non applicare migration distruttive senza conferma.
- Non committare chiavi, password, token o file `.env`.
- Non usare la service role key nel client.
- Non bypassare RLS per comodita'.
- Non usare `any` in TypeScript se evitabile.
- Non introdurre librerie pesanti senza motivazione.
- Non fare refactor estesi non richiesti.
- Non mescolare modifiche di UI, schema e logica in un unico blocco se separabili.
- Prima di ogni milestone controllare stato repo.
- Dopo ogni milestone eseguire controlli tecnici.
- Produrre diff comprensibili e reviewabili.
- Fermarsi e chiedere se emergono credenziali mancanti, conflitti o decisioni di prodotto bloccanti.
- Tenere separati ambiente locale, preview/staging e produzione.
- Non toccare produzione per operazioni distruttive, deploy o modifiche fuori scope senza conferma esplicita.
- Documentare ogni variabile d'ambiente in `.env.example`.
- Verificare che i dati personali siano accessibili solo ai ruoli autorizzati.

## 10. Strategia di verifica

Ogni blocco deve avere una verifica proporzionata al rischio.

- **TypeScript check**: obbligatorio dopo modifiche applicative.
- **Lint**: obbligatorio per mantenere qualita' e coerenza.
- **Build**: obbligatoria prima di deploy e dopo milestone rilevanti.
- **Test unitari**: utili per funzioni di filtro, stati, permessi e formattazione dati.
- **Test manuali** sui flussi di manager e autorizzatore.
- **Test RLS** per impedire all’autorizzatore di consultare schede di altre persone o accedere direttamente alla rubrica.
- **Verifica migration**: review prima dell'applicazione, test su ambiente non produttivo.
- **Verifica accessi** con password e Google, sessione, dashboard, logout, email non autorizzata, manager, autorizzatore e utente disattivato.
- **Verifica amministrazione utenti** con creazione e primo accesso di manager e autorizzatore, cambio ruolo, disattivazione, protezione dell’ultimo manager e tentativi senza permesso.
- **Verifica dati seed**: dataset minimo con gruppi, riferimenti, contatti, eventi e inviti.
- **Controllo responsive UI**: desktop e mobile/tablet per dashboard e liste.
- **Controllo error handling**: form invalidi, dati mancanti, rete assente, permessi insufficienti.
- **Checklist pre-commit**: `git status`, diff, test pertinenti, nessun segreto, messaggio commit descrittivo.

## 11. Domande aperte

- Quale provider email usare per inviti e comunicazioni successive?
- Gli invii devono partire da un indirizzo istituzionale gia' esistente?
- Come gestire allegati: caricamento nell'app, file da template o allegati manuali per evento?
- Come estendere le risposte pubbliche con segmenti e modifica tramite link, mantenendo gli stati MVP gia' adottati?
- Quali campi contatto sono davvero obbligatori nell'MVP?
- Come distinguere nel primo schema persona fisica, carica e istituzione senza rendere il sistema troppo complesso?
- Il ripristino di versioni precedenti deve essere disponibile gia' nell'MVP o solo consultazione storico?
- Oltre a Manager e Autorizzatore servono altri ruoli, per esempio operatore check-in o sola lettura?
- Quali regole di pulizia e deduplica applicare all'import dal vecchio Access?
- Quale formato e' prioritario per le stampe/export: CSV, Excel, PDF o stampa HTML?
- Serve un ambiente di staging separato dalla preview Vercel?
- Dominio di produzione adottato: `https://archivio-segreteria.segidio.org`.
- Quali policy GDPR/data retention adottare per contatti non piu' attivi?
- Come definire un "contatto importante" per gli alert?
- Come classificare eventi simili per suggerire persone spesso invitate?
- La valutazione da parte degli autorizzatori deve essere obbligatoria o facoltativa per ogni evento?

- I segmenti evento sono necessari subito per casi come la Festa della Comunita' o possono attendere il post-MVP?
- Per la lettura delle risposte email conviene usare Gmail API o IMAP? Con quale frequenza controllare la casella e per quanto tempo conservare i messaggi importati?

## 12. Prossimo blocco operativo consigliato

Il prossimo blocco operativo dovrebbe collaudare il flusso completo **Milestone 15 + Milestone 16** con un evento controllato.

Prima di usarla su liste reali conviene verificare:

- template base e variabili da usare per il primo invito reale;
- invio di un batch piccolo con destinatari controllati;
- allegati piccoli e formato accettato dal destinatario;
- log errori, retry, aggiornamento automatico dello stato `Invitato` e presenza del link pubblico nella mail ricevuta;
- invio di una risposta dal link pubblico e verifica di risposta corrente, origine `Ricevuta dal partecipante`, storico e notifica email ai manager;
- modifica successiva della stessa risposta da admin e verifica che l'ultimo valore faccia fede mantenendo lo storico;
- separazione tra invio automatico post-MVP e flusso manuale gia' usato in produzione;
- indirizzi di test, evitando email di prova a `segreteriagenerale@santegidio.org`;
- criteri di rollback o disattivazione rapida della funzione email se crea problemi operativi.

Output atteso del prossimo blocco: conferma operativa che invio SMTP, allegati, log, retry, link pubblico, registrazione risposta, notifica admin e storico funzionano su un caso reale controllato, senza compromettere l'uso manuale dell'MVP.

## Aggiornamento 2026-10-09 — Postmark

Su richiesta dell’utente, il provider della Milestone 15 passa da Gmail SMTP alle API Postmark. Il server dedicato e il dominio sono pronti; il codice locale include flussi separati, disiscrizione broadcast, batch per indirizzo, protezioni contro duplicati ed esiti incerti e conferma dei magic link. Configurazione, limiti e verifiche in `POSTMARK.md`. Commit, push e pubblicazione Vercel autorizzati dall’utente il 2026-10-09; il rilascio prevede verifica del deployment e del dominio pubblico.

## Aggiornamento 2026-12-17 — Autorizzatori delle proposte di invito

Il referente resta un dato della rubrica. Il manager sceglie uno o più account con ruolo **Autorizzatore** in **Costruisci lista con filtri**. Ogni account riceve tutti i nominativi selezionati nella sezione **Proposte di invito**, anche senza alcun collegamento alla rubrica. Il manager può modificare oggetto e testo prima di confermare con **Invia**. Ogni autorizzatore con nuove assegnazioni riceve una sola email per operazione. I referenti dei contatti restano invariati.

L’autorizzatore può approvare o escludere singoli nominativi, un sottoinsieme o l’intera selezione di un evento, con una nota facoltativa. Le proposte non selezionate restano in attesa. Per ciascuna coppia evento e contatto prevale la prima decisione salvata, sia per l’approvazione sia per l’esclusione. Negli eventi compositi vale l’intera selezione delle parti. Le altre assegnazioni restano nello storico e spariscono dalle valutazioni aperte. Solo i nominativi approvati sono importabili. Il manager conferma con **Trasforma in inviti**. L’invio delle email resta separato.

Il codice applicativo usa `authorizer`. Il valore persistito `reference` è un codice storico di compatibilità. Gli account sono indipendenti dalla rubrica dei referenti. Dopo il login, `/dashboard/proposals` mostra gli eventi ricevuti e `/dashboard/proposals/[eventId]` permette di valutare le persone. Il nome apre la scheda con dati anagrafici, carica, istituzione, sede e recapiti principali. Restano esclusi indirizzi privati, annotazioni interne e storico di altri eventi.

La migration `20261217220000_invitation_authorizers.sql` assegna le proposte tramite `authorizer_profile_id`. La successiva `20261217230000_authorizer_proposal_dashboard.sql` rimuove i collegamenti tra utenti e referenti e impedisce di ricrearli. Le relazioni di rubrica tra referenti e contatti restano integre. Il test `scripts/tests/invitation-authorizers.sql` richiede un database isolato aggiornato e termina con rollback.
