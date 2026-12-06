/* Asta di beneficenza: catalogo dei lotti, registrazione, pre-offerte e area personale.
   Le regole vere (importo minimo, chiusura, irrevocabilita, privacy delle offerte)
   stanno nel database, in asta.sql: questa pagina le mostra e le rispetta. */
(function(){
  "use strict";

  var SUPABASE_URL = "https://yjccxzgincnywepxspkh.supabase.co";
  var SUPABASE_KEY = "sb_publishable_Twj2f91gzL603YbBySManA_O7e2gv1V";
  var CHIAVE_SESSIONE = "sspp-asta";
  // Usata solo finche il database non risponde: quella che vale e in asta.sql.
  var CHIUSURA_RISERVA = "2026-12-19T23:59:59+01:00";

  var sessione = null;      // { access_token, refresh_token, expires_at, email }
  var profilo = null;       // riga di asta_partecipanti
  var lotti = [];
  var stato = {};           // numero -> { offerte, massima, minima_prossima }
  var mie = [];             // le mie offerte
  var chiusura = new Date(CHIUSURA_RISERVA);
  var filtro = "tutti";
  var cerca = "";
  var aperto = null;        // numero del lotto aperto nel pannello

  function $(id){ return document.getElementById(id); }
  function el(tag, cls, testo){
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (testo != null) e.textContent = testo;
    return e;
  }
  function euro(n){ return Number(n).toLocaleString("it-IT", { maximumFractionDigits:0 }) + " €"; }
  function quando(d){
    return d.toLocaleString("it-IT", { timeZone:"Europe/Rome", weekday:"long", day:"numeric", month:"long", hour:"2-digit", minute:"2-digit" });
  }
  function aperta(){ return Date.now() < chiusura.getTime(); }

  var timerMsg;
  function messaggio(testo, ko){
    var m = $("messaggio");
    m.textContent = testo; m.className = "messaggio" + (ko ? " ko" : ""); m.hidden = false;
    clearTimeout(timerMsg); timerMsg = setTimeout(function(){ m.hidden = true; }, ko ? 7000 : 4000);
  }

  /* ---------------------------------------------------------------- Sessione */

  function salvaSessione(s){
    sessione = s;
    try{ if (s) localStorage.setItem(CHIAVE_SESSIONE, JSON.stringify(s)); else localStorage.removeItem(CHIAVE_SESSIONE); }catch(e){}
  }
  function leggiSessione(){
    try{ var s = localStorage.getItem(CHIAVE_SESSIONE); return s ? JSON.parse(s) : null; }catch(e){ return null; }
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
      rinnovo = auth("token?grant_type=refresh_token", { refresh_token:sessione.refresh_token })
        .then(function(j){ var s = daRisposta(j); s.email = s.email || sessione.email; salvaSessione(s); })
        .finally(function(){ rinnovo = null; });
    }
    return rinnovo;
  }
  function token(){
    if (!sessione) return Promise.resolve(SUPABASE_KEY);
    if (sessione.expires_at - 60 > Date.now()/1000) return Promise.resolve(sessione.access_token);
    return rinnova().then(function(){ return sessione.access_token; }, function(){ esci(true); return SUPABASE_KEY; });
  }

  // REST con il token di chi e collegato, o con la chiave pubblica.
  function api(percorso, opzioni, giaRiprovato){
    opzioni = opzioni || {};
    return token().then(function(t){
      var h = { "apikey":SUPABASE_KEY, "Authorization":"Bearer " + t };
      if (opzioni.body) h["Content-Type"] = "application/json";
      if (opzioni.prefer) h.Prefer = opzioni.prefer;
      return fetch(SUPABASE_URL + "/rest/v1/" + percorso, {
        method: opzioni.method || "GET", headers:h, body: opzioni.body ? JSON.stringify(opzioni.body) : undefined
      });
    }).then(function(r){
      if (r.status === 401 && sessione && !giaRiprovato){
        return rinnova().then(function(){ return api(percorso, opzioni, true); }, function(){ esci(true); throw new Error("Sessione scaduta: accedi di nuovo."); });
      }
      return r.text().then(function(t){
        var j = null; try{ j = t ? JSON.parse(t) : null; }catch(e){}
        if (!r.ok) throw new Error((j && (j.message || j.hint)) || ("HTTP " + r.status));
        return j;
      });
    });
  }

  function esci(silenzioso){
    var s = sessione;
    salvaSessione(null); profilo = null; mie = [];
    if (s && !silenzioso) auth("logout", null, "POST", s.access_token).catch(function(){});
    disegnaConto(); disegna();
  }

  /* ---------------------------------------------------------------- Dati */

  function caricaStato(){
    return api("rpc/asta_stato", { method:"POST", body:{} }).then(function(righe){
      stato = {};
      (righe || []).forEach(function(r){
        stato[r.lotto] = { offerte:r.offerte, massima:r.massima == null ? null : Number(r.massima), minima:Number(r.minima_prossima) };
        if (r.chiusura) chiusura = new Date(r.chiusura);
      });
    });
  }
  function caricaMie(){
    if (!sessione) return Promise.resolve();
    return Promise.all([
      api("asta_partecipanti?select=*"),
      api("asta_offerte?select=id,lotto,importo,creato_il&order=creato_il.desc")
    ]).then(function(r){ profilo = (r[0] && r[0][0]) || null; mie = r[1] || []; });
  }
  // Un lotto duplicato usa la foto del lotto da cui e copiato.
  function fotoDi(l){ return "img/asta/" + String(l.copia_di || l.numero).padStart(2, "0") + ".jpg"; }
  function carica(){
    return Promise.all([
      api("asta_lotti?select=*&order=numero").then(function(l){
        // I duplicati stanno subito dopo il lotto da cui sono copiati.
        lotti = (l || []).sort(function(a, b){ return ((a.copia_di || a.numero) - (b.copia_di || b.numero)) || (a.numero - b.numero); });
      }),
      caricaStato(),
      caricaMie()
    ]).then(function(){
      $("errore-dati").hidden = true;
      disegnaConto(); disegna();
    }).catch(function(e){
      var a = $("errore-dati");
      a.textContent = "Non riusciamo a caricare i lotti in questo momento. Riprova tra poco. (" + e.message + ")";
      a.hidden = false;
      $("stato-asta").textContent = "";
    });
  }
  function aggiorna(){
    return Promise.all([caricaStato(), caricaMie()]).then(function(){ disegnaConto(); disegna(); if (aperto) riempiPannello(); });
  }

  // Aggiorna gli importi ogni minuto mentre la pagina e in primo piano.
  setInterval(function(){ if (!document.hidden && lotti.length) aggiorna().catch(function(){}); }, 60000);
  document.addEventListener("visibilitychange", function(){ if (!document.hidden && lotti.length) aggiorna().catch(function(){}); });

  function miaMassima(numero){
    var m = null;
    mie.forEach(function(o){ if (o.lotto === numero && (m == null || Number(o.importo) > m)) m = Number(o.importo); });
    return m;
  }
  // "testa", "superata" oppure null se non ho offerto
  function mioStato(numero){
    var m = miaMassima(numero);
    if (m == null) return null;
    var s = stato[numero];
    return s && s.massima != null && m >= s.massima ? "testa" : "superata";
  }
  function lotto(numero){ for (var i = 0; i < lotti.length; i++) if (lotti[i].numero === numero) return lotti[i]; return null; }

  /* ---------------------------------------------------------------- Disegno */

  function disegnaConto(){
    var s = $("stato-asta");
    s.textContent = "";
    if (aperta()){
      s.appendChild(document.createTextNode("Pre-offerte aperte fino a "));
      s.appendChild(el("strong", null, quando(chiusura)));
    } else {
      s.appendChild(el("strong", null, "Pre-offerte chiuse."));
      s.appendChild(document.createTextNode(" Ci vediamo all'asta, domenica 20 dicembre in Sede."));
    }
    $("info-chiusura").textContent = "Fino a " + quando(chiusura) + ", su ogni singolo lotto, dopo la registrazione.";
    $("reg-chiusura").textContent = quando(chiusura);

    var dentro = !!sessione;
    $("b-accedi").hidden = dentro;
    $("b-registrati").hidden = dentro;
    $("b-esci").hidden = !dentro;
    $("b-mie").hidden = !dentro;
    $("chi").hidden = !dentro;
    $("chi").textContent = profilo ? profilo.nome + " " + profilo.cognome : (sessione && sessione.email) || "";
    disegnaArea();
  }

  function disegnaArea(){
    var a = $("area");
    a.hidden = !sessione;
    if (!sessione) return;
    var dati = $("area-dati"); dati.textContent = "";
    if (profilo){
      [profilo.nome + " " + profilo.cognome, profilo.email, profilo.telefono].forEach(function(t){ dati.appendChild(el("span", null, t)); });
    } else {
      dati.appendChild(el("span", null, sessione.email || ""));
    }

    var box = $("area-offerte"); box.textContent = "";
    var intro = $("area-intro");
    if (!profilo){
      intro.textContent = "Per fare offerte completa prima i tuoi dati.";
      var b = el("button", "btn piccolo", "Completa i tuoi dati"); b.type = "button";
      b.addEventListener("click", function(){ apriDati(true); });
      box.appendChild(b);
      $("b-modifica-dati").hidden = true;
      return;
    }
    $("b-modifica-dati").hidden = false;
    $("b-elimina").hidden = mie.length > 0;

    var perLotto = {};
    mie.forEach(function(o){ (perLotto[o.lotto] = perLotto[o.lotto] || []).push(o); });
    var numeri = Object.keys(perLotto).map(Number).sort(function(a,b){ return a - b; });
    if (!numeri.length){
      intro.textContent = "Non hai ancora fatto offerte. Scegli un lotto qui sotto.";
      return;
    }
    var testa = numeri.filter(function(n){ return mioStato(n) === "testa"; });
    var impegno = testa.reduce(function(s, n){ return s + miaMassima(n); }, 0);
    intro.textContent = "Sei in testa su " + testa.length + " " + (testa.length === 1 ? "lotto" : "lotti") +
      (testa.length ? ", per " + euro(impegno) + " in tutto se nessuno rilancia" : "") +
      ". Le offerte non si possono ritirare.";

    var t = el("table", "mie"), th = el("thead"), tr = el("tr");
    [["Lotto"],["La tua offerta","n"],["Più alta","n"],["Stato"]].forEach(function(c){ tr.appendChild(el("th", c[1], c[0])); });
    th.appendChild(tr); t.appendChild(th);
    var tb = el("tbody");
    numeri.forEach(function(n){
      var l = lotto(n), r = el("tr"), st = mioStato(n);
      var td = el("td");
      if (l){
        var b = el("button", "link", n + " · " + l.titolo); b.type = "button";
        b.addEventListener("click", function(){ apri(n); });
        td.appendChild(b);
      } else td.textContent = n + " · lotto ritirato dall'asta";
      r.appendChild(td);
      r.appendChild(el("td", "n num", euro(miaMassima(n))));
      r.appendChild(el("td", "n num", stato[n] && stato[n].massima != null ? euro(stato[n].massima) : "—"));
      var ts = el("td"); ts.appendChild(el("span", "segno " + st, st === "testa" ? "Sei in testa" : "Superata"));
      r.appendChild(ts);
      tb.appendChild(r);
    });
    t.appendChild(tb); box.appendChild(t);
  }

  var FILTRI = [
    { id:"tutti", nome:"Tutti" },
    { id:"doni", nome:"Doni istituzionali" },
    { id:"vini", nome:"Vini" },
    { id:"senza", nome:"Senza offerte" },
    { id:"mie", nome:"Le mie offerte", soloDentro:true }
  ];
  function disegnaFiltri(){
    var box = $("filtri"); box.textContent = "";
    FILTRI.forEach(function(f){
      if (f.soloDentro && !sessione){ if (filtro === f.id) filtro = "tutti"; return; }
      var b = el("button", "filtro", f.nome); b.type = "button";
      b.setAttribute("aria-pressed", f.id === filtro ? "true" : "false");
      b.addEventListener("click", function(){ filtro = f.id; disegna(); });
      box.appendChild(b);
    });
  }
  function visibile(l){
    if (filtro === "doni" && !l.provenienza) return false;
    if (filtro === "vini" && !/^Vini\b/.test(l.categoria)) return false;
    if (filtro === "senza" && stato[l.numero] && stato[l.numero].offerte) return false;
    if (filtro === "mie" && miaMassima(l.numero) == null) return false;
    if (cerca){
      var t = (l.numero + " " + l.titolo + " " + l.categoria + " " + l.descrizione + " " + l.provenienza).toLowerCase();
      if (!cerca.split(/\s+/).every(function(p){ return t.indexOf(p) >= 0; })) return false;
    }
    return true;
  }

  function disegna(){
    disegnaFiltri();
    var g = $("griglia"); g.textContent = "";
    var lista = lotti.filter(visibile);
    $("titolo-catalogo").textContent = lista.length === lotti.length ? lotti.length + " lotti" : lista.length + " di " + lotti.length + " lotti";
    if (!lista.length && lotti.length){
      var v = el("li", "vuoto", "Nessun lotto corrisponde."); v.style.gridColumn = "1 / -1"; g.appendChild(v); return;
    }
    lista.forEach(function(l){ g.appendChild(scheda(l)); });
  }

  function scheda(l){
    var li = el("li");
    var b = el("button", "scheda"); b.type = "button"; b.id = "scheda-" + l.numero;
    var img = el("img"); img.src = fotoDi(l);
    img.alt = l.titolo; img.loading = "lazy"; img.decoding = "async"; img.width = 600; img.height = 800;
    b.appendChild(img);
    var c = el("div", "corpo");
    c.appendChild(el("span", "numero", "Lotto " + l.numero));
    c.appendChild(el("h3", null, l.titolo));
    var segni = el("div", "segni");
    if (l.provenienza) segni.appendChild(el("span", "segno dono", "Dono istituzionale"));
    var st = mioStato(l.numero);
    if (st) segni.appendChild(el("span", "segno " + st, st === "testa" ? "Sei in testa" : "Superata"));
    if (segni.children.length) c.appendChild(segni);
    var s = stato[l.numero], p = el("div", "prezzo");
    if (s && s.offerte){
      p.appendChild(el("span", "v", euro(s.massima)));
      p.appendChild(el("span", "e", s.offerte + (s.offerte === 1 ? " offerta" : " offerte")));
    } else {
      p.appendChild(el("span", "v", euro(l.base)));
      p.appendChild(el("span", "e", "base d'asta"));
    }
    c.appendChild(p);
    b.appendChild(c);
    b.addEventListener("click", function(){ apri(l.numero); });
    li.appendChild(b);
    return li;
  }

  $("cerca").addEventListener("input", function(){ cerca = this.value.trim().toLowerCase(); disegna(); });

  /* Schede o elenco, e il pulsante per tornare ai filtri */
  Array.prototype.forEach.call(document.querySelectorAll("[data-vista]"), function(b){
    b.addEventListener("click", function(){
      var elenco = b.getAttribute("data-vista") === "elenco";
      $("griglia").classList.toggle("elenco", elenco);
      Array.prototype.forEach.call(document.querySelectorAll("[data-vista]"), function(x){
        x.setAttribute("aria-pressed", x === b ? "true" : "false");
      });
    });
  });
  (function(){
    var su = $("su"), strumenti = $("strumenti"), finoA = $("regolamento"), atteso = false;
    var mostraSu = function(){
      atteso = false;
      var h = window.innerHeight;
      su.hidden = !(strumenti.getBoundingClientRect().bottom < 0 && finoA.getBoundingClientRect().top > h);
    };
    window.addEventListener("scroll", function(){ if (!atteso){ atteso = true; requestAnimationFrame(mostraSu); } }, { passive: true });
    su.addEventListener("click", function(e){
      e.preventDefault();
      var barra = document.querySelector(".conto");
      var y = strumenti.getBoundingClientRect().top + window.scrollY - (barra ? barra.offsetHeight : 0) - 12;
      window.scrollTo({ top: y, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
      var primo = strumenti.querySelector("button"); if (primo) primo.focus({ preventScroll: true });
    });
  })();

  /* ---------------------------------------------------------------- Pannello del lotto */

  var velo = null, ultimoFocus = null;

  function apri(numero){
    var l = lotto(numero);
    if (!l) return;
    chiudiPannello(true);
    aperto = numero;
    ultimoFocus = document.activeElement;
    velo = el("div", "velo");
    velo.setAttribute("role", "dialog"); velo.setAttribute("aria-modal", "true"); velo.setAttribute("aria-label", "Lotto " + l.numero + ", " + l.titolo);
    var pan = el("div", "pannello"); pan.style.position = "relative";
    var x = el("button", "chiudi-x", "×"); x.type = "button"; x.setAttribute("aria-label", "Chiudi");
    x.addEventListener("click", function(){ chiudiPannello(); });
    pan.appendChild(x);
    var img = el("img"); img.src = fotoDi(l); img.alt = l.titolo;
    pan.appendChild(img);
    var d = el("div", "dentro"); d.id = "pannello-dentro";
    pan.appendChild(d);
    velo.appendChild(pan);
    velo.addEventListener("click", function(e){ if (e.target === velo) chiudiPannello(); });
    document.body.appendChild(velo);
    document.body.style.overflow = "hidden";
    if (location.hash !== "#lotto-" + numero) history.replaceState(null, "", "#lotto-" + numero);
    riempiPannello();
    x.focus();
  }

  function riempiPannello(){
    var l = lotto(aperto), d = $("pannello-dentro");
    if (!l || !d) return;
    d.textContent = "";
    d.appendChild(el("p", "numero", "Lotto " + l.numero + " · " + l.categoria));
    d.appendChild(el("h2", null, l.titolo));
    d.appendChild(el("p", "descr", l.descrizione));
    if (l.provenienza) d.appendChild(el("p", "provenienza", l.provenienza));

    var s = stato[l.numero] || { offerte:0, massima:null, minima:Number(l.base) };
    var q = el("div", "quadro");
    [[euro(l.base), "Base d'asta"],
     [s.massima != null ? euro(s.massima) : "—", "Offerta più alta"],
     [String(s.offerte || 0), s.offerte === 1 ? "Offerta" : "Offerte"]].forEach(function(x){
      var c = el("div"); c.appendChild(el("b", null, x[0])); c.appendChild(el("span", null, x[1])); q.appendChild(c);
    });
    d.appendChild(q);

    var st = mioStato(l.numero);
    if (st === "testa") d.appendChild(el("p", "avvertenza", "La tua offerta di " + euro(miaMassima(l.numero)) + " è la più alta."));
    if (st === "superata") d.appendChild(el("p", "avvertenza", "La tua offerta di " + euro(miaMassima(l.numero)) + " è stata superata."));

    if (!aperta()){
      d.appendChild(el("p", "avvertenza", "Le pre-offerte sono chiuse: il lotto va all'asta domenica 20 dicembre in Sede."));
      return;
    }
    if (!sessione){
      var bb = el("div", "offerta");
      var r = el("button", "btn", "Registrati per fare un'offerta"); r.type = "button";
      r.addEventListener("click", function(){ apriAccount("registrati"); });
      var a = el("button", "btn secondario", "Accedi"); a.type = "button";
      a.addEventListener("click", function(){ apriAccount("accedi"); });
      bb.appendChild(r); bb.appendChild(a); d.appendChild(bb);
      d.appendChild(el("p", "avvertenza", "Servono nome, cognome, email e telefono. Gli altri vedono solo l'importo più alto, mai chi l'ha offerto."));
      return;
    }
    if (!profilo){
      var c2 = el("button", "btn", "Completa i tuoi dati per offrire"); c2.type = "button";
      c2.addEventListener("click", function(){ apriDati(true); });
      d.appendChild(c2);
      return;
    }

    var f = el("form", "offerta"); f.noValidate = true;
    var imp = el("label", "importo");
    var inp = el("input"); inp.type = "number"; inp.min = String(s.minima); inp.step = "1"; inp.inputMode = "numeric";
    inp.value = String(s.minima); inp.setAttribute("aria-label", "Importo dell'offerta in euro");
    imp.appendChild(inp); imp.appendChild(el("span", null, "€"));
    var ok = el("button", "btn", st === "superata" ? "Rilancia" : "Fai un'offerta"); ok.type = "submit";
    f.appendChild(imp); f.appendChild(ok);
    d.appendChild(f);
    d.appendChild(el("p", "avvertenza", "Offerta minima " + euro(s.minima) + ". L'offerta non si può ritirare e, se resta la più alta, impegna al pagamento e al ritiro in Sede il 20 dicembre."));
    var err = el("p", "errore"); err.hidden = true; err.setAttribute("role", "alert"); d.appendChild(err);

    f.addEventListener("submit", function(ev){
      ev.preventDefault();
      err.hidden = true;
      var v = Number(inp.value);
      if (!isFinite(v) || v !== Math.floor(v)){ err.textContent = "Scrivi un importo in euro interi."; err.hidden = false; return; }
      if (v < s.minima){ err.textContent = "L'offerta minima ora è " + euro(s.minima) + "."; err.hidden = false; return; }
      if (v > s.minima * 5 && v > 500){
        // Un errore di battitura costa caro: un'offerta molto alta chiede attenzione in piu.
        err.textContent = "Attenzione: " + euro(v) + " è molto più del minimo. Controlla l'importo prima di confermare."; err.hidden = false;
      }
      confermaOfferta(l, v);
    });
  }

  function chiudiPannello(silenzioso){
    if (!velo) return;
    velo.remove(); velo = null; aperto = null;
    document.body.style.overflow = "";
    if (/^#lotto-/.test(location.hash)) history.replaceState(null, "", location.pathname);
    if (!silenzioso && ultimoFocus && ultimoFocus.focus) ultimoFocus.focus();
  }
  document.addEventListener("keydown", function(e){
    if (e.key === "Escape" && velo && !document.querySelector("dialog[open]")) chiudiPannello();
  });

  /* ---------------------------------------------------------------- Conferme */

  function chiedi(opz){
    var d = $("d-conferma");
    $("c-titolo").textContent = opz.titolo;
    $("c-riepilogo").hidden = !opz.riepilogo; $("c-riepilogo").textContent = opz.riepilogo || "";
    $("c-testo").textContent = opz.testo || "";
    $("c-spunta-riga").hidden = !opz.spunta;
    $("c-spunta").checked = false;
    $("c-spunta-testo").textContent = opz.spunta || "";
    $("c-errore").hidden = true;
    var ok = $("c-ok"); ok.textContent = opz.bottone || "Conferma"; ok.disabled = !!opz.spunta;
    return new Promise(function(risolvi){
      function suSpunta(){ ok.disabled = !$("c-spunta").checked; }
      function fine(v){
        $("f-conferma").removeEventListener("submit", suInvio);
        $("c-annulla").removeEventListener("click", suAnnulla);
        $("c-spunta").removeEventListener("change", suSpunta);
        d.removeEventListener("cancel", suAnnulla);
        if (d.open) d.close();
        risolvi(v);
      }
      function suInvio(ev){ ev.preventDefault(); if (!ok.disabled) fine(true); }
      function suAnnulla(ev){ if (ev) ev.preventDefault(); fine(false); }
      $("f-conferma").addEventListener("submit", suInvio);
      $("c-annulla").addEventListener("click", suAnnulla);
      $("c-spunta").addEventListener("change", suSpunta);
      d.addEventListener("cancel", suAnnulla);
      d.showModal();
      $("c-annulla").focus();
    });
  }

  function confermaOfferta(l, importo){
    chiedi({
      titolo: "Confermi l'offerta?",
      riepilogo: euro(importo) + " per il lotto " + l.numero + ", " + l.titolo,
      testo: "Una volta inviata, l'offerta non si può ritirare né modificare. Se resta la più alta, online e all'asta in Sala, ti impegna a pagarla e a ritirare il lotto domenica 20 dicembre in Sede. Se non sei presente e in Sala qualcuno offre di più, il lotto va a chi offre di più.",
      spunta: "Ho capito e confermo l'offerta di " + euro(importo) + ".",
      bottone: "Offri " + euro(importo)
    }).then(function(si){
      if (!si) return;
      api("rpc/asta_offri", { method:"POST", body:{ p_lotto:l.numero, p_importo:importo } })
        .then(function(){
          messaggio("Offerta registrata: " + euro(importo) + " per il lotto " + l.numero + ".");
          return aggiorna();
        })
        .catch(function(e){
          messaggio(e.message, true);
          aggiorna().catch(function(){});
        });
    });
  }

  /* ---------------------------------------------------------------- Account */

  function mostraScheda(quale){
    $("t-registrati").setAttribute("aria-selected", quale === "registrati" ? "true" : "false");
    $("t-accedi").setAttribute("aria-selected", quale === "accedi" ? "true" : "false");
    $("f-registrati").hidden = quale !== "registrati";
    $("f-accedi").hidden = quale !== "accedi";
    $("r-fatto").hidden = true;
    document.querySelector(".schede-accesso").hidden = false;
  }
  function apriAccount(quale){
    mostraScheda(quale);
    $("r-errore").hidden = true; $("a-errore").hidden = true;
    $("d-account").showModal();
    (quale === "accedi" ? $("a-email") : $("r-nome")).focus();
  }
  $("t-registrati").addEventListener("click", function(){ mostraScheda("registrati"); });
  $("t-accedi").addEventListener("click", function(){ mostraScheda("accedi"); });
  $("b-accedi").addEventListener("click", function(){ apriAccount("accedi"); });
  $("b-registrati").addEventListener("click", function(){ apriAccount("registrati"); });
  $("b-esci").addEventListener("click", function(){ esci(false); messaggio("Sei uscito."); });
  $("b-mie").addEventListener("click", function(){ $("area").scrollIntoView({ behavior:"smooth", block:"start" }); });
  Array.prototype.forEach.call(document.querySelectorAll("[data-chiudi]"), function(b){
    b.addEventListener("click", function(){ var d = b.closest("dialog"); if (d) d.close(); });
  });
  Array.prototype.forEach.call(document.querySelectorAll(".vai-regolamento"), function(a){
    a.addEventListener("click", function(){ var d = a.closest("dialog"); if (d) d.close(); chiudiPannello(true); });
  });

  function telefonoValido(t){ return /^[+\d][\d\s().-]{5,}$/.test(t) && t.replace(/\D/g, "").length >= 6; }

  $("f-registrati").addEventListener("submit", function(ev){
    ev.preventDefault();
    var err = $("r-errore");
    function no(t){ err.textContent = t; err.hidden = false; }
    err.hidden = true;
    var nome = $("r-nome").value.trim(), cognome = $("r-cognome").value.trim(), email = $("r-email").value.trim(),
        tel = $("r-tel").value.trim(), pwd = $("r-pwd").value;
    if (!nome || !cognome) return no("Servono nome e cognome.");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return no("L'email non sembra valida.");
    if (!telefonoValido(tel)) return no("Scrivi un numero di telefono valido.");
    if (pwd.length < 10) return no("La password deve avere almeno 10 caratteri.");
    if (!$("r-regolamento").checked) return no("Per partecipare devi accettare il regolamento.");
    if (!$("r-privacy").checked) return no("Conferma di aver letto l'informativa sulla privacy.");
    $("r-invia").disabled = true;
    var dove = location.origin + location.pathname;
    auth("signup?redirect_to=" + encodeURIComponent(dove), {
      email:email, password:pwd,
      data:{ asta:"si", nome:nome, cognome:cognome, telefono:tel }
    }).then(function(j){
      $("r-pwd").value = "";
      if (j.access_token){
        // Conferma dell'email disattivata: si entra subito.
        salvaSessione(daRisposta(j));
        $("d-account").close();
        return carica().then(function(){ messaggio("Benvenuto, " + nome + ". Ora puoi fare le tue offerte."); });
      }
      $("f-registrati").hidden = true;
      document.querySelector(".schede-accesso").hidden = true;
      $("r-fatto").hidden = false;
    }).catch(function(e){
      no(e.status === 422 || /registered|exists/i.test(e.message) ? "Questa email è già registrata: usa «Accedi»." :
         e.status === 429 ? "Troppe richieste: riprova tra qualche minuto." : "Registrazione non riuscita: " + e.message);
    }).finally(function(){ $("r-invia").disabled = false; });
  });

  $("f-accedi").addEventListener("submit", function(ev){
    ev.preventDefault();
    var err = $("a-errore"), email = $("a-email").value.trim(), pwd = $("a-pwd").value;
    err.hidden = true;
    if (!email || !pwd){ err.textContent = "Servono email e password."; err.hidden = false; return; }
    $("a-invia").disabled = true;
    auth("token?grant_type=password", { email:email, password:pwd })
      .then(function(j){
        salvaSessione(daRisposta(j)); $("a-pwd").value = "";
        $("d-account").close();
        return carica().then(function(){
          messaggio("Bentornato" + (profilo ? ", " + profilo.nome : "") + ".");
          if (!profilo) apriDati(true);
        });
      })
      .catch(function(e){
        err.textContent = /not confirmed/i.test(e.message) ? "Devi prima confermare l'email: apri il link che ti abbiamo mandato. Se l'email è nello Spam, segnala che non è spam: così il link diventa cliccabile." :
                          e.status === 400 ? "Email o password non corrette." :
                          e.status === 429 ? "Troppi tentativi: riprova tra qualche minuto." : "Accesso non riuscito: " + e.message;
        err.hidden = false;
      })
      .finally(function(){ $("a-invia").disabled = false; });
  });

  $("a-dimenticata").addEventListener("click", function(){
    var email = $("a-email").value.trim(), err = $("a-errore");
    if (!email){ err.textContent = "Scrivi prima la tua email, poi premi di nuovo «Password dimenticata?»."; err.hidden = false; return; }
    var dove = location.origin + location.pathname;
    auth("recover?redirect_to=" + encodeURIComponent(dove), { email:email })
      .then(function(){ err.hidden = true; $("d-account").close(); messaggio("Se l'indirizzo è registrato, ti arriva un'email con il link per scegliere una nuova password. Se non la trovi, guarda nello Spam e segnala che non è spam: così il link diventa cliccabile."); })
      .catch(function(e){ err.textContent = "Invio non riuscito: " + e.message; err.hidden = false; });
  });

  function apriDati(nuovo){
    $("dati-titolo").textContent = nuovo ? "Completa i tuoi dati" : "Correggi i tuoi dati";
    $("d-consensi").hidden = !nuovo;
    $("d-nome").value = profilo ? profilo.nome : "";
    $("d-cognome").value = profilo ? profilo.cognome : "";
    $("d-tel").value = profilo ? profilo.telefono : "";
    $("d-regolamento").checked = false; $("d-privacy").checked = false;
    $("d-errore").hidden = true;
    $("f-dati").dataset.nuovo = nuovo ? "1" : "";
    $("d-dati").showModal();
  }
  $("b-modifica-dati").addEventListener("click", function(){ apriDati(false); });

  $("f-dati").addEventListener("submit", function(ev){
    ev.preventDefault();
    var err = $("d-errore"), nuovo = !!this.dataset.nuovo;
    function no(t){ err.textContent = t; err.hidden = false; }
    var nome = $("d-nome").value.trim(), cognome = $("d-cognome").value.trim(), tel = $("d-tel").value.trim();
    if (!nome || !cognome) return no("Servono nome e cognome.");
    if (!telefonoValido(tel)) return no("Scrivi un numero di telefono valido.");
    if (nuovo && !$("d-regolamento").checked) return no("Per partecipare devi accettare il regolamento.");
    if (nuovo && !$("d-privacy").checked) return no("Conferma di aver letto l'informativa sulla privacy.");
    var richiesta = nuovo
      ? api("rpc/asta_completa_profilo", { method:"POST", body:{ p_nome:nome, p_cognome:cognome, p_telefono:tel } })
      : api("asta_partecipanti?user_id=eq." + encodeURIComponent(profilo.user_id), { method:"PATCH", body:{ nome:nome, cognome:cognome, telefono:tel }, prefer:"return=minimal" });
    richiesta.then(function(){
      $("d-dati").close();
      messaggio("Dati salvati.");
      return aggiorna();
    }).catch(function(e){ no("Non salvato: " + e.message); });
  });

  $("b-password").addEventListener("click", function(){ $("p-errore").hidden = true; $("d-password").showModal(); });
  $("f-password").addEventListener("submit", function(ev){
    ev.preventDefault();
    var p1 = $("p-pwd").value, p2 = $("p-pwd2").value, err = $("p-errore");
    err.hidden = true;
    if (p1.length < 10){ err.textContent = "La password deve avere almeno 10 caratteri."; err.hidden = false; return; }
    if (p1 !== p2){ err.textContent = "Le due password non coincidono."; err.hidden = false; return; }
    token().then(function(t){ return auth("user", { password:p1 }, "PUT", t); })
      .then(function(){ $("p-pwd").value = $("p-pwd2").value = ""; $("d-password").close(); messaggio("Password aggiornata."); })
      .catch(function(e){ err.textContent = "Non riuscito: " + e.message; err.hidden = false; });
  });

  $("b-elimina").addEventListener("click", function(){
    chiedi({ titolo:"Eliminare il tuo account?",
             testo:"Cancelliamo subito il tuo account e i tuoi dati (nome, cognome, email e telefono). Non si può annullare. È possibile solo se non hai fatto offerte.",
             spunta:"Voglio eliminare il mio account.", bottone:"Elimina" })
      .then(function(si){
        if (!si) return;
        api("rpc/asta_elimina_account", { method:"POST", body:{} })
          .then(function(){ esci(true); messaggio("Account eliminato. Grazie."); })
          .catch(function(e){ messaggio(e.message, true); });
      });
  });

  /* ---------------------------------------------------------------- Avvio */

  function daIndirizzo(){
    var m = /^#lotto-(\d+)$/.exec(location.hash);
    if (m && lotto(Number(m[1]))) apri(Number(m[1]));
  }
  window.addEventListener("hashchange", daIndirizzo);

  var hash = location.hash.slice(1), dopo = null;
  if (/access_token=/.test(hash)){
    // Arrivo dal link nell'email di conferma o di recupero password.
    var p = {}; hash.split("&").forEach(function(x){ var i = x.indexOf("="); p[decodeURIComponent(x.slice(0,i))] = decodeURIComponent(x.slice(i+1)); });
    history.replaceState(null, "", location.pathname);
    salvaSessione({ access_token:p.access_token, refresh_token:p.refresh_token,
                    expires_at: Number(p.expires_at) || (Math.floor(Date.now()/1000) + Number(p.expires_in || 3600)) });
    dopo = p.type === "recovery" ? "password" : "benvenuto";
  } else if (/error_description=/.test(hash)){
    history.replaceState(null, "", location.pathname);
    dopo = "link-scaduto";
  } else {
    sessione = leggiSessione();
  }

  carica().then(function(){
    if (sessione && !sessione.email) auth("user", null, "GET", sessione.access_token).then(function(u){ sessione.email = u.email; salvaSessione(sessione); disegnaConto(); }).catch(function(){});
    if (dopo === "password"){ $("d-password").showModal(); }
    else if (dopo === "benvenuto"){
      messaggio("Email confermata: ora puoi fare le tue offerte.");
      if (!profilo) apriDati(true);
    }
    else if (dopo === "link-scaduto"){ messaggio("Il link non è più valido: accedi o chiedine uno nuovo.", true); }
    daIndirizzo();
  });
})();
