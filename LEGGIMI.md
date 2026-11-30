# Pagina dei pre-ordini, Associazione Ss. Pietro e Paolo

Sito statico: una pagina sola, nessun framework, nessuna build. Chi apre il link
sceglie gli articoli, indica taglia e quantità, lascia nome, cognome, email e
telefono e invia. Non serve alcun account, né Claude né Google.

```
index.html      la pagina (qui dentro vanno i due valori di Supabase)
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

## 2. index.html

Apri `index.html` con un editor di testo, cerca in cima allo script le due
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

## Modifiche successive

Prezzi, descrizioni e articoli stanno nella lista `PRODOTTI` dentro
`index.html`, in chiaro. Per togliere un articolo basta cancellare la sua riga;
per cambiare un prezzo, cambiare il numero. Le taglie disponibili sono
nell'elenco `TAGLIE` poco sopra.
