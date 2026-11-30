# asspp-giovani

Pagina pubblica di pre-ordine del merchandising dell'Associazione Ss. Pietro e
Paolo. Sito statico, una pagina sola, nessun framework e nessuna build: si
pubblica servendo la cartella cosi com'e.

## Account da usare

Questo progetto e dell'Associazione, non di Giovani Universitari in Parlamento.
Vanno usati gli account personali di Gabriele Gusso:

- GitHub: account **GabrieleGusso**, non quello di GUP
- Vercel: account personale **gabrielegusso**, non quello di GUP
- Supabase: progetto dell'Associazione nell'account personale

Prima di creare o pubblicare qualcosa, verifica su quale account stai operando
e dillo a Gabriele.

## Come funziona

`index.html` contiene tutto: stile, elenco dei prodotti e logica. Chi apre la
pagina sceglie gli articoli, indica taglia e quantita, lascia nome, cognome,
email e telefono e invia. L'invio e una POST alla REST API di Supabase con la
chiave pubblicabile, che sta in chiaro in cima allo script: non e un segreto,
perche la policy RLS permette solo di inserire una riga in `preordini` e non di
leggere, modificare o cancellare nulla.

Niente account richiesto a chi compila, ne Claude ne Google.

```
index.html      la pagina, con SUPABASE_URL e SUPABASE_KEY in cima allo script
schema.sql      tabella, RLS e due query comode; da eseguire una volta su Supabase
stemma.svg      stemma dell'Associazione, usato anche come favicon
anteprima.jpg   immagine di anteprima per la condivisione del link
img/            i 13 rendering degli articoli
LEGGIMI.md      le stesse istruzioni, in forma discorsiva
```

## Cosa resta da fare

1. Eseguire `schema.sql` nel SQL Editor del progetto Supabase dell'Associazione.
2. Incollare Project URL e chiave pubblicabile nelle due variabili in cima allo
   script di `index.html`. Finche sono vuote la pagina mostra un avviso rosso e
   non salva niente.
3. Creare il repository `asspp-giovani` su GitHub, account GabrieleGusso, e
   fare push di questa cartella.
4. Importare il repository su Vercel, account personale, preset "Other",
   nessun comando di build. Ogni push su `main` ripubblica da solo.

## Modifiche

Prezzi, descrizioni e articoli stanno nella lista `PRODOTTI` dentro
`index.html`. Le taglie nell'elenco `TAGLIE` poco sopra. Le immagini in `img/`
sono rendering gia pronti: non vanno ricompressi.

Si pubblica direttamente su `main`, senza pull request.
