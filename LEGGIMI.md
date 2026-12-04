# Pagina dei pre-ordini, Associazione Ss. Pietro e Paolo

Sito statico: una pagina sola, nessun framework, nessuna build. Chi apre il link
sceglie gli articoli, indica taglia e quantità, lascia nome, cognome, email e
telefono e invia. Non serve alcun account, né Claude né Google.

```
index.html      la pagina: struttura e stile
app.js          prodotti, prezzi e logica (qui dentro vanno i due valori di Supabase)
vercel.json     impostazioni di sicurezza del sito
fonts/          i caratteri della pagina, ospitati qui invece che su Google
gestione.html   la pagina riservata per gestire i pre-ordini (/gestione)
gestione.js     la logica di quella pagina
schema.sql      da eseguire una volta sola su Supabase
email.sql       email automatiche (punto 6)
gestione.sql    listino, stati dei pre-ordini e accesso alla gestione (punto 7)
stemma.svg      lo stemma, usato anche come icona della scheda del browser
anteprima.jpg   immagine che compare quando il link viene condiviso
img/            le 13 foto degli articoli
```

## 1. Supabase, account personale

Apri il progetto dell'Associazione, vai in **SQL Editor**, incolla tutto il
contenuto di `schema.sql` e premi Run. Crea la tabella `preordini` e la mette
sotto RLS: dall'esterno si può solo inserire un pre-ordine, non leggere né
modificare quelli degli altri.

Poi vai in **Project Settings → API**, e copia due valori:

- **Project URL**, che somiglia a `https://abcdefgh.supabase.co`
- la **chiave pubblicabile**, `sb_publishable_...`, oppure la `anon` key

## 2. app.js

Apri `app.js` con un editor di testo, cerca in cima al file le due
righe qui sotto e incolla i valori fra le virgolette.

```js
var SUPABASE_URL = "";
var SUPABASE_KEY = "";
```

Finché sono vuote la pagina funziona ma mostra un avviso rosso e non salva
nulla. Appena le compili, l'avviso sparisce da solo.

Quella chiave è fatta per stare in una pagina pubblica, quindi va bene anche se
il repository è pubblico: è la policy RLS del punto 1 a decidere cosa si può
fare, e l'unica cosa permessa è inserire un pre-ordine.

Se un giorno cambi progetto Supabase, aggiorna l'indirizzo anche in
`vercel.json`, alla voce `connect-src`: altrimenti il browser blocca gli invii.

## 3. GitHub, account GabrieleGusso

Crea un repository nuovo, per esempio `preordini-sspp`, e carica il contenuto
di questa cartella (non la cartella stessa: `index.html` deve stare alla
radice). Dal sito di GitHub: **Add file → Upload files**, trascini tutto,
Commit.

## 4. Vercel, account personale

**Add New → Project**, importi il repository, lasci tutto come proposto
(framework preset "Other", nessun comando di build) e premi Deploy. Dopo un
minuto hai l'indirizzo, del tipo `preordini-sspp.vercel.app`, ed è quello da
mandare ai soci.

Da lì in avanti ogni push su `main` ripubblica il sito da solo.

## 5. Leggere i pre-ordini

Si leggono e si gestiscono dalla pagina riservata
https://asspp-giovani.vercel.app/gestione, che si prepara al punto 7. Anche
l'email di avviso di ogni nuovo pre-ordine porta lì, direttamente su quel
pre-ordine.

## 6. Email automatiche

A ogni pre-ordine partono due email dalla casella Gmail dell'Associazione: la
conferma a chi ha ordinato, con il riepilogo, e l'avviso a voi. Le manda la Edge
Function in `supabase/functions/preordine-email/`. Chi ordina non aspetta nulla:
una volta al minuto il database prende i pre-ordini con email ancora da mandare,
chiama la funzione e segna sulla riga com'è andata. Se un invio fallisce, riprova
da solo dopo 5 minuti, poi 15, 45, oltre due ore e infine ogni 6 ore, per circa
quattro giorni. Si prepara una volta sola, in quest'ordine.

**a. La casella Gmail.** Crea l'account, attiva la verifica in due passaggi e poi,
da Account Google → Sicurezza → **Password per le app**, genera una password per
"Supabase". È una stringa di 16 lettere: tienila a portata di mano, ma non
mandarla a nessuno.

