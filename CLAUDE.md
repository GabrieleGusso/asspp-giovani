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

`index.html` contiene struttura e stile, `app.js` l'elenco dei prodotti e la
logica. Chi apre la pagina sceglie gli articoli, indica taglia e quantita, lascia
nome, cognome, email e telefono e invia. L'invio e una POST alla REST API di
Supabase con la chiave pubblicabile, che sta in chiaro in cima ad `app.js`: non e un segreto,
perche la policy RLS permette solo di inserire una riga in `preordini` e non di
leggere, modificare o cancellare nulla.

Niente account richiesto a chi compila, ne Claude ne Google.

`gestione.html` (servita come `/gestione`) e la pagina riservata: accesso con
Supabase Auth via fetch diretta, senza librerie, e permessi decisi da RLS in
`gestione.sql` tramite la tabella `amministratori` e `is_admin()`. Ogni azione
passa da una finestra di conferma. Il database ricalcola righe, pezzi e totale
dal `listino` (trigger `preordini_prezzi`), sia sui nuovi pre-ordini sia sulle
modifiche, dove gli articoli gia presenti tengono il prezzo di allora; lo storico delle modifiche fatte da utenti collegati e in
`preordini_storico`. La cancellazione e permessa solo sui pre-ordini archiviati.

`asta.html` (servita come `/asta`) e l'asta di beneficenza per la GMG di Seoul
2027 (20 dicembre in Sede): 59 lotti con pre-offerte online, un pezzo per lotto
(oggetti uguali e le tre bottiglie per vino dell'Abbazia di Monte Oliveto sono
copie con `copia_di`, create da `asta.sql`). Account con Supabase
Auth (iscrizione aperta, email confermata, metadati nome/cognome/telefono che un
trigger copia in `asta_partecipanti`). Le offerte passano solo dalla RPC
`asta_offri` (minimo, rilancio, chiusura, limite, lock sul lotto), non si
ritirano; il pubblico vede solo `asta_stato()` (numero e massima, mai chi).
Unica email: offerta superata, coda pg_cron `asta-avvisi` verso la stessa Edge
Function con `tipo: "offerta_superata"`. Pulizia automatica dopo
`asta_conservazione()`. Nel gestionale il pulsante Asta mostra lotti, offerenti
e CSV per la serata. `privacy.html` e l'informativa unica per pre-ordini e asta.

```
index.html      la pagina: struttura e stile
app.js          prodotti, taglie e logica, con SUPABASE_URL e SUPABASE_KEY in cima
tema.css        tema comune di index e asta (blu, rosso, oro a piena forza), caricato
                dopo lo stile della pagina e prevalente su colori e forme
vercel.json     header di sicurezza, tra cui la Content-Security-Policy
fonts/          EB Garamond e Inter, ospitati qui, con le licenze OFL
email.sql       stato delle email sulla riga, limite di invii, segreto nel Vault
                e coda pg_cron che chiama la funzione e ritenta con backoff
supabase/functions/preordine-email/   Edge Function: conferma e avviso via Gmail
schema.sql      tabella, RLS e due query comode; da eseguire una volta su Supabase
gestione.sql    listino e prezzi ricalcolati, stati (pagato, ritirato, archiviato),
                amministratori, policy RLS per la gestione, storico
gestione.html   pagina riservata di gestione, con gestione.js
stemma.svg      stemma dell'Associazione, usato anche come favicon
anteprima.jpg   immagine di anteprima per la condivisione del link
img/            le 13 foto degli articoli, 1000x750, sfondo comune
asta.html       pagina dell'asta (/asta), con asta.js
asta.sql        lotti e basi d'asta, iscritti, offerte, avvisi e pulizia
img/asta/       47 foto dei lotti originali, 600x800, NN.jpg = lotto NN, scontornate
                (maschera Vision di macOS) su sfondo 236,232,223 come img/
privacy.html    informativa privacy (art. 13 GDPR), con parti [DA COMPLETARE]
LEGGIMI.md      le stesse istruzioni, in forma discorsiva
```

