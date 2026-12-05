// Edge Function "preordine-email" del progetto Supabase dell'Associazione.
// Manda anche l'avviso "offerta superata" dell'asta (coda in asta.sql).
//
// La chiama il database (coda in email.sql), una volta al minuto per ogni
// pre-ordine con email ancora da mandare. Il database dice quali delle due email
// spedire (la conferma a chi ha ordinato, l'avviso all'Associazione) e registra
// l'esito che questa funzione restituisce: cosi riprova da solo se qualcosa va storto.
//
// Secret da impostare in Supabase, Edge Functions > Secrets:
//   GMAIL_USER          la casella Gmail che spedisce, es. preordini.sspp@gmail.com
//   GMAIL_APP_PASSWORD  la "password per le app" di quella casella
//   MAIL_AVVISI         dove arrivano gli avvisi; più indirizzi separati da virgola
//   WEBHOOK_SECRET      lo stesso valore salvato nel Vault dal file email.sql
//
// Va pubblicata con "Verify JWT" disattivato: la chiama il database, che si fa
// riconoscere con WEBHOOK_SECRET e non con un token utente.

import nodemailer from "npm:nodemailer@6.9.16";

const MITTENTE = "Associazione Ss. Pietro e Paolo";

// Pagamento dei pre-ordini: bonifico (causale con nome e cognome) o contanti alla consegna.
const IBAN = "VA15 0010 0000 0024 8080 02";
const INTESTATARIO = "Associazione Ss. Pietro e Paolo";
const CAUSALE = "Merchandising ASSPP";

// Pagina di gestione dei pre-ordini, linkata nelle email di avviso.
const GESTIONALE = "https://asspp-giovani.vercel.app/gestione";
// Pagina dell'asta, linkata nell'avviso di offerta superata.
const ASTA = "https://asspp-giovani.vercel.app/asta";

// Colori dell'Associazione, gli stessi della pagina
const ROSSO = "#8E1B23", ORO = "#9A7A32", INCHIOSTRO = "#1A2134", GRIGIO = "#5E6372",
  FILO = "#DCD8CE", CARTA = "#FBFAF8", FONDO = "#F2F0EA";
// Virgolette semplici: il font finisce dentro attributi style="..."
const FONT = `'EB Garamond',Garamond,Georgia,'Times New Roman',serif`;

type Riga = { nome: string; taglia: string; qta: number; prezzo: number; totale: number };
type Preordine = {
  id: string; creato_il: string; nome: string; cognome: string; email: string;
  telefono: string | null; note: string | null; righe: Riga[]; pezzi: number; totale: number;
};

const env = (k: string) => {
  const v = Deno.env.get(k);
  if (!v) throw new Error(`Secret mancante: ${k}`);
  return v;
};

const euro = (n: number) =>
  new Intl.NumberFormat("it-IT", { style: "currency", currency: "EUR" }).format(Number(n));

const esc = (s: unknown) =>
  String(s ?? "").replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

// Confronto a tempo costante, per non far indovinare il segreto un carattere alla volta
function uguali(a: string, b: string) {
  const x = new TextEncoder().encode(a), y = new TextEncoder().encode(b);
  if (x.length !== y.length) return false;
  let d = 0;
  for (let i = 0; i < x.length; i++) d |= x[i] ^ y[i];
  return d === 0;
}

function righeTesto(p: Preordine) {
  const r = p.righe.map((x) =>
    `- ${x.nome}${x.taglia ? ` (taglia ${x.taglia})` : ""} x${x.qta}  ${euro(x.totale)}`);
  r.push("", `Totale: ${p.pezzi} ${p.pezzi === 1 ? "pezzo" : "pezzi"}, ${euro(p.totale)}`);
  return r.join("\n");
}

// Stessa grandezza del testo in tutta l'email: 17px, anche nella tabella
const CORPO = `font-family:${FONT};font-size:17px;line-height:1.55;color:${INCHIOSTRO}`;