**b. La funzione.** Nel progetto Supabase: **Edge Functions → Deploy a new
function → Via Editor**. Chiamala esattamente `preordine-email`, cancella il
codice di esempio, incolla tutto `supabase/functions/preordine-email/index.ts` e
premi Deploy. Per copiare il file dal terminale usa
`LC_ALL=en_US.UTF-8 pbcopy < supabase/functions/preordine-email/index.ts`: senza
`LC_ALL` le lettere accentate arrivano storpiate nelle email. Prima di aprire i
pre-ordini compila IBAN, intestatario e causale in cima al file. Poi, nei
dettagli della funzione, disattiva **Verify JWT**
(Enforce JWT verification) e salva.

**c. Il database.** In **SQL Editor** esegui tutto `email.sql`. Poi esegui:

```sql
select decrypted_secret from vault.decrypted_secrets
where name = 'preordini_webhook_secret';
```

e copia il valore che compare.

**d. I secret.** In **Edge Functions → Secrets** aggiungi quattro voci:

```
GMAIL_USER          l'indirizzo Gmail, es. preordini.sspp@gmail.com
GMAIL_APP_PASSWORD  la password per le app del punto a, senza spazi
MAIL_AVVISI         dove volete gli avvisi; più indirizzi separati da virgola
WEBHOOK_SECRET      il valore copiato al punto c
```

**e. La prova.** Fai un pre-ordine dalla pagina con la tua email: entro un
paio di minuti devono arrivare la conferma a te e l'avviso a MAIL_AVVISI. Se
non arriva niente, nel Table Editor la riga ha la colonna `email_errore`
compilata: lì c'è il motivo. In fondo a `email.sql` trovi le interrogazioni per
vedere le email in sospeso e per far ripartire subito i tentativi dopo aver
corretto un errore. Alla fine cancella la riga di prova.

Il database rifiuta anche gli invii a raffica: più di 5 pre-ordini in un'ora
dalla stessa email, o più di 60 in dieci minuti in tutto. Oltre 3 pre-ordini
in 24 ore dalla stessa email la conferma non parte più, mentre l'avviso a voi
arriva sempre, con un'indicazione.

## 7. Pagina di gestione

Dalla pagina `/gestione` chi è amministratore vede tutti i pre-ordini divisi in
**Da pagare**, **Da ritirare**, **Completati**, **Archiviati**, più un riepilogo
**Per articolo** con i pezzi per taglia, che è quello che serve per ordinare al
fornitore. Per ogni pre-ordine può segnare pagato e ritirato (con la data),
modificarlo (dati, articoli, taglie, quantità, note interne), rimandare l'email
di conferma, archiviarlo e, solo dall'archivio, eliminarlo per sempre. Ogni
azione chiede conferma prima di cambiare qualcosa, e le modifiche restano nello
**Storico** del pre-ordine. In **Catalogo** sceglie quali articoli compaiono
nella pagina dei pre-ordini: uno nascosto sparisce subito dalla pagina e non si
può più ordinare. Il pulsante **Scarica CSV** esporta l'elenco che hai
davanti, pronto per Excel.

Si prepara una volta sola:

**a. Il database.** In **SQL Editor** esegui tutto `gestione.sql`.

**b. L'utente.** In **Authentication → Users → Add user → Create new user**
inserisci l'email dell'amministratore e una password lunga, con **Auto Confirm
User** attivo. La password non va scritta da nessuna parte se non in un
gestore di password.

**c. Abilitarlo.** In **SQL Editor**:

```sql
insert into public.amministratori (user_id)
select id from auth.users where email = 'giovani.asspp.scv@gmail.com'
on conflict do nothing;
```

Un account che non è in questa tabella può anche entrare, ma non vede nulla.

**d. Chiudere le iscrizioni.** In **Authentication → Sign In / Providers**
disattiva **Allow new users to sign up**: gli account li create solo voi.

**e. Password dimenticata.** In **Authentication → URL Configuration** metti
come Site URL `https://asspp-giovani.vercel.app` e aggiungi
`https://asspp-giovani.vercel.app/gestione` fra i Redirect URLs. Così il link
"Password dimenticata?" della pagina riporta alla scelta della nuova password.

## Modifiche successive

Descrizioni e foto degli articoli stanno nella lista `PRODOTTI` dentro
`app.js`; le taglie nell'elenco `TAGLIE` poco sopra. **Prezzi e articoli
visibili li decide il listino del database**: cosa mostrare si sceglie dal
gestionale, in Catalogo; per cambiare un prezzo si modifica il listino in cima a
`gestione.sql` e lo si riesegue. Tieni allineati anche i prezzi in `app.js`:
servono solo se il database non risponde, e in quel caso la pagina mostra tutti
gli articoli della lista (ma il database rifiuta comunque quelli nascosti).
Per un articolo nuovo servono la riga in `PRODOTTI`, la foto in `img/` e la
riga nel listino.