Online su https://asspp-giovani.vercel.app, repository
`GabrieleGusso/asspp-giovani`. Il remote e legato all'utente GabrieleGusso
nell'URL, cosi il push funziona anche se in `gh` e attivo l'account di GUP.

## Sicurezza e privacy

- Nessuna risorsa esterna: niente CDN, font di Google o analytics. L'unica
  connessione verso terzi e la POST a Supabase.
- La CSP in `vercel.json` vieta gli script inline: la logica va in `app.js`,
  mai in un `<script>` dentro `index.html`. Se cambia il progetto Supabase,
  aggiornare anche `connect-src` nella CSP, o gli invii verranno bloccati.
- Nel browser si salva solo il carrello, mai i dati personali.

## Cosa resta da fare

- Informativa privacy: in `privacy.html` mancano indirizzo e codice fiscale del
  titolare e il periodo di conservazione dei pre-ordini (evidenziati).
- Asta: da attivare a mano con il punto 8 di LEGGIMI.md (asta.sql, iscrizioni
  aperte con conferma, SMTP Gmail in Auth, template in italiano, redirect /asta,
  funzione ripubblicata).
- Email: codice pronto (Gmail con password per le app, niente dominio). Da
  attivare a mano seguendo il punto 6 di LEGGIMI.md: casella Gmail, deploy
  della funzione con Verify JWT disattivato, `email.sql`, quattro secret.
  La funzione non scrive mai nel database: e la coda in `email.sql` a chiamarla
  con l'estensione http (sincrona) e a registrare l'esito.
  Il connettore Supabase di Claude vede solo l'account di GUP, quindi questi
  passi li fa Gabriele dalla dashboard.
- Pagamento: pre-ordini con bonifico (causale "Merchandising ASSPP" + nome e
  cognome, IBAN in cima alla funzione) o contanti al ritiro; asta in contanti
  il 20 dicembre o, per importi elevati, bonifico con causale "Asta Natale 2026"
  (regolamento in asta.html). Dopo ogni modifica la funzione va ripubblicata.
- Gestione: da attivare a mano con il punto 7 di LEGGIMI.md (gestione.sql,
  utente in Authentication, riga in `amministratori`, URL di redirect;
  iscrizioni chiuse solo se l'asta non e attiva). La password
  dell'amministratore non va mai salvata nel
  repository ne scritta nei moduli da Claude.
- Cancellazione automatica dei pre-ordini dopo il periodo di conservazione.

## Modifiche

Descrizioni, foto e gruppi stanno nella lista `PRODOTTI` dentro `app.js`. Le
taglie nell'elenco `TAGLIE` poco sopra, ripetute in `gestione.js` e nel trigger
di `gestione.sql`. All'avvio la pagina legge `listino` (lettura pubblica):
mostra solo gli articoli con `attivo` vero e ne usa il prezzo; se il database
non risponde entro 4 secondi usa `PRODOTTI` com'e. `attivo` e `prezzo` si
cambiano dal gestionale (vista Catalogo); i valori in cima a `gestione.sql`
sono solo quelli di partenza e rieseguirlo non li tocca. Le basi d'asta si
cambiano dal gestionale (Asta) finche il lotto non ha offerte (trigger
`asta_base_ferma`), i nomi dei lotti sempre; rieseguire `asta.sql` non tocca
ne basi ne nomi. Dal gestionale si duplicano i lotti per oggetti uguali
(RPC `asta_duplica_lotto`, colonna `copia_di` per la foto; eliminabili con
`asta_elimina_copia` solo senza offerte) e si annullano le offerte con un
motivo (RPC `asta_annulla_offerta`, che le sposta in `asta_offerte_annullate`). Le immagini in `img/`
sono gia ritagliate su sfondo comune, con prodotti allineati per categoria:
una foto nuova va trattata allo stesso modo prima di sostituirla.

Si pubblica direttamente su `main`, senza pull request.