function righeHtml(p: Preordine) {
  const r = p.righe.map((x) => `<tr>
      <td style="${CORPO};padding:9px 0;border-bottom:1px solid ${FILO}">${esc(x.nome)}${x.taglia ? `<br><span style="color:${GRIGIO}">Taglia ${esc(x.taglia)}</span>` : ""}</td>
      <td style="${CORPO};padding:9px 14px;border-bottom:1px solid ${FILO};text-align:center;white-space:nowrap">${esc(x.qta)}</td>
      <td style="${CORPO};padding:9px 0;border-bottom:1px solid ${FILO};text-align:right;white-space:nowrap">${esc(euro(x.totale))}</td></tr>`).join("");
  return `<table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="border-collapse:collapse;margin:6px 0 22px">
    <tr><td style="${CORPO};color:${GRIGIO};padding-bottom:6px;border-bottom:1px solid ${INCHIOSTRO}">Articolo</td>
        <td style="${CORPO};color:${GRIGIO};padding:0 14px 6px;border-bottom:1px solid ${INCHIOSTRO};text-align:center">Quantità</td>
        <td style="${CORPO};color:${GRIGIO};padding-bottom:6px;border-bottom:1px solid ${INCHIOSTRO};text-align:right">Importo</td></tr>
    ${r}
    <tr><td colspan="2" style="${CORPO};padding-top:12px"><strong>Totale</strong>, ${esc(p.pezzi)} ${p.pezzi === 1 ? "pezzo" : "pezzi"}</td>
        <td style="${CORPO};padding-top:12px;text-align:right;white-space:nowrap;color:${ROSSO}"><strong>${esc(euro(p.totale))}</strong></td></tr></table>`;
}

// Riquadro evidenziato: fondo caldo, filo sottile, titolo in rosso
function riquadro(titolo: string, corpo: string) {
  return `<table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="border-collapse:collapse;margin:0 0 16px">
    <tr><td style="${CORPO};background:${FONDO};border:1px solid ${FILO};padding:14px 18px">
      <div style="font-family:${FONT};font-size:13px;letter-spacing:.14em;text-transform:uppercase;color:${ROSSO};margin-bottom:4px">${titolo}</div>
      ${corpo}</td></tr></table>`;
}

const PIEDE = "Ricevi questa email perché è stato inviato un pre-ordine con il tuo indirizzo " +
  "sulla pagina del merchandising dell'Associazione. Se non sei stato tu, rispondi a " +
  "questa email e cancelleremo i dati.";

function conferma(p: Preordine) {
  const testo = `Gentile ${p.nome},

abbiamo ricevuto il tuo pre-ordine. Ecco il riepilogo:

${righeTesto(p)}

PAGAMENTO
Puoi pagare con bonifico sull'IBAN dedicato ${IBAN}, intestato ad ${INTESTATARIO}, con causale "${CAUSALE} ${p.nome} ${p.cognome}", oppure in contanti al momento del ritiro.

RITIRO
Gli articoli si ritirano in Sede la domenica mattina, nel mese di febbraio. Seguiranno indicazioni più dettagliate.

Il pre-ordine non è un acquisto, ma impegna al pagamento: gli articoli sono garantiti a chi li ha pre-ordinati. I proventi sono destinati alle attività caritative dell'Associazione e alle iniziative del Gruppo Giovani.

Se hai notato un errore nel riepilogo, rispondi a questa email.

${MITTENTE}

--
${PIEDE}`;

  const html = impagina(`
  <p style="margin:0 0 14px;color:${ROSSO}"><strong>Gentile ${esc(p.nome)},</strong></p>
  <p style="margin:0 0 18px">abbiamo ricevuto il tuo <strong>pre-ordine</strong>. Ecco il riepilogo:</p>
  ${righeHtml(p)}
  ${riquadro("Pagamento", `Puoi pagare con <strong>bonifico</strong> sull'IBAN dedicato
      <strong style="white-space:nowrap">${esc(IBAN)}</strong>, intestato ad <strong>${esc(INTESTATARIO)}</strong>,
      con causale <strong>${esc(CAUSALE + " " + p.nome + " " + p.cognome)}</strong>,
      oppure <strong>in contanti al momento del ritiro</strong>.`)}
  ${riquadro("Ritiro", `Gli articoli si ritirano <strong>in Sede la domenica mattina, nel mese di febbraio</strong>.
      Seguiranno indicazioni più dettagliate.`)}
  <p style="margin:22px 0 14px">Il pre-ordine non è un acquisto, ma <strong>impegna al pagamento</strong>: gli articoli
    sono garantiti a chi li ha pre-ordinati. I proventi sono destinati alle <strong>attività caritative
    dell'Associazione</strong> e alle <strong>iniziative del Gruppo Giovani</strong>.</p>
  <p style="margin:0 0 22px">Se hai notato un errore nel riepilogo, rispondi a questa email.</p>
  <p style="margin:0">${esc(MITTENTE)}</p>`, PIEDE);
  return { subject: `Il tuo pre-ordine, ${MITTENTE}`, text: testo, html };
}

