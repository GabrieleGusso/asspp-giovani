/* Gestione dei pre-ordini: pagina riservata agli amministratori.
   Accesso con email e password di Supabase Auth; quello che si vede e si puo
   fare lo decidono le regole RLS in gestione.sql, non questa pagina. */
(function(){
  "use strict";

  var SUPABASE_URL = "https://yjccxzgincnywepxspkh.supabase.co";
  var SUPABASE_KEY = "sb_publishable_Twj2f91gzL603YbBySManA_O7e2gv1V";
  var TAGLIE = ["S","M","L","XL","2XL"];
  var CHIAVE_SESSIONE = "sspp-gestione";

  var sessione = null;     // { access_token, refresh_token, expires_at, email }
  var ordini = [];
  var listino = [];
  var vista = "da_pagare";
  var cerca = "";
  var evidenzia = null;

  function $(id){ return document.getElementById(id); }
  function el(tag, cls, testo){
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (testo != null) e.textContent = testo;
    return e;
  }
  function euro(n){ return Number(n || 0).toLocaleString("it-IT", { minimumFractionDigits:2, maximumFractionDigits:2 }) + " €"; }
  function data(s){ return s ? new Date(s).toLocaleDateString("it-IT", { day:"numeric", month:"short", year:"numeric" }) : ""; }
  function dataOra(s){ return s ? new Date(s).toLocaleString("it-IT", { day:"numeric", month:"short", hour:"2-digit", minute:"2-digit" }) : ""; }
  function oggi(){ var d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0,10); }
  // Una data scelta nel calendario diventa mezzogiorno di quel giorno, cosi non scivola sul giorno prima.
  function daCalendario(v){ return v ? new Date(v + "T12:00:00").toISOString() : new Date().toISOString(); }
  function nomeDi(o){ return (o.nome + " " + o.cognome).trim(); }
  function pezziTesto(n){ return n + (n === 1 ? " pezzo" : " pezzi"); }

  var timerMsg;
  function messaggio(testo, ko){
    var m = $("messaggio");
    m.textContent = testo; m.className = "messaggio" + (ko ? " ko" : ""); m.hidden = false;
    clearTimeout(timerMsg); timerMsg = setTimeout(function(){ m.hidden = true; }, ko ? 7000 : 3500);
  }

  /* ---------------------------------------------------------------- Sessione */

  function salvaSessione(s, ricorda){
    sessione = s;
    try{
      localStorage.removeItem(CHIAVE_SESSIONE); sessionStorage.removeItem(CHIAVE_SESSIONE);
      if (s) (ricorda ? localStorage : sessionStorage).setItem(CHIAVE_SESSIONE, JSON.stringify(s));
    }catch(e){}
  }
  function ricordata(){ try{ return !!localStorage.getItem(CHIAVE_SESSIONE); }catch(e){ return false; } }
  function leggiSessione(){
    try{
      var s = localStorage.getItem(CHIAVE_SESSIONE) || sessionStorage.getItem(CHIAVE_SESSIONE);
      return s ? JSON.parse(s) : null;
    }catch(e){ return null; }
  }
  function daRisposta(j){
    return { access_token:j.access_token, refresh_token:j.refresh_token,
             expires_at: j.expires_at || (Math.floor(Date.now()/1000) + (j.expires_in || 3600)),
             email: j.user && j.user.email };
  }

  function auth(percorso, corpo, metodo, token){
    var h = { "apikey":SUPABASE_KEY, "Content-Type":"application/json" };
    if (token) h.Authorization = "Bearer " + token;
    return fetch(SUPABASE_URL + "/auth/v1/" + percorso, { method:metodo || "POST", headers:h, body: corpo ? JSON.stringify(corpo) : undefined })
      .then(function(r){
        return r.text().then(function(t){
          var j = {}; try{ j = t ? JSON.parse(t) : {}; }catch(e){}
          if (!r.ok){
            var err = new Error(j.msg || j.error_description || j.message || ("HTTP " + r.status));
            err.status = r.status; err.codice = j.error_code || j.error; throw err;
          }
          return j;
        });
      });
  }

  var rinnovo = null;
  function rinnova(){
    if (!sessione || !sessione.refresh_token) return Promise.reject(new Error("sessione scaduta"));
    if (!rinnovo){
      var ricorda = ricordata();
      rinnovo = auth("token?grant_type=refresh_token", { refresh_token:sessione.refresh_token })
        .then(function(j){ salvaSessione(daRisposta(j), ricorda); })
        .finally(function(){ rinnovo = null; });
    }
    return rinnovo;
  }
  function tokenValido(){
    if (!sessione) return Promise.reject(new Error("non collegato"));
    if (sessione.expires_at - 60 > Date.now()/1000) return Promise.resolve(sessione.access_token);
    return rinnova().then(function(){ return sessione.access_token; });
  }

  // Chiamata alla REST API con il token di chi e collegato; se scade, rinnova e riprova una volta.
  function api(percorso, opzioni, giaRiprovato){
    opzioni = opzioni || {};
    return tokenValido().then(function(token){
      var h = { "apikey":SUPABASE_KEY, "Authorization":"Bearer " + token };
      if (opzioni.body) h["Content-Type"] = "application/json";
      if (opzioni.prefer) h.Prefer = opzioni.prefer;
      return fetch(SUPABASE_URL + "/rest/v1/" + percorso, {
        method: opzioni.method || "GET", headers:h,
        body: opzioni.body ? JSON.stringify(opzioni.body) : undefined
      });
    }).then(function(r){
      if (r.status === 401 && !giaRiprovato){
        return rinnova().then(function(){ return api(percorso, opzioni, true); });
      }
      return r.text().then(function(t){
        var j = null; try{ j = t ? JSON.parse(t) : null; }catch(e){}
        if (!r.ok){
          if (r.status === 401) esci(true);
          throw new Error((j && (j.message || j.hint)) || ("HTTP " + r.status));
        }
        return j;
      });
    });
  }

  function mostra(quale){
    $("v-accesso").hidden = quale !== "accesso";
    $("v-nuova").hidden = quale !== "nuova";
    $("v-gestione").hidden = quale !== "gestione";
  }

  function entra(){
    return api("rpc/is_admin", { method:"POST", body:{} }).then(function(ok){
      if (ok !== true){
        esci(true);
        var e = $("a-errore");
        e.textContent = "Questo account non è abilitato alla gestione dei pre-ordini."; e.hidden = false;
        return;
      }
      $("g-chi").textContent = sessione.email || "";
      mostra("gestione");
      return carica();
    });
  }

  function esci(silenzioso){
    var s = sessione;
    salvaSessione(null);
    ordini = [];
    if (s && !silenzioso) auth("logout", null, "POST", s.access_token).catch(function(){});
    $("a-pwd").value = "";
    mostra("accesso");
  }

  $("f-accesso").addEventListener("submit", function(ev){
    ev.preventDefault();
    var email = $("a-email").value.trim(), pwd = $("a-pwd").value, err = $("a-errore");
    err.hidden = true;
    if (!email || !pwd){ err.textContent = "Servono email e password."; err.hidden = false; return; }
    $("a-entra").disabled = true;
    auth("token?grant_type=password", { email:email, password:pwd })
      .then(function(j){ salvaSessione(daRisposta(j), $("a-ricorda").checked); $("a-pwd").value = ""; return entra(); })
      .catch(function(e){
        err.textContent = e.status === 400 ? "Email o password non corrette." :
                          e.status === 429 ? "Troppi tentativi: riprova tra qualche minuto." :
                          "Accesso non riuscito: " + e.message;
        err.hidden = false;
      })
      .finally(function(){ $("a-entra").disabled = false; });
  });

  $("a-dimenticata").addEventListener("click", function(){
    var email = $("a-email").value.trim(), err = $("a-errore");
    if (!email){ err.textContent = "Scrivi prima la tua email, poi premi di nuovo «Password dimenticata?»."; err.hidden = false; return; }
    var dove = location.origin + location.pathname;
    auth("recover?redirect_to=" + encodeURIComponent(dove), { email:email })
      .then(function(){ err.hidden = true; messaggio("Se l'indirizzo è abilitato, ti arriva un'email con il link per scegliere una nuova password."); })
      .catch(function(e){ err.textContent = "Invio non riuscito: " + e.message; err.hidden = false; });
  });

  $("f-nuova").addEventListener("submit", function(ev){
    ev.preventDefault();
    var p1 = $("n-pwd").value, p2 = $("n-pwd2").value, err = $("n-errore");
    err.hidden = true;
    if (p1.length < 12){ err.textContent = "La password deve avere almeno 12 caratteri."; err.hidden = false; return; }
    if (p1 !== p2){ err.textContent = "Le due password non coincidono."; err.hidden = false; return; }
    tokenValido()
      .then(function(t){ return auth("user", { password:p1 }, "PUT", t); })
      .then(function(){ $("n-pwd").value = $("n-pwd2").value = ""; messaggio("Password aggiornata."); return entra(); })
      .catch(function(e){ err.textContent = "Non riuscito: " + e.message; err.hidden = false; });
  });

  $("g-password").addEventListener("click", function(){ mostra("nuova"); });
  $("g-esci").addEventListener("click", function(){ esci(false); });
  $("g-aggiorna").addEventListener("click", function(){
    (sezione === "asta" ? caricaAsta().then(disegna) : carica()).then(function(){ messaggio("Elenco aggiornato."); });
  });

  /* ---------------------------------------------------------------- Dati */

  function carica(){
    return Promise.all([
      api("preordini?select=*&order=creato_il.desc"),
      api("listino?select=*&order=ordine")
    ]).then(function(r){
      ordini = r[0] || []; listino = r[1] || [];
      if (evidenzia) mostraOrdine(); else disegna();
    }).catch(function(e){ messaggio("Non riesco a leggere i pre-ordini: " + e.message, true); });
  }

  // Apre la linguetta giusta e porta in vista il pre-ordine del link nell'email di avviso.
  function mostraOrdine(){
    var o = trova(evidenzia);
    evidenzia = null;
    if (!o){ disegna(); messaggio("Pre-ordine non trovato: forse è stato eliminato.", true); return; }
    vista = categoria(o); cerca = ""; $("g-cerca").value = "";
    disegna();
    var nodo = document.querySelector('[data-id="' + o.id + '"]');
    if (nodo){ nodo.classList.add("evidenza"); nodo.scrollIntoView({ block:"center" }); }
  }
  window.addEventListener("hashchange", function(){
    var h = location.hash.slice(1);
    if (/^[0-9a-f-]{36}$/i.test(h) && !$("v-gestione").hidden){ evidenzia = h.toLowerCase(); mostraOrdine(); }
  });

  function trova(id){ for (var i = 0; i < ordini.length; i++) if (ordini[i].id === id) return ordini[i]; return null; }

  function categoria(o){
    if (o.archiviato_il) return "archiviati";
    if (!o.pagato_il) return "da_pagare";
    if (!o.ritirato_il) return "da_ritirare";
    return "completati";
  }

  var VISTE = [
    { id:"da_pagare",   nome:"Da pagare" },
    { id:"da_ritirare", nome:"Da ritirare" },
    { id:"completati",  nome:"Completati" },
    { id:"tutti",       nome:"Tutti" },
    { id:"archiviati",  nome:"Archiviati" },
    { id:"articoli",    nome:"Per articolo" },
    { id:"catalogo",    nome:"Catalogo" }
  ];

  function inVista(o, v){
    if (v === "tutti" || v === "articoli" || v === "catalogo") return !o.archiviato_il;
    return categoria(o) === v;
  }
  function corrisponde(o){
    if (!cerca) return true;
    var t = [o.nome, o.cognome, o.email, o.telefono, o.note, o.note_interne].join(" ").toLowerCase();
    return cerca.split(/\s+/).every(function(p){ return t.indexOf(p) >= 0; });
  }
  function visibili(){ return ordini.filter(function(o){ return inVista(o, vista) && corrisponde(o); }); }

  /* ---------------------------------------------------------------- Disegno */

  function disegna(){
    if (sezione === "asta"){ disegnaAsta(); return; }
    $("g-linguette").hidden = false; $("g-csv").textContent = "Scarica CSV";
    disegnaCifre();
    disegnaLinguette();
    var box = $("g-elenco");
    box.textContent = "";
    var tabella = vista === "articoli" || vista === "catalogo";
    $("g-csv").hidden = tabella;
    $("g-cerca").hidden = tabella;
    if (vista === "articoli"){ box.appendChild(tabellaArticoli()); return; }
    if (vista === "catalogo"){ box.appendChild(catalogo()); return; }
    var lista = visibili();
    if (!lista.length){
      box.appendChild(el("div", "vuoto", cerca ? "Nessun pre-ordine corrisponde alla ricerca." : "Nessun pre-ordine qui."));
      return;
    }
    lista.forEach(function(o){ box.appendChild(scheda(o)); });
  }

  function disegnaCifre(){
    var attivi = ordini.filter(function(o){ return !o.archiviato_il; });
    function somma(a){ return a.reduce(function(s,o){ return s + Number(o.totale); }, 0); }
    var daPagare = attivi.filter(function(o){ return !o.pagato_il; });
    var pagati = attivi.filter(function(o){ return o.pagato_il; });
    var daRitirare = pagati.filter(function(o){ return !o.ritirato_il; });
    var pezzi = attivi.reduce(function(s,o){ return s + o.pezzi; }, 0);
    var c = [
      [attivi.length, "pre-ordini, " + pezziTesto(pezzi)],
      [euro(somma(attivi)), "totale dei pre-ordini"],
      [euro(somma(pagati)), "incassato, " + pagati.length + " pagati"],
      [euro(somma(daPagare)), "da incassare, " + daPagare.length + " in attesa"],
      [daRitirare.length, "pagati da ritirare"]
    ];
    var box = $("g-cifre"); box.textContent = "";
    c.forEach(function(x){
      var d = el("div", "cifra");
      d.appendChild(el("div", "v", String(x[0])));
      d.appendChild(el("div", "d", x[1]));
      box.appendChild(d);
    });
  }

  function disegnaLinguette(){
    var box = $("g-linguette"); box.textContent = "";
    VISTE.forEach(function(v){
      var b = el("button", "linguetta", v.nome);
      b.type = "button";
      b.setAttribute("aria-pressed", v.id === vista ? "true" : "false");
      if (v.id !== "articoli" && v.id !== "catalogo"){
        var n = ordini.filter(function(o){ return inVista(o, v.id); }).length;
        b.appendChild(el("span", "n", String(n)));
      }
      b.addEventListener("click", function(){ vista = v.id; disegna(); });
      box.appendChild(b);
    });
  }

  function stato(testo, tipo){ return el("span", "stato " + (tipo || ""), testo); }

  function scheda(o){
    var a = el("article", "ordine");
    a.setAttribute("data-id", o.id);

    var capo = el("div", "capo");
    capo.appendChild(el("h3", null, nomeDi(o)));
    capo.appendChild(el("span", "quando", dataOra(o.creato_il)));
    capo.appendChild(el("span", "tot", euro(o.totale)));
    a.appendChild(capo);

    var cont = el("div", "contatti");
    var m = el("a", null, o.email); m.href = "mailto:" + o.email; cont.appendChild(m);
    if (o.telefono){ var t = el("a", null, o.telefono); t.href = "tel:" + o.telefono.replace(/[^\d+]/g, ""); cont.appendChild(t); }
    cont.appendChild(el("span", null, pezziTesto(o.pezzi)));
    a.appendChild(cont);

    var st = el("div", "stati");
    st.appendChild(o.pagato_il ? stato("Pagato il " + data(o.pagato_il), "ok") : stato("Da pagare", "attesa"));
    if (o.ritirato_il) st.appendChild(stato("Ritirato il " + data(o.ritirato_il), "ok"));
    else if (o.pagato_il) st.appendChild(stato("Da ritirare", "attesa"));
    if (o.archiviato_il) st.appendChild(stato("Archiviato il " + data(o.archiviato_il)));
    if (o.conferma_stato === "inviata") st.appendChild(stato("Conferma inviata"));
    else if (o.conferma_stato === "saltata") st.appendChild(stato("Conferma non inviata: forse un doppione", "ko"));
    else if (o.email_errore) st.appendChild(stato("Conferma non partita: " + o.email_errore.slice(0, 80), "ko"));
    else st.appendChild(stato("Conferma in invio"));
    if (o.modificato_il) st.appendChild(stato("Modificato il " + data(o.modificato_il)));
    a.appendChild(st);

    var ul = el("ul", "righe");
    (o.righe || []).forEach(function(r){
      var li = el("li");
      li.appendChild(el("span", null, r.nome + (r.taglia ? " · taglia " + r.taglia : "")));
      var q = el("span", "num");
      q.appendChild(el("span", "q", "×" + r.qta + "  "));
      q.appendChild(document.createTextNode(euro(r.totale)));
      li.appendChild(q);
      ul.appendChild(li);
    });
    a.appendChild(ul);

    if (o.note){ var n = el("p", "nota-ordine"); n.appendChild(el("b", null, "Note")); n.appendChild(document.createTextNode(o.note)); a.appendChild(n); }
    if (o.note_interne){ var ni = el("p", "nota-ordine"); ni.appendChild(el("b", null, "Interne")); ni.appendChild(document.createTextNode(o.note_interne)); a.appendChild(ni); }

    var az = el("div", "azioni");
    function bottone(testo, fn, cls){ var b = el("button", "btn " + (cls || ""), testo); b.type = "button"; b.addEventListener("click", fn); az.appendChild(b); return b; }

    if (!o.archiviato_il){
      if (!o.pagato_il) bottone("Segna pagato", function(){ segnaPagato(o); }, "pieno");
      else if (!o.ritirato_il) bottone("Segna ritirato", function(){ segnaRitirato(o); }, "pieno");
      bottone("Modifica", function(){ apriModifica(o); });
      if (o.pagato_il) bottone("Togli pagato", function(){ togliPagato(o); });
      if (o.ritirato_il) bottone("Togli ritirato", function(){ togliRitirato(o); });
      bottone("Rinvia conferma", function(){ rinviaConferma(o); });
      az.appendChild(el("span", "spazio"));
      bottone("Storico", function(ev){ storico(o, a, ev.currentTarget); });
      bottone("Archivia", function(){ archivia(o); });
    } else {
      bottone("Ripristina", function(){ ripristina(o); }, "pieno");
      az.appendChild(el("span", "spazio"));
      bottone("Storico", function(ev){ storico(o, a, ev.currentTarget); });
      bottone("Elimina definitivamente", function(){ elimina(o); }, "pericolo");
    }
    a.appendChild(az);
    return a;
  }

  function tabellaArticoli(){
    var mappa = {}, ordine = [];
    var pos = {}; listino.forEach(function(p, i){ pos[p.id] = i; });
    ordini.filter(function(o){ return !o.archiviato_il; }).forEach(function(o){
      (o.righe || []).forEach(function(r){
        var k = r.id + "|" + (r.taglia || "");
        if (!mappa[k]){ mappa[k] = { id:r.id, nome:r.nome, taglia:r.taglia || "", pezzi:0, pagati:0, ritirati:0, valore:0 }; ordine.push(k); }
        var x = mappa[k];
        x.pezzi += r.qta; x.valore += Number(r.totale);
        if (o.pagato_il) x.pagati += r.qta;
        if (o.ritirato_il) x.ritirati += r.qta;
      });
    });
    ordine.sort(function(a, b){
      var A = mappa[a], B = mappa[b];
      return (pos[A.id] - pos[B.id]) || (TAGLIE.indexOf(A.taglia) - TAGLIE.indexOf(B.taglia));
    });
    if (!ordine.length) return el("div", "vuoto", "Ancora nessun articolo pre-ordinato.");
    var t = el("table", "tabella");
    var th = el("thead"), tr = el("tr");
    [["Articolo"],["Taglia"],["Pezzi","n"],["Di cui pagati","n"],["Ritirati","n"],["Valore","n"]].forEach(function(c){ tr.appendChild(el("th", c[1], c[0])); });
    th.appendChild(tr); t.appendChild(th);
    var tb = el("tbody"), tot = { pezzi:0, pagati:0, ritirati:0, valore:0 };
    ordine.forEach(function(k){
      var x = mappa[k], r = el("tr");
      r.appendChild(el("td", null, x.nome));
      r.appendChild(el("td", null, x.taglia || "—"));
      r.appendChild(el("td", "n", String(x.pezzi)));
      r.appendChild(el("td", "n", String(x.pagati)));
      r.appendChild(el("td", "n", String(x.ritirati)));
      r.appendChild(el("td", "n", euro(x.valore)));
      tot.pezzi += x.pezzi; tot.pagati += x.pagati; tot.ritirati += x.ritirati; tot.valore += x.valore;
      tb.appendChild(r);
    });
    t.appendChild(tb);
    var tf = el("tfoot"), rf = el("tr");
    rf.appendChild(el("td", null, "Totale")); rf.appendChild(el("td"));
    rf.appendChild(el("td", "n", String(tot.pezzi))); rf.appendChild(el("td", "n", String(tot.pagati)));
    rf.appendChild(el("td", "n", String(tot.ritirati))); rf.appendChild(el("td", "n", euro(tot.valore)));
    tf.appendChild(rf); t.appendChild(tf);
    return t;
  }

  // Quali articoli compaiono sulla pagina pubblica.
  // Campo per cambiare un prezzo: il pulsante Salva compare solo se il valore
  // cambia, e salva(nuovo) decide (con conferma) se applicarlo.
  function campoPrezzo(opz){
    var box = el("div", "campo-prezzo");
    var inp = el("input"); inp.type = "text"; inp.inputMode = opz.interi ? "numeric" : "decimal";
    inp.setAttribute("aria-label", opz.etichetta);
    function mostra(v){ return opz.interi ? String(Number(v)) : Number(v).toFixed(2).replace(".", ","); }
    inp.value = mostra(opz.valore);
    var salva = el("button", "btn piccolo pieno", "Salva"); salva.type = "button"; salva.hidden = true;
    box.appendChild(salva); box.appendChild(inp); box.appendChild(el("span", null, "€"));
    function leggi(){
      var t = inp.value.trim().replace(/\s/g, "").replace(",", ".");
      if (!(opz.interi ? /^\d+$/ : /^\d+(\.\d{1,2})?$/).test(t)) return null;
      return Number(t);
    }
    inp.addEventListener("input", function(){
      var n = leggi();
      salva.hidden = n === Number(opz.valore);
      inp.setCustomValidity(n == null ? (opz.interi ? "Scrivi un importo in euro interi." : "Scrivi un importo, per esempio 25 o 25,50.") : "");
    });
    function invia(){
      var n = leggi();
      if (n == null){ inp.reportValidity(); return; }
      if (n === Number(opz.valore)) return;
      opz.salva(n).then(function(fatto){ if (!fatto){ inp.value = mostra(opz.valore); salva.hidden = true; } });
    }
    salva.addEventListener("click", invia);
    inp.addEventListener("keydown", function(ev){
      if (ev.key === "Enter"){ ev.preventDefault(); invia(); }
      if (ev.key === "Escape"){ inp.value = mostra(opz.valore); salva.hidden = true; }
    });
    box.addEventListener("click", function(ev){ ev.stopPropagation(); });
    return box;
  }

  // Nome di un lotto: si legge per intero; box.modifica() apre il campo, Salva
  // (o Invio) chiede conferma, Annulla (o Esc) torna com'era.
  function campoNome(opz){
    var box = el("div", "campo-nome");
    function vista(){
      box.textContent = "";
      box.appendChild(el("span", "num", opz.numero + " ·"));
      box.appendChild(el("span", "testo", opz.valore));
    }
    function modifica(){
      box.textContent = "";
      box.appendChild(el("span", "num", opz.numero + " ·"));
      var inp = el("textarea"); inp.rows = 2; inp.maxLength = 200; inp.value = opz.valore;
      inp.setAttribute("aria-label", "Nome del lotto " + opz.numero);
      var salva = el("button", "btn piccolo pieno", "Salva"); salva.type = "button";
      var annulla = el("button", "btn piccolo", "Annulla"); annulla.type = "button";
      var tasti = el("div", "tasti"); tasti.appendChild(salva); tasti.appendChild(annulla);
      box.appendChild(inp); box.appendChild(tasti);
      function leggi(){ return inp.value.replace(/\s+/g, " ").trim(); }
      function invia(){
        var t = leggi();
        if (t.length < 2){ inp.setCustomValidity("Scrivi un nome di almeno 2 caratteri."); inp.reportValidity(); return; }
        if (t === opz.valore){ vista(); return; }
        opz.salva(t).then(function(fatto){ if (!fatto) vista(); });
      }
      inp.addEventListener("input", function(){ inp.setCustomValidity(""); });
      salva.addEventListener("click", invia);
      annulla.addEventListener("click", vista);
      inp.addEventListener("keydown", function(ev){
        if (ev.key === "Enter"){ ev.preventDefault(); invia(); }
        if (ev.key === "Escape"){ ev.preventDefault(); vista(); }
      });
      inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length);
    }
    box.addEventListener("click", function(ev){ if (box.querySelector("textarea")) ev.stopPropagation(); });
    box.modifica = modifica;
    vista();
    return box;
  }

  function catalogo(){
    var pezzi = {};
    ordini.filter(function(o){ return !o.archiviato_il; }).forEach(function(o){
      (o.righe || []).forEach(function(r){ pezzi[r.id] = (pezzi[r.id] || 0) + r.qta; });
    });
    var box = el("div");
    box.appendChild(el("p", "muto", "Scegli quali articoli compaiono nella pagina dei pre-ordini e a che prezzo. Un articolo nascosto non si può più ordinare, ma i pre-ordini già fatti restano e si possono modificare. Un nuovo prezzo vale per i pre-ordini da quel momento: quelli già fatti tengono il prezzo di allora."));
    var t = el("table", "tabella");
    var tr = el("tr");
    [["Articolo"],["Prezzo","n"],["Pezzi pre-ordinati","n"],["Sulla pagina"]].forEach(function(c){ tr.appendChild(el("th", c[1], c[0])); });
    var th = el("thead"); th.appendChild(tr); t.appendChild(th);
    var tb = el("tbody");
    listino.forEach(function(p){
      var r = el("tr");
      r.appendChild(el("td", null, p.nome));
      var tdp = el("td", "n");
      tdp.appendChild(campoPrezzo({ valore:p.prezzo, etichetta:"Prezzo di " + p.nome, salva:function(nuovo){
        return chiedi({ titolo:"Cambiare il prezzo di «" + p.nome + "»?",
                        dettagli:["da " + euro(p.prezzo) + " a " + euro(nuovo)],
                        testo:"Il nuovo prezzo compare subito sulla pagina e vale per i pre-ordini da adesso." +
                          (pezzi[p.id] ? " I " + pezzi[p.id] + " pezzi già pre-ordinati restano al prezzo di allora, anche se modifichi quei pre-ordini." : ""),
                        bottone:"Cambia prezzo" })
          .then(function(ok){
            if (!ok) return false;
            return api("listino?id=eq." + encodeURIComponent(p.id), { method:"PATCH", body:{ prezzo:nuovo }, prefer:"return=representation" })
              .then(function(res){
                if (!res || !res.length) throw new Error("modifica non permessa");
                p.prezzo = res[0].prezzo; disegna();
                messaggio("Prezzo di " + p.nome + " ora " + euro(p.prezzo) + ".");
                return true;
              })
              .catch(function(e){ messaggio("Non salvato: " + e.message, true); return false; });
          });
      }}));
      r.appendChild(tdp);
      r.appendChild(el("td", "n", String(pezzi[p.id] || 0)));
      var td = el("td"), lab = el("label", "spunta"), cb = el("input");
      cb.type = "checkbox"; cb.checked = !!p.attivo;
      lab.appendChild(cb); lab.appendChild(el("span", null, p.attivo ? "Visibile" : "Nascosto"));
      cb.addEventListener("change", function(){
        var mostra = cb.checked;
        cb.checked = !mostra;   // cambia davvero solo dopo la conferma
        chiedi({ titolo: mostra ? "Mostrare «" + p.nome + "»?" : "Nascondere «" + p.nome + "»?",
                 testo: mostra ? "Compare di nuovo nella pagina dei pre-ordini e si può ordinare."
                               : "Sparisce dalla pagina dei pre-ordini e non si può più ordinare. I " + (pezzi[p.id] || 0) + " pezzi già pre-ordinati restano.",
                 bottone: mostra ? "Mostra" : "Nascondi" })
          .then(function(ok){
            if (!ok) return;
            api("listino?id=eq." + encodeURIComponent(p.id), { method:"PATCH", body:{ attivo:mostra }, prefer:"return=representation" })
              .then(function(res){
                if (!res || !res.length) throw new Error("modifica non permessa");
                p.attivo = res[0].attivo; disegna();
                messaggio(p.attivo ? "Ora è visibile sulla pagina." : "Ora è nascosto dalla pagina.");
              })
              .catch(function(e){ messaggio("Non salvato: " + e.message, true); });
          });
      });
      td.appendChild(lab); r.appendChild(td);
      tb.appendChild(r);
    });
    t.appendChild(tb); box.appendChild(t);
    return box;
  }

  $("g-cerca").addEventListener("input", function(){ cerca = this.value.trim().toLowerCase(); disegna(); });

  /* ---------------------------------------------------------------- Conferme */

  // Ogni modifica passa da qui: nulla cambia finche non si preme Conferma.
  // Risolve con { data, spunta } oppure null se si annulla.
  function chiedi(opz){
    var d = $("d-conferma");
    $("c-titolo").textContent = opz.titolo;
    $("c-testo").textContent = opz.testo || "";
    var det = $("c-dettagli"); det.textContent = "";
    if (opz.dettagli && opz.dettagli.length){
      var ul = el("ul"); opz.dettagli.forEach(function(x){ ul.appendChild(el("li", null, x)); });
      det.appendChild(ul); det.hidden = false;
    } else det.hidden = true;
    $("c-data-riga").hidden = !opz.data;
    $("c-data").value = oggi();
    $("c-spunta-riga").hidden = !opz.spunta;
    $("c-spunta").checked = !!opz.spuntaVal;
    $("c-spunta-testo").textContent = opz.spunta || "";
    $("c-parola-riga").hidden = !opz.parola;
    $("c-parola").value = "";
    $("c-parola-et").textContent = opz.parola ? "Per confermare scrivi " + opz.parola : "";
    $("c-motivo-riga").hidden = !opz.motivo;
    $("c-motivo").value = ""; $("c-motivo").placeholder = opz.motivo || "";
    var ok = $("c-ok");
    ok.textContent = opz.bottone || "Conferma";
    ok.className = "btn pieno" + (opz.pericolo ? " pericolo" : "");
    ok.disabled = !!(opz.parola || opz.motivo);

    return new Promise(function(risolvi){
      function suParola(){
        ok.disabled = (!!opz.parola && $("c-parola").value.trim().toUpperCase() !== opz.parola) ||
                      (!!opz.motivo && $("c-motivo").value.trim().length < 3);
      }
      function chiudi(valore){
        $("f-conferma").removeEventListener("submit", suInvio);
        $("c-annulla").removeEventListener("click", suAnnulla);
        $("c-parola").removeEventListener("input", suParola);
        $("c-motivo").removeEventListener("input", suParola);
        d.removeEventListener("cancel", suAnnulla);
        if (d.open) d.close();
        risolvi(valore);
      }
      function suInvio(ev){ ev.preventDefault(); if (!ok.disabled) chiudi({ data:$("c-data").value, spunta:$("c-spunta").checked, motivo:$("c-motivo").value.trim() }); }
      function suAnnulla(ev){ if (ev) ev.preventDefault(); chiudi(null); }
      $("f-conferma").addEventListener("submit", suInvio);
      $("c-annulla").addEventListener("click", suAnnulla);
      $("c-parola").addEventListener("input", suParola);
      $("c-motivo").addEventListener("input", suParola);
      d.addEventListener("cancel", suAnnulla);
      d.showModal();
      (opz.motivo ? $("c-motivo") : opz.parola ? $("c-parola") : $("c-annulla")).focus();
    });
  }

  function aggiorna(o, campi, okTesto){
    return api("preordini?id=eq." + encodeURIComponent(o.id), { method:"PATCH", body:campi, prefer:"return=representation" })
      .then(function(r){
        if (!r || !r.length) throw new Error("modifica non permessa");
        var i = ordini.indexOf(o); if (i >= 0) ordini[i] = r[0];
        disegna();
        messaggio(okTesto);
        return r[0];
      })
      .catch(function(e){ messaggio("Non salvato: " + e.message, true); throw e; });
  }

  function segnaPagato(o){
    chiedi({ titolo:"Segnare come pagato?", testo:nomeDi(o) + ", " + euro(o.totale) + ". Indica il giorno del pagamento (bonifico o contanti).",
             data:true, bottone:"Segna pagato" })
      .then(function(r){ if (r) aggiorna(o, { pagato_il:daCalendario(r.data) }, "Segnato come pagato.").catch(function(){}); });
  }
  function segnaRitirato(o){
    chiedi({ titolo:"Segnare come ritirato?", testo:nomeDi(o) + ", " + pezziTesto(o.pezzi) + ".", data:true, bottone:"Segna ritirato" })
      .then(function(r){ if (r) aggiorna(o, { ritirato_il:daCalendario(r.data) }, "Segnato come ritirato.").catch(function(){}); });
  }
  function togliPagato(o){
    var dett = o.ritirato_il ? ["Il pre-ordine risulta anche ritirato: quel segno resta."] : null;
    chiedi({ titolo:"Togliere il segno di pagato?", testo:nomeDi(o) + " tornerà fra i pre-ordini da pagare.", dettagli:dett, bottone:"Togli pagato" })
      .then(function(r){ if (r) aggiorna(o, { pagato_il:null }, "Segno di pagato tolto.").catch(function(){}); });
  }
  function togliRitirato(o){
    chiedi({ titolo:"Togliere il segno di ritirato?", testo:nomeDi(o) + " tornerà fra i pre-ordini da ritirare.", bottone:"Togli ritirato" })
      .then(function(r){ if (r) aggiorna(o, { ritirato_il:null }, "Segno di ritirato tolto.").catch(function(){}); });
  }
  function archivia(o){
    var dett = [];
    if (!o.pagato_il) dett.push("Non risulta pagato.");
    else if (!o.ritirato_il) dett.push("È pagato ma non ancora ritirato.");
    chiedi({ titolo:"Archiviare il pre-ordine?", testo:nomeDi(o) + ", " + euro(o.totale) +
             ". Sparisce dagli elenchi e dai conteggi, ma resta in Archiviati e si può ripristinare.",
             dettagli:dett, bottone:"Archivia" })
      .then(function(r){ if (r) aggiorna(o, { archiviato_il:new Date().toISOString() }, "Pre-ordine archiviato.").catch(function(){}); });
  }
  function ripristina(o){
    chiedi({ titolo:"Ripristinare il pre-ordine?", testo:nomeDi(o) + " torna fra i pre-ordini attivi.", bottone:"Ripristina" })
      .then(function(r){ if (r) aggiorna(o, { archiviato_il:null }, "Pre-ordine ripristinato.").catch(function(){}); });
  }
  function rinviaConferma(o){
    chiedi({ titolo:"Inviare di nuovo la conferma?", testo:"A " + o.email + " arriva di nuovo l'email di conferma con il riepilogo attuale e i dati per il pagamento, entro un paio di minuti.",
             bottone:"Invia" })
      .then(function(r){ if (r) aggiorna(o, campiRinvio(), "Conferma in invio.").catch(function(){}); });
  }
  function campiRinvio(){ return { conferma_stato:null, email_tentativi:0, email_prossimo:new Date().toISOString(), email_errore:null }; }

  function elimina(o){
    chiedi({ titolo:"Eliminare definitivamente?", pericolo:true, parola:"ELIMINA", bottone:"Elimina per sempre",
             testo:"Il pre-ordine di " + nomeDi(o) + " e tutti i suoi dati vengono cancellati dal database. Non si può annullare.",
             dettagli:["Usalo per esempio quando qualcuno chiede la cancellazione dei propri dati.",
                       "Nello storico resta solo una riga senza dati personali: data, pezzi e importo."] })
      .then(function(r){
        if (!r) return;
        api("preordini?id=eq." + encodeURIComponent(o.id), { method:"DELETE", prefer:"return=representation" })
          .then(function(res){
            if (!res || !res.length) throw new Error("cancellazione non permessa");
            ordini = ordini.filter(function(x){ return x.id !== o.id; });
            disegna(); messaggio("Pre-ordine eliminato.");
          })
          .catch(function(e){ messaggio("Non eliminato: " + e.message, true); });
      });
  }

  /* ---------------------------------------------------------------- Storico */

  var NOMI_CAMPI = { nome:"nome", cognome:"cognome", email:"email", telefono:"telefono", note:"note", righe:"articoli",
                     pagato_il:"pagato", ritirato_il:"ritirato", archiviato_il:"archiviato", note_interne:"note interne",
                     conferma_stato:"conferma" };
  function valoreLeggibile(k, v){
    if (v == null || v === "") return "—";
    if (/_il$/.test(k)) return data(v);
    if (k === "righe") return v.map(function(r){ return r.nome + (r.taglia ? " " + r.taglia : "") + " ×" + r.qta; }).join(", ");
    return String(v);
  }
  function storico(o, nodo, bottone){
    var vecchio = nodo.querySelector(".storico");
    if (vecchio){ vecchio.remove(); bottone.textContent = "Storico"; return; }
    var box = el("div", "storico", "Carico…");
    nodo.appendChild(box);
    bottone.textContent = "Chiudi storico";
    api("preordini_storico?select=*&preordine_id=eq." + encodeURIComponent(o.id) + "&order=il.desc")
      .then(function(righe){
        box.textContent = "";
        if (!righe || !righe.length){ box.textContent = "Nessuna modifica dalla pagina di gestione."; return; }
        var ul = el("ul");
        righe.forEach(function(s){
          var parti = Object.keys(s.dopo || {}).map(function(k){
            return (NOMI_CAMPI[k] || k) + ": " + valoreLeggibile(k, s.prima[k]) + " → " + valoreLeggibile(k, s.dopo[k]);
          });
          ul.appendChild(el("li", null, dataOra(s.il) + (s.chi ? ", " + s.chi : "") + " · " + (parti.join("; ") || s.azione)));
        });
        box.appendChild(ul);
      })
      .catch(function(e){ box.textContent = "Storico non disponibile: " + e.message; });
  }

  /* ---------------------------------------------------------------- Modifica */

  var inModifica = null;

  function prodotto(id){ for (var i = 0; i < listino.length; i++) if (listino[i].id === id) return listino[i]; return null; }

  // Come nel database: un articolo che era gia nel pre-ordine tiene il prezzo
  // di allora, uno aggiunto prende quello di oggi.
  function prezzoInModifica(id){
    var vecchia = inModifica && (inModifica.righe || []).filter(function(r){ return r.id === id; })[0];
    if (vecchia) return Number(vecchia.prezzo);
    var p = prodotto(id); return p ? Number(p.prezzo) : 0;
  }

  function rigaModifica(r){
    var riga = el("div", "riga-mod");
    var sel = el("select"); sel.setAttribute("aria-label", "Articolo");
    listino.forEach(function(p){
      var op = el("option", null, p.nome + " · " + euro(p.prezzo) + (p.attivo ? "" : " (nascosto)")); op.value = p.id; sel.appendChild(op);
    });
    sel.value = r.id;
    var tg = el("select"); tg.setAttribute("aria-label", "Taglia");
    var qta = el("input"); qta.type = "number"; qta.min = "1"; qta.max = "99"; qta.step = "1"; qta.value = String(r.qta || 1);
    qta.setAttribute("aria-label", "Quantità"); qta.inputMode = "numeric";
    var imp = el("span", "imp");
    var via = el("button", "via", "×"); via.type = "button"; via.setAttribute("aria-label", "Togli questa riga");

    function taglie(){
      var p = prodotto(sel.value), prima = tg.value || r.taglia;
      tg.textContent = "";
      if (p && p.taglie){
        TAGLIE.forEach(function(t){ var op = el("option", null, t); op.value = t; tg.appendChild(op); });
        tg.value = TAGLIE.indexOf(prima) >= 0 ? prima : "M";
        tg.disabled = false;
      } else {
        var op = el("option", null, "—"); op.value = ""; tg.appendChild(op); tg.disabled = true;
      }
    }
    sel.addEventListener("change", function(){ taglie(); ricalcola(); });
    qta.addEventListener("input", ricalcola);
    via.addEventListener("click", function(){ riga.remove(); ricalcola(); });
    taglie();

    riga.appendChild(sel); riga.appendChild(tg); riga.appendChild(qta); riga.appendChild(imp); riga.appendChild(via);
    riga._leggi = function(){
      var p = prodotto(sel.value), n = parseInt(qta.value, 10);
      var pr = prezzoInModifica(sel.value);
      return { id:sel.value, nome:p ? p.nome : sel.value, taglia: p && p.taglie ? tg.value : "", qta:n,
               prezzo: pr, totale: n > 0 ? pr * n : 0 };
    };
    riga._imp = imp;
    return riga;
  }

  function righeInModifica(){
    return Array.prototype.map.call($("m-righe").children, function(n){ return n._leggi(); });
  }

  function ricalcola(){
    var tot = 0;
    Array.prototype.forEach.call($("m-righe").children, function(n){
      var r = n._leggi(); n._imp.textContent = euro(r.totale); tot += r.totale;
    });
    $("m-totale").textContent = euro(tot);
  }

  function apriModifica(o){
    inModifica = o;
    $("m-titolo").textContent = "Modifica pre-ordine di " + nomeDi(o);
    $("m-nome").value = o.nome; $("m-cognome").value = o.cognome; $("m-email").value = o.email;
    $("m-tel").value = o.telefono || ""; $("m-note").value = o.note || ""; $("m-interne").value = o.note_interne || "";
    var box = $("m-righe"); box.textContent = "";
    (o.righe || []).forEach(function(r){ box.appendChild(rigaModifica(r)); });
    $("m-errore").hidden = true;
    ricalcola();
    $("d-modifica").showModal();
  }

  $("m-aggiungi").addEventListener("click", function(){
    var primo = listino.filter(function(p){ return p.attivo; })[0];
    if (!primo) return;
    var r = rigaModifica({ id:primo.id, taglia:"", qta:1 });
    $("m-righe").appendChild(r); ricalcola();
    r.querySelector("select").focus();
  });
  $("m-annulla").addEventListener("click", function(){ $("d-modifica").close(); });

  function descriviRighe(a){ return a.map(function(r){ return r.nome + (r.taglia ? " " + r.taglia : "") + " ×" + r.qta; }).join(", "); }
  function chiaveRighe(a){
    return a.map(function(r){ return r.id + "|" + (r.taglia || "") + "|" + r.qta; }).sort().join(";");
  }

  $("f-modifica").addEventListener("submit", function(ev){
    ev.preventDefault();
    var o = inModifica, err = $("m-errore");
    err.hidden = true;
    function errore(t){ err.textContent = t; err.hidden = false; }

    var righe = righeInModifica();
    // Le righe con lo stesso articolo e la stessa taglia si sommano.
    var unite = {}, ordineChiavi = [];
    for (var i = 0; i < righe.length; i++){
      var r = righe[i];
      if (!(r.qta >= 1 && r.qta <= 99)) return errore("Controlla le quantità: da 1 a 99 per riga.");
      var k = r.id + "|" + r.taglia;
      if (unite[k]){ unite[k].qta += r.qta; unite[k].totale += r.totale; }
      else { unite[k] = r; ordineChiavi.push(k); }
    }
    righe = ordineChiavi.map(function(k){ return unite[k]; });
    if (!righe.length) return errore("Il pre-ordine deve avere almeno un articolo. Per annullarlo, archivialo.");

    var nuovi = {
      nome: $("m-nome").value.trim(), cognome: $("m-cognome").value.trim(), email: $("m-email").value.trim(),
      telefono: $("m-tel").value.trim() || null, note: $("m-note").value.trim() || null,
      note_interne: $("m-interne").value.trim() || null
    };
    if (!nuovi.nome || !nuovi.cognome) return errore("Servono nome e cognome.");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(nuovi.email)) return errore("L'email non sembra valida.");

    var campi = {}, dett = [];
    var etichette = { nome:"Nome", cognome:"Cognome", email:"Email", telefono:"Telefono", note:"Note", note_interne:"Note interne" };
    Object.keys(nuovi).forEach(function(k){
      if ((o[k] || null) !== nuovi[k]){ campi[k] = nuovi[k]; dett.push(etichette[k] + ": " + (o[k] || "—") + " → " + (nuovi[k] || "—")); }
    });
    var nuovoTot = righe.reduce(function(s, r){ return s + r.totale; }, 0);
    var righeCambiate = chiaveRighe(righe) !== chiaveRighe(o.righe || []);
    if (righeCambiate){
      campi.righe = righe.map(function(r){ return { id:r.id, nome:r.nome, taglia:r.taglia, qta:r.qta, prezzo:r.prezzo, totale:r.totale }; });
      dett.push("Articoli: " + descriviRighe(o.righe || []) + " → " + descriviRighe(righe));
      if (Number(o.totale) !== nuovoTot) dett.push("Totale: " + euro(o.totale) + " → " + euro(nuovoTot));
    }
    if (!dett.length){ $("d-modifica").close(); messaggio("Nessuna modifica da salvare."); return; }
    if (o.pagato_il && righeCambiate && Number(o.totale) !== nuovoTot){
      dett.push("Attenzione: risulta già pagato " + euro(o.totale) + ". Concorda la differenza con " + nuovi.nome + ".");
    }

    $("d-modifica").close();
    var importante = righeCambiate || campi.email;
    chiedi({ titolo:"Salvare le modifiche?", testo:"Pre-ordine di " + nomeDi(o) + ".", dettagli:dett,
             spunta: "Invia a " + nuovi.email + " l'email di conferma aggiornata", spuntaVal: !!importante, bottone:"Salva" })
      .then(function(r){
        if (!r){ $("d-modifica").showModal(); return; }
        if (r.spunta){ var x = campiRinvio(); Object.keys(x).forEach(function(k){ campi[k] = x[k]; }); }
        aggiorna(o, campi, r.spunta ? "Modifiche salvate, conferma in invio." : "Modifiche salvate.")
          .catch(function(){ $("d-modifica").showModal(); });
      });
  });

  /* ---------------------------------------------------------------- Asta */

  var sezione = "preordini";
  var asta = { lotti:[], offerte:[], partecipanti:{}, caricata:false, errore:null, aperti:{} };

  function caricaAsta(){
    return Promise.all([
      api("asta_lotti?select=*&order=numero"),
      api("asta_offerte?select=*&order=importo.desc,creato_il"),
      api("asta_partecipanti?select=*"),
      api("asta_offerte_annullate?select=*&order=annullata_il.desc").catch(function(){ return []; })
    ]).then(function(r){
      asta.lotti = (r[0] || []).sort(function(a, b){ return ((a.copia_di || a.numero) - (b.copia_di || b.numero)) || (a.numero - b.numero); });
      asta.offerte = r[1] || []; asta.annullate = r[3] || [];
      asta.partecipanti = {}; (r[2] || []).forEach(function(p){ asta.partecipanti[p.user_id] = p; });
      asta.caricata = true; asta.errore = null;
    }).catch(function(e){ asta.errore = e.message; });
  }

  function scegliSezione(quale){
    sezione = quale;
    $("g-sez-preordini").setAttribute("aria-pressed", quale === "preordini" ? "true" : "false");
    $("g-sez-asta").setAttribute("aria-pressed", quale === "asta" ? "true" : "false");
    $("g-titolo").textContent = quale === "asta" ? "Gestione asta" : "Gestione pre-ordini";
    if (quale === "asta") caricaAsta().then(disegna); else disegna();
  }
  $("g-sez-preordini").addEventListener("click", function(){ scegliSezione("preordini"); });
  $("g-sez-asta").addEventListener("click", function(){ scegliSezione("asta"); });

  function offerteDi(numero){ return asta.offerte.filter(function(o){ return o.lotto === numero; }); }
  function chiDi(o){ return asta.partecipanti[o.user_id] || { nome:"?", cognome:"", email:"", telefono:"" }; }

  // Annulla un'offerta (per esempio un importo sbagliato, su richiesta di chi
  // l'ha fatta). Resta registrata fra le annullate con il motivo.
  function annullaOfferta(l, o, inTesta, seconda){
    var p = chiDi(o);
    var effetto = !inTesta ? "L'offerta più alta resta quella di adesso." :
      seconda ? "Torna in testa l'offerta di " + euro(seconda.importo) + " di " + chiDi(seconda).nome + " " + chiDi(seconda).cognome + ". Nessuna email automatica a chi l'ha fatta: se serve, avvisate voi." :
      "Il lotto resta senza offerte e si riparte dalla base di " + euro(l.base) + ".";
    chiedi({ titolo:"Annullare l'offerta?", pericolo:true, bottone:"Annulla offerta",
             dettagli:["Lotto " + l.numero + " · " + l.titolo, euro(o.importo) + " di " + p.nome + " " + p.cognome + ", " + dataOra(o.creato_il)],
             testo:"L'offerta esce dall'asta e non si può ripristinare: resta solo nell'elenco delle annullate, con il motivo. " + effetto,
             motivo:"Per esempio: importo sbagliato, ce l'ha chiesto per email il 5 dicembre" })
      .then(function(r){
        if (!r) return;
        api("rpc/asta_annulla_offerta", { method:"POST", body:{ p_id:o.id, p_motivo:r.motivo } })
          .then(function(){ messaggio("Offerta annullata."); })
          .catch(function(e){ messaggio("Non annullata: " + e.message, true); })
          .then(function(){ return caricaAsta(); }).then(disegna);
      });
  }

  // Oggetti uguali: il duplicato ha un numero nuovo, la stessa foto e offerte sue.
  function duplicaLotto(l){
    chiedi({ titolo:"Duplicare il lotto " + l.numero + "?",
             dettagli:[l.titolo, "base " + euro(l.base)],
             testo:"Serve quando ci sono più oggetti uguali: nasce un nuovo lotto, con il primo numero libero, la stessa foto, la stessa descrizione e la stessa base, e con offerte separate. Sulla pagina compare subito dopo questo. Se volete distinguerli, cambiate poi il nome con «cambia nome».",
             bottone:"Duplica" })
      .then(function(ok){
        if (!ok) return;
        api("rpc/asta_duplica_lotto", { method:"POST", body:{ p_numero:l.numero } })
          .then(function(n){ messaggio("Creato il lotto " + n + ", copia del lotto " + l.numero + "."); })
          .catch(function(e){ messaggio("Non duplicato: " + e.message, true); })
          .then(function(){ return caricaAsta(); }).then(disegna);
      });
  }
  function eliminaCopia(l){
    chiedi({ titolo:"Eliminare il lotto " + l.numero + "?", pericolo:true, bottone:"Elimina lotto",
             dettagli:[l.titolo, "copia del lotto " + l.copia_di],
             testo:"Sparisce dall'asta e dal gestionale. Si può fare solo con i lotti duplicati che non hanno offerte." })
      .then(function(ok){
        if (!ok) return;
        api("rpc/asta_elimina_copia", { method:"POST", body:{ p_numero:l.numero } })
          .then(function(){ messaggio("Lotto " + l.numero + " eliminato."); })
          .catch(function(e){ messaggio("Non eliminato: " + e.message, true); })
          .then(function(){ return caricaAsta(); }).then(disegna);
      });
  }

  function disegnaAsta(){
    $("g-linguette").hidden = true; $("g-cerca").hidden = true;
    $("g-csv").hidden = false; $("g-csv").textContent = "Scarica CSV per l'asta";
    var box = $("g-elenco"); box.textContent = "";
    var cifre = $("g-cifre"); cifre.textContent = "";
    if (asta.errore){
      box.appendChild(el("div", "vuoto", "Non riesco a leggere l'asta: " + asta.errore + ". Hai eseguito asta.sql?"));
      return;
    }
    var conOfferte = asta.lotti.filter(function(l){ return offerteDi(l.numero).length; });
    var somma = conOfferte.reduce(function(s, l){ return s + Number(offerteDi(l.numero)[0].importo); }, 0);
    var nPart = Object.keys(asta.partecipanti).length;
    var offerenti = {}; asta.offerte.forEach(function(o){ offerenti[o.user_id] = 1; });
    [[conOfferte.length + " / " + asta.lotti.length, "lotti con almeno un'offerta"],
     [euro(somma), "somma delle offerte più alte"],
     [asta.offerte.length, "offerte in tutto"],
     [nPart, "iscritti, " + Object.keys(offerenti).length + " hanno offerto"]].forEach(function(x){
      var d = el("div", "cifra"); d.appendChild(el("div", "v", String(x[0]))); d.appendChild(el("div", "d", x[1])); cifre.appendChild(d);
    });

    box.appendChild(el("p", "muto", "Le offerte non si possono modificare; si possono annullare dal dettaglio del lotto, per esempio se qualcuno ha sbagliato importo, indicando il motivo. Il nome di un lotto si cambia con «cambia nome»; con «duplica» si aggiunge un lotto uguale, per gli oggetti doppi; la base d'asta finché il lotto non ha offerte. Clicca un lotto per vedere tutte le offerte. Nomi e contatti li vedete solo voi: sulla pagina dell'asta compare solo l'importo più alto."));
    var t = el("table", "tabella"), th = el("thead"), tr = el("tr");
    [["Lotto"],["Base","n"],["Offerte","n"],["Più alta","n"],["Chi"],["Sulla pagina"]].forEach(function(c){ tr.appendChild(el("th", c[1], c[0])); });
    th.appendChild(tr); t.appendChild(th);
    var tb = el("tbody");
    asta.lotti.forEach(function(l){
      var of = offerteDi(l.numero), top = of[0];
      var r = el("tr", "lotto-riga" + (l.attivo ? "" : " spento"));
      var tdn = el("td");
      var nome = campoNome({ numero:l.numero, valore:l.titolo, salva:function(nuovo){
        return chiedi({ titolo:"Cambiare il nome del lotto " + l.numero + "?",
                        dettagli:["da «" + l.titolo + "»", "a «" + nuovo + "»"],
                        testo:"Il nuovo nome compare subito sulla pagina dell'asta, negli avvisi di offerta superata e nel CSV." +
                              (of.length ? " Chi ha già offerto lo vedrà cambiato nella sua area personale." : ""),
                        bottone:"Cambia nome" })
          .then(function(ok){
            if (!ok) return false;
            return api("asta_lotti?numero=eq." + l.numero, { method:"PATCH", body:{ titolo:nuovo }, prefer:"return=representation" })
              .then(function(res){
                if (!res || !res.length) throw new Error("modifica non permessa");
                l.titolo = res[0].titolo; disegna();
                messaggio("Nome del lotto " + l.numero + " cambiato.");
                return true;
              })
              .catch(function(e){ messaggio("Non salvato: " + e.message, true); caricaAsta().then(disegna); return false; });
          });
      }});
      tdn.appendChild(nome);
      var az = el("div", "azioni-lotto");
      var bm = el("button", "link piccolo", "cambia nome"); bm.type = "button";
      bm.setAttribute("aria-label", "Cambia il nome del lotto " + l.numero);
      bm.addEventListener("click", function(ev){ ev.stopPropagation(); nome.modifica(); });
      az.appendChild(bm);
      var bd = el("button", "link piccolo", "duplica"); bd.type = "button";
      bd.setAttribute("aria-label", "Duplica il lotto " + l.numero);
      bd.addEventListener("click", function(ev){ ev.stopPropagation(); duplicaLotto(l); });
      az.appendChild(bd);
      if (l.copia_di && !of.length){
        var be = el("button", "link piccolo pericolo", "elimina"); be.type = "button";
        be.setAttribute("aria-label", "Elimina il lotto " + l.numero);
        be.addEventListener("click", function(ev){ ev.stopPropagation(); eliminaCopia(l); });
        az.appendChild(be);
      }
      if (l.copia_di) az.appendChild(el("span", "muto", "copia del lotto " + l.copia_di));
      tdn.appendChild(az);
      r.appendChild(tdn);
      var tdb = el("td", "n");
      if (of.length){
        tdb.textContent = euro(l.base); tdb.title = "Ha già offerte: la base non si può più cambiare";
      } else {
        tdb.appendChild(campoPrezzo({ valore:l.base, interi:true, etichetta:"Base d'asta del lotto " + l.numero, salva:function(nuovo){
          if (nuovo < 1){ messaggio("La base deve essere almeno 1 €.", true); return Promise.resolve(false); }
          return chiedi({ titolo:"Cambiare la base del lotto " + l.numero + "?",
                          dettagli:[l.titolo, "da " + euro(l.base) + " a " + euro(nuovo)],
                          testo:"La nuova base compare subito sulla pagina dell'asta ed è l'offerta minima. Si può cambiare solo finché nessuno ha offerto.",
                          bottone:"Cambia base" })
            .then(function(ok){
              if (!ok) return false;
              return api("asta_lotti?numero=eq." + l.numero, { method:"PATCH", body:{ base:nuovo }, prefer:"return=representation" })
                .then(function(res){
                  if (!res || !res.length) throw new Error("modifica non permessa");
                  l.base = res[0].base; disegna();
                  messaggio("Base del lotto " + l.numero + " ora " + euro(l.base) + ".");
                  return true;
                })
                .catch(function(e){ messaggio("Non salvata: " + e.message, true); caricaAsta().then(disegna); return false; });
            });
        }}));
      }
      r.appendChild(tdb);
      r.appendChild(el("td", "n", String(of.length)));
      r.appendChild(el("td", "n", top ? euro(top.importo) : "—"));
      var tdc = el("td", "chi-offre");
      if (top){
        var p = chiDi(top);
        tdc.appendChild(el("div", null, p.nome + " " + p.cognome));
        var c = el("div");
        var tel = el("a", null, p.telefono); tel.href = "tel:" + String(p.telefono).replace(/[^\d+]/g, "");
        var em = el("a", null, p.email); em.href = "mailto:" + p.email;
        c.appendChild(tel); c.appendChild(document.createTextNode(" · ")); c.appendChild(em);
        tdc.appendChild(c);
        if (top.avviso_errore) tdc.appendChild(el("div", "stato ko", "Avviso non partito"));
      } else tdc.textContent = "—";
      r.appendChild(tdc);
      var tdv = el("td"), lab = el("label", "spunta"), cb = el("input");
      cb.type = "checkbox"; cb.checked = !!l.attivo;
      lab.appendChild(cb); lab.appendChild(el("span", null, l.attivo ? "Visibile" : "Ritirato"));
      lab.addEventListener("click", function(ev){ ev.stopPropagation(); });
      cb.addEventListener("change", function(){
        var mostra = cb.checked; cb.checked = !mostra;
        chiedi({ titolo: mostra ? "Rimettere il lotto " + l.numero + " sulla pagina?" : "Ritirare il lotto " + l.numero + " dalla pagina?",
                 testo: mostra ? "Torna visibile e si possono fare offerte." :
                        "Sparisce dalla pagina dell'asta e non si possono più fare offerte." +
                          (of.length === 1 ? " L'offerta già fatta resta registrata." : of.length ? " Le " + of.length + " offerte già fatte restano registrate." : ""),
                 bottone: mostra ? "Rimetti" : "Ritira" }).then(function(ok){
          if (!ok) return;
          api("asta_lotti?numero=eq." + l.numero, { method:"PATCH", body:{ attivo:mostra }, prefer:"return=representation" })
            .then(function(res){ if (!res || !res.length) throw new Error("modifica non permessa"); l.attivo = res[0].attivo; disegna(); messaggio(mostra ? "Lotto rimesso sulla pagina." : "Lotto ritirato dalla pagina."); })
            .catch(function(e){ messaggio("Non salvato: " + e.message, true); });
        });
      });
      tdv.appendChild(lab); r.appendChild(tdv);
      tb.appendChild(r);

      var ann = (asta.annullate || []).filter(function(a){ return a.lotto === l.numero; });
      if (of.length || ann.length){
        var dr = el("tr", "dettaglio"); dr.hidden = !asta.aperti[l.numero];
        var td = el("td"); td.colSpan = 6;
        var ol = el("ol");
        of.forEach(function(o, i){
          var p = chiDi(o);
          var li = el("li", null, euro(o.importo) + " · " + p.nome + " " + p.cognome + " · " + p.telefono + " · " + p.email + " · " + dataOra(o.creato_il) +
            (o.avviso_stato === "inviato" ? " · avvisato che è stata superata" : o.avviso_errore ? " · avviso non partito: " + o.avviso_errore : "") + " ");
          var b = el("button", "link pericolo", "Annulla offerta"); b.type = "button";
          b.addEventListener("click", function(ev){ ev.stopPropagation(); annullaOfferta(l, o, i === 0, of[1]); });
          li.appendChild(b); ol.appendChild(li);
        });
        if (of.length) td.appendChild(ol);
        if (ann.length){
          td.appendChild(el("div", "annullate-tit", "Offerte annullate"));
          var ul = el("ul", "annullate");
          ann.forEach(function(a){
            ul.appendChild(el("li", null, euro(a.importo) + " · " + a.nome + " " + a.cognome + " · " + a.email + " · fatta " + dataOra(a.creato_il) +
              " · annullata " + dataOra(a.annullata_il) + " · motivo: " + a.motivo));
          });
          td.appendChild(ul);
        }
        dr.appendChild(td); tb.appendChild(dr);
        r.addEventListener("click", function(){ asta.aperti[l.numero] = !asta.aperti[l.numero]; dr.hidden = !asta.aperti[l.numero]; });
      }
    });
    t.appendChild(tb); box.appendChild(t);
  }

  function csvAsta(){
    var righe = [["Lotto","Titolo","Base","Offerte","Offerta più alta","Nome","Cognome","Telefono","Email","Seconda offerta","Seconda: nome e cognome","Seconda: telefono"]];
    asta.lotti.forEach(function(l){
      var of = offerteDi(l.numero), a = of[0], b = of[1];
      var pa = a ? chiDi(a) : {}, pb = b ? chiDi(b) : {};
      righe.push([l.numero, l.titolo, numCsv(l.base), of.length, a ? numCsv(a.importo) : "", pa.nome || "", pa.cognome || "", pa.telefono || "", pa.email || "",
                  b ? numCsv(b.importo) : "", b ? pb.nome + " " + pb.cognome : "", pb.telefono || ""]);
    });
    return righe;
  }

  /* ---------------------------------------------------------------- CSV */

  function numCsv(n){ return Number(n).toFixed(2).replace(".", ","); }
  $("g-csv").addEventListener("click", function(){
    var lista = visibili();
    function c(v){ v = v == null ? "" : String(v); return /[";\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }
    var num = numCsv;
    if (sezione === "asta"){
      scarica(csvAsta().map(function(r){ return r.map(c).join(";"); }).join("\r\n"), "asta-" + oggi() + ".csv");
      return;
    }
    var righe = [["Data","Nome","Cognome","Email","Telefono","Articolo","Taglia","Quantità","Prezzo","Importo","Totale pre-ordine","Pagato il","Ritirato il","Note","Note interne"]];
    lista.forEach(function(o){
      (o.righe || []).forEach(function(r){
        righe.push([data(o.creato_il), o.nome, o.cognome, o.email, o.telefono, r.nome, r.taglia, r.qta, num(r.prezzo), num(r.totale),
                    num(o.totale), data(o.pagato_il), data(o.ritirato_il), o.note, o.note_interne]);
      });
    });
    // Punto e virgola e BOM: Excel in italiano lo apre gia diviso in colonne e con gli accenti giusti.
    scarica(righe.map(function(r){ return r.map(c).join(";"); }).join("\r\n"), "preordini-" + vista.replace("_","-") + "-" + oggi() + ".csv");
  });
  function scarica(testo, nome){
    var url = URL.createObjectURL(new Blob(["\ufeff" + testo], { type:"text/csv;charset=utf-8" }));
    var a = el("a"); a.href = url; a.download = nome;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function(){ URL.revokeObjectURL(url); }, 1000);
  }

  /* ---------------------------------------------------------------- Avvio */

  var hash = location.hash.slice(1);
  if (/access_token=/.test(hash)){
    // Arrivo dal link "password dimenticata": la sessione e nell'indirizzo.
    var p = {}; hash.split("&").forEach(function(x){ var i = x.indexOf("="); p[decodeURIComponent(x.slice(0,i))] = decodeURIComponent(x.slice(i+1)); });
    history.replaceState(null, "", location.pathname);
    salvaSessione({ access_token:p.access_token, refresh_token:p.refresh_token,
                    expires_at: Number(p.expires_at) || (Math.floor(Date.now()/1000) + Number(p.expires_in || 3600)) }, false);
    if (p.type === "recovery"){ mostra("nuova"); }
    else entra().catch(function(){ esci(true); });
  } else if (/error_description=/.test(hash)){
    history.replaceState(null, "", location.pathname);
    mostra("accesso");
    var e = $("a-errore"); e.textContent = "Il link non è più valido: chiedine uno nuovo."; e.hidden = false;
  } else {
    if (/^[0-9a-f-]{36}$/i.test(hash)) evidenzia = hash.toLowerCase();
    sessione = leggiSessione();
    if (sessione){
      entra().catch(function(){ esci(true); });
    } else mostra("accesso");
  }
})();
