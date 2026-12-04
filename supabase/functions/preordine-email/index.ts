// Edge Function "preordine-email" del progetto Supabase dell'Associazione.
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

function righeHtml(p: Preordine) {
  const r = p.righe.map((x) => `<tr>
      <td style="padding:6px 0">${esc(x.nome)}${x.taglia ? ` <span style="color:#5E6372">taglia ${esc(x.taglia)}</span>` : ""}</td>
      <td style="padding:6px 12px;text-align:right">x${esc(x.qta)}</td>
      <td style="padding:6px 0;text-align:right">${esc(euro(x.totale))}</td></tr>`).join("");
  return `<table style="border-collapse:collapse;width:100%;max-width:520px;font-size:15px">${r}
    <tr><td colspan="3" style="border-top:1px solid #DCD8CE;padding-top:8px;text-align:right">
      <strong>${esc(p.pezzi)} ${p.pezzi === 1 ? "pezzo" : "pezzi"}, ${esc(euro(p.totale))}</strong></td></tr></table>`;
}

const PIEDE = "Ricevi questa email perché è stato inviato un pre-ordine con il tuo indirizzo " +
  "sulla pagina del merchandising dell'Associazione. Se non sei stato tu, rispondi a " +
  "questa email e cancelleremo i dati.";

function conferma(p: Preordine) {
  const testo = `Ciao ${p.nome},

abbiamo ricevuto il tuo pre-ordine. Ecco il riepilogo:

${righeTesto(p)}

Il pre-ordine non è un acquisto, ma impegna al pagamento. Gli articoli sono garantiti a chi li pre-ordina e si ritirano in Sede da febbraio. Ti ricontatteremo per il pagamento e il ritiro.

Se hai notato un errore, rispondi a questa email.

${MITTENTE}

--
${PIEDE}`;
  const html = `<div style="font-family:Georgia,serif;color:#1A2134;line-height:1.5;max-width:560px">
  <p>Ciao ${esc(p.nome)},</p>
  <p>abbiamo ricevuto il tuo pre-ordine. Ecco il riepilogo:</p>
  ${righeHtml(p)}
  <p>Il pre-ordine non è un acquisto, ma impegna al pagamento. Gli articoli sono garantiti a chi li pre-ordina e si ritirano in Sede da febbraio. Ti ricontatteremo per il pagamento e il ritiro.</p>
  <p>Se hai notato un errore, rispondi a questa email.</p>
  <p>${esc(MITTENTE)}</p>
  <p style="font-size:12px;color:#5E6372;border-top:1px solid #DCD8CE;padding-top:10px">${esc(PIEDE)}</p>
</div>`;
  return { subject: `Il tuo pre-ordine, ${MITTENTE}`, text: testo, html };
}

function avviso(p: Preordine, nota: string) {
  nota = nota ? `ATTENZIONE: ${nota}\n\n` : "";
  const testo = `${nota}Nuovo pre-ordine il ${new Date(p.creato_il).toLocaleString("it-IT", { timeZone: "Europe/Rome" })}

${p.nome} ${p.cognome}
Email: ${p.email}
Telefono: ${p.telefono || "-"}
Note: ${p.note || "-"}

${righeTesto(p)}

Tutti i pre-ordini sono nel progetto Supabase, Table Editor > preordini.`;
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

  // { preordine, conferma: bool, avviso: bool, nota: testo da mettere in cima all'avviso }
  let p: Preordine, vuole: { conferma: boolean; avviso: boolean; nota: string };
  try {
    const corpo = await req.json();
    p = corpo.preordine;
    vuole = { conferma: !!corpo.conferma, avviso: !!corpo.avviso, nota: String(corpo.nota ?? "") };
    if (!p?.email || !Array.isArray(p.righe)) throw new Error();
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