// Cornice comune a tutte le email: motto, nome dell'Associazione, corpo, piede.
function impagina(contenuto: string, piede: string) {
  return `<!doctype html><html lang="it"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:${FONDO}">
<table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="background:${FONDO}"><tr><td align="center" style="padding:28px 12px">
<table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="max-width:600px;background:${CARTA};border:1px solid ${FILO};border-collapse:collapse">
<tr><td style="padding:30px 32px 8px;text-align:center;border-bottom:1px solid ${FILO}">
  <div style="font-family:${FONT};font-size:13px;letter-spacing:.22em;text-transform:uppercase;color:${ORO}">Fide constamus avita</div>
  <div style="font-family:${FONT};font-size:24px;color:${INCHIOSTRO};margin:6px 0 18px">${esc(MITTENTE)}</div>
</td></tr>
<tr><td style="${CORPO};padding:26px 32px 30px">${contenuto}
</td></tr>
<tr><td style="font-family:${FONT};font-size:13px;line-height:1.5;color:${GRIGIO};padding:16px 32px 22px;border-top:1px solid ${FILO}">${esc(piede)}</td></tr>
</table></td></tr></table></body></html>`;
}

// ---------------------------------------------------------------- Asta

type Superata = {
  nome: string; email: string; lotto: number; titolo: string;
  tua: number; massima: number; minima: number; chiusura: string;
};

const PIEDE_ASTA = "Ricevi questa email perché hai fatto una pre-offerta sulla pagina dell'asta di " +
  "beneficenza dell'Associazione. È l'unica email automatica che ti mandiamo: arriva solo " +
  "quando una tua offerta viene superata.";

