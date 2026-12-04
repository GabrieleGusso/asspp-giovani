(function(){
  "use strict";

  /* ======================================================================
     DA COMPILARE UNA VOLTA SOLA.
     Li trovi nel progetto Supabase dell'Associazione, in
     Project Settings > API (oppure Data API).
     La chiave pubblicabile (anon / publishable) e fatta per stare qui:
     non e un segreto, e le regole RLS del database permettono solo di
     inserire un pre-ordine, non di leggere quelli degli altri.
     ====================================================================== */
  var SUPABASE_URL = "https://yjccxzgincnywepxspkh.supabase.co";
  var SUPABASE_KEY = "sb_publishable_Twj2f91gzL603YbBySManA_O7e2gv1V";
  /* ===================================================================== */

  var TAGLIE = ["S","M","L","XL","2XL"];

  var PRODOTTI = [
    {id:"polo", gruppo:"abbigliamento", nome:"Polo bianca", prezzo:30, taglie:true,
     descr:"Piqué di cotone 200 g, bianca.", spec:"Stemma ricamato in nero sul petto, 40 mm."},
    {id:"t_shirt", gruppo:"abbigliamento", nome:"T-shirt nera", prezzo:20, taglie:true,
     descr:"Cotone 180 g, nera.", spec:"Stemma stampato in bianco sul petto, 45 mm."},
    {id:"felpa_con_cappuccio", gruppo:"abbigliamento", nome:"Felpa con cappuccio", prezzo:45, taglie:true,
     descr:"Cotone e poliestere 280 g, blu navy.", spec:"Stemma stampato in bianco sul petto, 50 mm."},
    {id:"felpa_con_mezza_zip", gruppo:"abbigliamento", nome:"Felpa con mezza zip", prezzo:35, taglie:true,
     descr:"Poliestere e cotone 295 g, blu navy.", spec:"Stemma ricamato in bianco sul petto, 50 mm."},
    {id:"cravatta", gruppo:"accessori", nome:"Cravatta blu", prezzo:20, taglie:false,
     descr:"Poliestere, blu navy.", spec:"Stemma ricamato in oro nel riquadro inferiore, 25 mm."},
    {id:"sciarpa_in_maglia_nera", gruppo:"accessori", nome:"Sciarpa nera", prezzo:20, taglie:false,
     descr:"Maglia acrilica 135 g, 180 x 25 cm.", spec:"Stemma ricamato in oro su una estremità, 70 mm."},
    {id:"cappellino", gruppo:"accessori", nome:"Cappellino bianco", prezzo:10, taglie:false,
     descr:"Cotone e poliestere, visiera, chiusura regolabile.", spec:"Stemma ricamato sul fronte, 45 mm."},
    {id:"zaino", gruppo:"accessori", nome:"Zaino nero", prezzo:25, taglie:false,
     descr:"Poliestere, tasca frontale con zip.", spec:"Stemma ricamato in bianco al centro della tasca, 45 mm."},
    {id:"zaino_antifurto", gruppo:"accessori", nome:"Zaino antifurto", prezzo:45, taglie:false,
     descr:"Tessuto tecnico, chiusura antifurto, scomparto per portatile da 15 pollici.", spec:"Stemma stampato in bianco sul fronte, 50 mm."},
    {id:"bottiglia_termica", gruppo:"accessori", nome:"Bottiglia termica rossa", prezzo:25, taglie:false,
     descr:"Acciaio inossidabile, doppia parete.", spec:"Stemma stampato in bianco sul corpo, 50 mm."},
    {id:"tazza", gruppo:"accessori", nome:"Tazza in ceramica", prezzo:10, taglie:false,
     descr:"Ceramica bianca, 350 ml.", spec:"Stemma e motto stampati su un lato."},
    {id:"penna_in_alluminio", gruppo:"accessori", nome:"Penna in alluminio", prezzo:2, taglie:false,
     descr:"Alluminio anodizzato rosso, finiture cromate.", spec:"Motto lungo il fusto e stemma, stampati in bianco."},
    {id:"ombrello", gruppo:"accessori", nome:"Ombrello nero", prezzo:20, taglie:false,
     descr:"Apertura automatica, otto spicchi.", spec:"Stemma stampato in bianco su uno spicchio, 90 mm."}
  ];

  var IDX = {};
  PRODOTTI.forEach(function(p){ IDX[p.id] = p; });

  var carrello = {};
  var inviato = false;
  var configurato = /^https:\/\/.+\.supabase\.co\/?$/.test(SUPABASE_URL) && SUPABASE_KEY.length > 20;

  function euro(n){ return n.toLocaleString("it-IT") + " €"; }
  function chiave(id, taglia){ return id + "|" + (taglia || ""); }
  function val(id){ var el = document.getElementById(id); return el ? el.value.trim() : ""; }

  function righe(){
    return Object.keys(carrello).map(function(k){
      var r = carrello[k], p = IDX[r.id];
      return { id:r.id, nome:p.nome, taglia:r.taglia || "", qta:r.qta, prezzo:p.prezzo, totale:p.prezzo * r.qta };
    }).sort(function(a,b){
      return PRODOTTI.indexOf(IDX[a.id]) - PRODOTTI.indexOf(IDX[b.id]) || a.taglia.localeCompare(b.taglia);
    });
  }
  function pezzi(){ return righe().reduce(function(s,r){ return s + r.qta; }, 0); }
  function totale(){ return righe().reduce(function(s,r){ return s + r.totale; }, 0); }

  function testoRiepilogo(){
    var r = righe();
    if (!r.length) return "";
    var out = r.map(function(x){
      return "- " + x.nome + (x.taglia ? " (taglia " + x.taglia + ")" : "") + " x" + x.qta + "  " + euro(x.totale);
    });
    out.push("");
    out.push("Totale: " + pezzi() + (pezzi() === 1 ? " pezzo" : " pezzi") + ", " + euro(totale()));
    var n = val("f-nome"), c = val("f-cognome"), e = val("f-email"), t = val("f-tel"), nt = val("f-note");
    if (n || c || e || t || nt){
      out.push("");
      if (n || c) out.push("Nome: " + (n + " " + c).trim());
      if (e) out.push("Email: " + e);
      if (t) out.push("Telefono: " + t);
      if (nt) out.push("Note: " + nt);
    }
    return out.join("\n");
  }

  // Nel browser resta solo il carrello: i dati personali non si salvano,
  // perché su un dispositivo condiviso li vedrebbe chi lo usa dopo.
  function salvaBozza(){
    try{ localStorage.setItem("sspp-bozza", JSON.stringify({ carrello: carrello })); }catch(e){}
  }
  function leggiBozza(){
    try{
      var g = localStorage.getItem("sspp-bozza");
      if (!g) return;
      var d = JSON.parse(g);
      if (d && d.carrello) carrello = d.carrello;
      if (d && d.dati) salvaBozza();   // riscrive le bozze vecchie senza i dati personali
    }catch(e){}
  }

  function scheda(p){
    var li = document.createElement("li");
    var b = document.createElement("button");
    b.type = "button"; b.className = "scheda"; b.setAttribute("data-id", p.id);

    var img = document.createElement("img");
    img.src = "img/" + p.id + ".jpg";
    img.alt = p.nome + " con lo stemma dell'Associazione";
    img.loading = "lazy"; img.decoding = "async";
    b.appendChild(img);

    var corpo = document.createElement("div"); corpo.className = "corpo";
    var h = document.createElement("h3"); h.textContent = p.nome; corpo.appendChild(h);
    var f = document.createElement("div"); f.className = "fin"; f.textContent = p.descr; corpo.appendChild(f);
    var riga = document.createElement("div"); riga.className = "riga";
    var pr = document.createElement("span"); pr.className = "prezzo"; pr.textContent = euro(p.prezzo);
    var az = document.createElement("span"); az.className = "azione";
    az.textContent = p.taglie ? "Taglia e quantità" : "Scegli la quantità";
    riga.appendChild(pr); riga.appendChild(az); corpo.appendChild(riga);
    b.appendChild(corpo);

    var pal = document.createElement("span");
    pal.className = "pallino"; pal.hidden = true; pal.setAttribute("data-pallino", p.id);
    b.appendChild(pal);

    b.addEventListener("click", function(){ apri(p.id); });
    li.appendChild(b);
    return li;
  }

  function costruisciGriglia(){
    var ga = document.getElementById("g-abbigliamento");
    var gc = document.getElementById("g-accessori");
    PRODOTTI.forEach(function(p){ (p.gruppo === "abbigliamento" ? ga : gc).appendChild(scheda(p)); });
    // Una sezione senza articoli sparisce, titolo compreso.
    [ga, gc].forEach(function(g){
      g.hidden = !g.children.length;
      if (g.previousElementSibling) g.previousElementSibling.hidden = g.hidden;
    });
  }

  // Cosa mostrare e a che prezzo lo decide il listino sul database, che si
  // cambia dalla pagina di gestione. Se il database non risponde in pochi
  // secondi, la pagina usa la lista qui sopra.
  function leggiListino(){
    if (!configurato) return Promise.resolve(null);
    var timer, scaduto = new Promise(function(_, no){ timer = setTimeout(function(){ no(new Error("tempo scaduto")); }, 4000); });
    var richiesta = fetch(SUPABASE_URL.replace(/\/$/, "") + "/rest/v1/listino?select=id,prezzo,attivo", {
      headers: { "apikey": SUPABASE_KEY, "Authorization": "Bearer " + SUPABASE_KEY }
    }).then(function(r){ if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); });
    return Promise.race([richiesta, scaduto])
      .then(function(l){ clearTimeout(timer); return Array.isArray(l) && l.length ? l : null; })
      .catch(function(){ clearTimeout(timer); return null; });
  }

  function applicaListino(l){
    if (!l) return;
    var dati = {};
    l.forEach(function(x){ dati[x.id] = x; });
    PRODOTTI = PRODOTTI.filter(function(p){ return dati[p.id] && dati[p.id].attivo; });
    PRODOTTI.forEach(function(p){ p.prezzo = Number(dati[p.id].prezzo); });
    IDX = {};
    PRODOTTI.forEach(function(p){ IDX[p.id] = p; });
  }

  function aggiornaPallini(){
    PRODOTTI.forEach(function(p){
      var n = Object.keys(carrello).reduce(function(s,k){
        return s + (carrello[k].id === p.id ? carrello[k].qta : 0);
      }, 0);
      var el = document.querySelector('[data-pallino="' + p.id + '"]');
      if (!el) return;
      el.hidden = n === 0;
      el.textContent = n ? String(n) : "";
    });
  }

  var veloAperto = null, ultimoFocus = null;

  function apri(id){
    var p = IDX[id];
    ultimoFocus = document.activeElement;

    var velo = document.createElement("div");
    velo.className = "velo";
    velo.setAttribute("role", "dialog");
    velo.setAttribute("aria-modal", "true");
    velo.setAttribute("aria-label", p.nome);

    var pan = document.createElement("div"); pan.className = "pannello";
    var img = document.createElement("img");
    img.src = "img/" + p.id + ".jpg";
    img.alt = p.nome + " con lo stemma dell'Associazione";
    pan.appendChild(img);

    var dentro = document.createElement("div"); dentro.className = "dentro";
    var h = document.createElement("h2"); h.textContent = p.nome; dentro.appendChild(h);
    var d = document.createElement("p"); d.className = "descr"; d.textContent = p.descr; dentro.appendChild(d);
    var s = document.createElement("p"); s.className = "spec"; s.textContent = p.spec; dentro.appendChild(s);
    var pr = document.createElement("span"); pr.className = "prezzo"; pr.textContent = euro(p.prezzo) + " per i soci";
    dentro.appendChild(pr);

    var tagliaScelta = null, bottoniTaglia = [];
    var avviso = document.createElement("p");
    avviso.className = "avviso-taglia"; avviso.hidden = true;
    avviso.textContent = "Scegli una taglia prima di aggiungere l'articolo.";

    if (p.taglie){
      var ct = document.createElement("div"); ct.className = "campo";
      var et = document.createElement("span"); et.className = "etichetta"; et.textContent = "Taglia"; ct.appendChild(et);
      var box = document.createElement("div"); box.className = "taglie";
      TAGLIE.forEach(function(t){
        var bt = document.createElement("button");
        bt.type = "button"; bt.className = "taglia"; bt.textContent = t;
        bt.setAttribute("aria-pressed", "false");
        bt.addEventListener("click", function(){
          tagliaScelta = t;
          bottoniTaglia.forEach(function(x){ x.setAttribute("aria-pressed", x === bt ? "true" : "false"); });
          avviso.hidden = true;
          sincronizza();
        });
        bottoniTaglia.push(bt); box.appendChild(bt);
      });
      ct.appendChild(box); dentro.appendChild(ct);
    }

    var cq = document.createElement("div"); cq.className = "campo";
    var eq = document.createElement("label"); eq.className = "etichetta";
    eq.setAttribute("for", "qta-" + p.id); eq.textContent = "Quantità"; cq.appendChild(eq);
    var st = document.createElement("div"); st.className = "stepper";
    var meno = document.createElement("button"); meno.type = "button"; meno.textContent = "−";
    meno.setAttribute("aria-label", "Riduci la quantità");
    var num = document.createElement("input"); num.type = "number"; num.id = "qta-" + p.id;
    num.min = "0"; num.max = "99"; num.step = "1"; num.value = "1"; num.inputMode = "numeric";
    var piu = document.createElement("button"); piu.type = "button"; piu.textContent = "+";
    piu.setAttribute("aria-label", "Aumenta la quantità");
    st.appendChild(meno); st.appendChild(num); st.appendChild(piu);
    cq.appendChild(st); dentro.appendChild(cq);

    var bb = document.createElement("div"); bb.className = "bottoni";
    var agg = document.createElement("button"); agg.type = "button"; agg.className = "btn"; agg.textContent = "Aggiungi";
    var chi = document.createElement("button"); chi.type = "button"; chi.className = "btn secondario"; chi.textContent = "Chiudi";
    bb.appendChild(agg); bb.appendChild(chi);

    function leggiQta(){
      var n = parseInt(num.value, 10);
      if (isNaN(n) || n < 0) n = 0;
      if (n > 99) n = 99;
      return n;
    }
    function sincronizza(){
      if (!p.taglie) return;
      var r = carrello[chiave(p.id, tagliaScelta)];
      num.value = r ? String(r.qta) : "1";
      agg.textContent = r ? "Aggiorna" : "Aggiungi";
    }
    meno.addEventListener("click", function(){ num.value = String(Math.max(0, leggiQta() - 1)); });
    piu.addEventListener("click", function(){ num.value = String(Math.min(99, leggiQta() + 1)); });

    if (!p.taglie){
      var r0 = carrello[chiave(p.id, null)];
      if (r0){ num.value = String(r0.qta); agg.textContent = "Aggiorna"; }
    }

    agg.addEventListener("click", function(){
      if (p.taglie && !tagliaScelta){ avviso.hidden = false; return; }
      var n = leggiQta();
      var k = chiave(p.id, p.taglie ? tagliaScelta : null);
      if (n === 0) delete carrello[k];
      else carrello[k] = { id:p.id, taglia: p.taglie ? tagliaScelta : "", qta:n };
      disegna(); salvaBozza(); chiudi();
    });
    chi.addEventListener("click", chiudi);
    velo.addEventListener("click", function(e){ if (e.target === velo) chiudi(); });

    dentro.appendChild(avviso); dentro.appendChild(bb);
    pan.appendChild(dentro); velo.appendChild(pan);
    document.body.appendChild(velo);
    veloAperto = velo;
    document.body.style.overflow = "hidden";
    (p.taglie ? bottoniTaglia[0] : num).focus();
  }

  function chiudi(){
    if (!veloAperto) return;
    veloAperto.remove(); veloAperto = null;
    document.body.style.overflow = "";
    if (ultimoFocus && ultimoFocus.focus) ultimoFocus.focus();
  }

  document.addEventListener("keydown", function(e){ if (e.key === "Escape" && veloAperto) chiudi(); });

  function disegna(){
    aggiornaPallini();
    var r = righe(), n = pezzi(), t = totale();
    document.getElementById("b-pezzi").textContent =
      n === 0 ? "Nessun articolo selezionato" : (n + (n === 1 ? " pezzo" : " pezzi"));
    document.getElementById("b-tot").textContent = euro(t);
    document.getElementById("b-vai").disabled = n === 0;

    var lista = document.getElementById("lista");
    lista.textContent = "";
    r.forEach(function(x){
      var li = document.createElement("li");
      var sx = document.createElement("span");
      sx.textContent = x.nome + (x.taglia ? " · taglia " + x.taglia : "");
      var q = document.createElement("span"); q.className = "q"; q.textContent = "× " + x.qta;
      var v = document.createElement("span"); v.className = "v"; v.textContent = euro(x.totale);
      var tog = document.createElement("button");
      tog.type = "button"; tog.className = "tolgo"; tog.textContent = "togli";
      tog.setAttribute("aria-label", "Togli " + x.nome + (x.taglia ? " taglia " + x.taglia : ""));
      tog.addEventListener("click", function(){
        delete carrello[chiave(x.id, x.taglia || null)];
        disegna(); salvaBozza();
      });
      li.appendChild(sx); li.appendChild(q); li.appendChild(v); li.appendChild(tog);
      lista.appendChild(li);
    });
    lista.hidden = r.length === 0;

    var vuoto = r.length === 0;
    document.getElementById("intro-modulo").textContent = vuoto
      ? "Non hai ancora scelto nulla. Tocca una scheda qui sopra per aggiungere un articolo."
      : "Controlla gli articoli e lascia i tuoi dati. Ti ricontattiamo per la conferma, il pagamento e il ritiro.";
    document.getElementById("form").hidden = vuoto || inviato;
  }

  document.getElementById("non-configurato").hidden = configurato;
  leggiListino().then(function(l){
    applicaListino(l);
    costruisciGriglia();
    leggiBozza();
    // Dal carrello salvato tolgo gli articoli che non sono piu in vendita.
    Object.keys(carrello).forEach(function(k){ if (!IDX[carrello[k].id]) delete carrello[k]; });
    disegna();
  });

  document.getElementById("b-vai").addEventListener("click", function(){
    document.getElementById("modulo").scrollIntoView({ behavior:"smooth", block:"start" });
  });

  document.getElementById("b-svuota").addEventListener("click", function(){
    carrello = {}; disegna(); salvaBozza();
    window.scrollTo({ top:0, behavior:"smooth" });
  });

  document.getElementById("b-nuovo").addEventListener("click", function(){
    inviato = false;
    carrello = {};
    ["f-nome","f-cognome","f-email","f-tel","f-note"].forEach(function(id){
      var el = document.getElementById(id); if (el) el.value = "";
    });
    document.getElementById("f-ok").checked = false;
    document.getElementById("inviato").hidden = true;
    document.getElementById("fallback").hidden = true;
    salvaBozza(); disegna();
    window.scrollTo({ top:0, behavior:"smooth" });
  });

  ["f-nome","f-cognome","f-email","f-tel","f-note"].forEach(function(id){
    var el = document.getElementById(id);
    if (el) el.addEventListener("input", salvaBozza);
  });

  document.getElementById("b-copia").addEventListener("click", function(){
    var b = this, testo = testoRiepilogo();
    function fatto(){ b.textContent = "Copiato"; setTimeout(function(){ b.textContent = "Copia il riepilogo"; }, 2000); }
    function selezione(){
      var pre = document.getElementById("pre-riepilogo");
      var sel = window.getSelection(), rng = document.createRange();
      rng.selectNodeContents(pre); sel.removeAllRanges(); sel.addRange(rng);
      b.textContent = "Seleziona e copia";
    }
    if (navigator.clipboard && navigator.clipboard.writeText){
      navigator.clipboard.writeText(testo).then(fatto, selezione);
    } else { selezione(); }
  });

  function mostraFallback(){
    document.getElementById("pre-riepilogo").textContent = testoRiepilogo();
    document.getElementById("fallback").hidden = false;
  }

  document.getElementById("form").addEventListener("submit", function(e){
    e.preventDefault();
    var esito = document.getElementById("esito");
    esito.hidden = false; esito.className = "esito";

    if (val("f-sito")) { return; }   // trappola per i robot

    var nome = val("f-nome"), cognome = val("f-cognome"), email = val("f-email");
    if (!nome || !cognome || !email){
      esito.className = "esito ko"; esito.textContent = "Servono nome, cognome ed email."; return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)){
      esito.className = "esito ko"; esito.textContent = "L'indirizzo email non sembra valido. Controllalo."; return;
    }
    if (!document.getElementById("f-ok").checked){
      esito.className = "esito ko"; esito.textContent = "Spunta la conferma per inviare il pre-ordine."; return;
    }
    if (!configurato){
      esito.className = "esito ko";
      esito.textContent = "La pagina non è collegata al database. Copia il riepilogo e invialo all'Associazione.";
      mostraFallback(); return;
    }

    var bottone = document.getElementById("b-invia");
    bottone.disabled = true;
    esito.textContent = "Invio in corso...";

    var corpo = {
      nome:nome, cognome:cognome, email:email,
      telefono:val("f-tel") || null, note:val("f-note") || null,
      righe:righe(), pezzi:pezzi(), totale:totale()
    };

    fetch(SUPABASE_URL.replace(/\/$/, "") + "/rest/v1/preordini", {
      method: "POST",
      headers: {
        "apikey": SUPABASE_KEY,
        "Authorization": "Bearer " + SUPABASE_KEY,
        "Content-Type": "application/json",
        "Prefer": "return=minimal"
      },
      body: JSON.stringify(corpo)
    }).then(function(res){
      if (!res.ok) throw new Error("HTTP " + res.status);
      inviato = true;
      document.getElementById("pre-inviato").textContent = testoRiepilogo();
      document.getElementById("inviato").hidden = false;
      document.getElementById("fallback").hidden = true;
      esito.hidden = true;
      try{ localStorage.removeItem("sspp-bozza"); }catch(err){}
      disegna();
      document.getElementById("inviato").scrollIntoView({ behavior:"smooth", block:"center" });
    }).catch(function(){
      esito.className = "esito ko";
      esito.textContent = "L'invio non è riuscito. Copia il riepilogo e mandalo all'Associazione.";
      mostraFallback();
    }).then(function(){ bottone.disabled = false; });
  });
})();
