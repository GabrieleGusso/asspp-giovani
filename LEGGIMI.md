# Pagina dei pre-ordini, Associazione Ss. Pietro e Paolo

Sito statico: una pagina sola, nessun framework, nessuna build. Chi apre il link
sceglie gli articoli, indica taglia e quantità, lascia nome, cognome, email e
telefono e invia. Non serve alcun account, né Claude né Google.

```
index.html      la pagina: struttura e stile
app.js          prodotti, prezzi e logica (qui dentro vanno i due valori di Supabase)
vercel.json     impostazioni di sicurezza del sito
fonts/          i caratteri della pagina, ospitati qui invece che su Google
schema.sql      da eseguire una volta sola su Supabase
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

Nella dashboard Supabase, **Table Editor → preordini**: una riga per invio, con
il dettaglio degli articoli nella colonna `righe`. In fondo a `schema.sql`
trovi due interrogazioni già pronte, una per vedere gli invii in ordine di
arrivo e una che somma i pezzi per articolo e taglia, che è il numero che serve
quando si ordina al fornitore.

Per esportare: nel Table Editor, menu della tabella, **Download as CSV**.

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

## Modifiche successive

Prezzi, descrizioni e articoli stanno nella lista `PRODOTTI` dentro
`app.js`, in chiaro. Per togliere un articolo basta cancellare la sua riga;
per cambiare un prezzo, cambiare il numero. Le taglie disponibili sono
nell'elenco `TAGLIE` poco sopra.