function superata(a: Superata) {
  const chiude = new Date(a.chiusura).toLocaleString("it-IT",
    { timeZone: "Europe/Rome", weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
  const link = `${ASTA}#lotto-${a.lotto}`;
  const testo = `Gentile ${a.nome},

la tua offerta di ${euro(a.tua)} per il lotto ${a.lotto}, ${a.titolo}, è stata superata: ora l'offerta più alta è ${euro(a.massima)}.

Se vuoi rilanciare, l'offerta minima è ${euro(a.minima)}. Le pre-offerte sono aperte fino a ${chiude}:
${link}

RICORDA
Le offerte fatte restano valide e non si possono ritirare. Se alla fine la tua offerta sarà la più alta, ti impegna al pagamento. L'asta si tiene in Sede domenica 20 dicembre, dopo la Santa Messa delle 9 e lo scambio degli auguri: lì si può rilanciare di persona e si ritirano gli oggetti.

I proventi sostengono la partecipazione dei giovani dell'Associazione alla GMG di Seoul 2027.

${MITTENTE}

--
${PIEDE_ASTA}`;

  const html = impagina(`
  <p style="margin:0 0 14px;color:${ROSSO}"><strong>Gentile ${esc(a.nome)},</strong></p>
  <p style="margin:0 0 18px">la tua offerta per il <strong>lotto ${esc(a.lotto)}</strong>, ${esc(a.titolo)},
    è stata <strong>superata</strong>.</p>
  <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="border-collapse:collapse;margin:6px 0 22px">
    <tr><td style="${CORPO};padding:9px 0;border-bottom:1px solid ${FILO};color:${GRIGIO}">La tua offerta</td>
        <td style="${CORPO};padding:9px 0;border-bottom:1px solid ${FILO};text-align:right;white-space:nowrap">${esc(euro(a.tua))}</td></tr>
    <tr><td style="${CORPO};padding:9px 0;border-bottom:1px solid ${FILO};color:${GRIGIO}">Offerta più alta ora</td>
        <td style="${CORPO};padding:9px 0;border-bottom:1px solid ${FILO};text-align:right;white-space:nowrap;color:${ROSSO}"><strong>${esc(euro(a.massima))}</strong></td></tr>
    <tr><td style="${CORPO};padding:9px 0;color:${GRIGIO}">Per rilanciare, almeno</td>
        <td style="${CORPO};padding:9px 0;text-align:right;white-space:nowrap">${esc(euro(a.minima))}</td></tr></table>
  <p style="margin:0 0 22px">Le pre-offerte sono aperte fino a <strong>${esc(chiude)}</strong>.</p>
  <table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 24px"><tr>
    <td style="background:${INCHIOSTRO};border-radius:4px"><a href="${esc(link)}"
      style="display:inline-block;padding:12px 22px;font-family:${FONT};font-size:17px;color:${CARTA};text-decoration:none">Vai al lotto ${esc(a.lotto)}</a></td></tr></table>
  ${riquadro("Ricorda", `Le offerte fatte <strong>restano valide e non si possono ritirare</strong>: se alla fine la tua
      sarà la più alta, ti <strong>impegna al pagamento</strong>.`)}
  ${riquadro("Asta e ritiro", `<strong>Domenica 20 dicembre, in Sede</strong>, dopo la Santa Messa delle 9 e lo scambio
      degli auguri: lì si può rilanciare di persona e si ritirano gli oggetti.`)}
  <p style="margin:22px 0 22px">I proventi sostengono la partecipazione dei giovani dell'Associazione alla
    <strong>GMG di Seoul 2027</strong>.</p>
  <p style="margin:0">${esc(MITTENTE)}</p>`, PIEDE_ASTA);

  return { subject: `La tua offerta per il lotto ${a.lotto} è stata superata`, text: testo, html };
}

function avviso(p: Preordine, nota: string) {
  nota = nota ? `ATTENZIONE: ${nota}\n\n` : "";
  const testo = `${nota}Nuovo pre-ordine il ${new Date(p.creato_il).toLocaleString("it-IT", { timeZone: "Europe/Rome" })}

${p.nome} ${p.cognome}
Email: ${p.email}
Telefono: ${p.telefono || "-"}
Note: ${p.note || "-"}

${righeTesto(p)}

Apri questo pre-ordine nel gestionale:
${GESTIONALE}#${p.id}

Tutti i pre-ordini: ${GESTIONALE}`;
  return {
    subject: `Nuovo pre-ordine: ${p.nome} ${p.cognome}, ${p.pezzi} ${p.pezzi === 1 ? "pezzo" : "pezzi"}, ${euro(p.totale)}`,
    text: testo,
  };
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("Metodo non consentito", { status: 405 });
  if (!uguali(req.headers.get("x-segreto") ?? "", env("WEBHOOK_SECRET"))) {
    return new Response("Non autorizzato", { status: 401 });
  }

  let corpo: Record<string, unknown>;
  try {
    corpo = await req.json();
  } catch {
    return new Response("Richiesta non valida", { status: 400 });
  }
  const gmail = env("GMAIL_USER");
  const posta = nodemailer.createTransport({
    host: "smtp.gmail.com",
    port: 465,   // le Edge Function non possono usare le porte 25 e 587
    secure: true,
    auth: { user: gmail, pass: env("GMAIL_APP_PASSWORD") },
  });
  const da = `"${MITTENTE}" <${gmail}>`;
  const avvisi = env("MAIL_AVVISI").split(",").map((s) => s.trim()).filter(Boolean);

  // Asta: { tipo: "offerta_superata", nome, email, lotto, titolo, tua, massima, minima, chiusura }
  if (corpo.tipo === "offerta_superata") {
    const a = corpo as unknown as Superata;
    if (!a.email || !a.lotto) return new Response("Richiesta non valida", { status: 400 });
    let esitoAsta: string;
    try {
      await posta.sendMail({ from: da, to: a.email, replyTo: avvisi[0] ?? gmail, ...superata(a) });
      esitoAsta = "inviata";
    } catch (e) {
      esitoAsta = (e as Error).message || "errore sconosciuto";
    }
    console.log(JSON.stringify({ asta: a.lotto, avviso: esitoAsta }));
    return Response.json({ avviso: esitoAsta });
  }

  // Pre-ordini: { preordine, conferma: bool, avviso: bool, nota: testo da mettere in cima all'avviso }
  let p: Preordine, vuole: { conferma: boolean; avviso: boolean; nota: string };
  try {
    p = corpo.preordine as Preordine;
    vuole = { conferma: !!corpo.conferma, avviso: !!corpo.avviso, nota: String(corpo.nota ?? "") };
    if (!p?.email || !Array.isArray(p.righe)) throw new Error();
  } catch {
    return new Response("Richiesta non valida", { status: 400 });
  }

  // Per ogni email: "inviata", oppure il messaggio d'errore. Assente se non richiesta.
  const esito: { conferma?: string; avviso?: string } = {};
  if (vuole.conferma) {
    try {
      await posta.sendMail({ from: da, to: p.email, replyTo: avvisi[0] ?? gmail, ...conferma(p) });
      esito.conferma = "inviata";
    } catch (e) {
      esito.conferma = (e as Error).message || "errore sconosciuto";
    }
  }
  if (vuole.avviso) {
    let nota = vuole.nota;
    if (esito.conferma && esito.conferma !== "inviata") {
      nota = [nota, `la conferma a ${p.email} non è partita (${esito.conferma}); il sistema riprova da solo.`]
        .filter(Boolean).join(" ");
    }
    try {
      await posta.sendMail({ from: da, to: avvisi, replyTo: p.email, ...avviso(p, nota) });
      esito.avviso = "inviata";
    } catch (e) {
      esito.avviso = (e as Error).message || "errore sconosciuto";
    }
  }

  console.log(JSON.stringify({ preordine: p.id, ...esito }));   // niente dati personali nei log
  return Response.json(esito);
});
