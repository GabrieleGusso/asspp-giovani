-- Asta di beneficenza per la GMG di Seoul 2027 - Associazione Ss. Pietro e Paolo
-- Pre-offerte online sui lotti, prima dell'asta del 20 dicembre 2026 in Sede.
-- Da eseguire nel SQL Editor DOPO schema.sql, email.sql e gestione.sql.
-- Si puo rieseguire senza danni: aggiorna i lotti e non tocca offerte e iscritti.
--
-- Come funziona:
--   - chi vuole fare offerte si registra (Supabase Auth, email confermata) e
--     lascia nome, cognome e telefono in asta_partecipanti;
--   - un'offerta si fa solo con la funzione asta_offri(), che controlla importo
--     minimo, rilancio e chiusura, e non si puo modificare ne cancellare;
--   - tutti vedono per ogni lotto solo quante offerte ci sono e la piu alta,
--     mai chi le ha fatte (funzione asta_stato());
--   - quando un'offerta viene superata, la coda in fondo manda un'email a chi
--     l'aveva fatta. Nessun'altra email automatica.

-- --------------------------------------------------------------------------
-- 0. Date. Le pre-offerte si chiudono qui; l'asta e il 20 dicembre in Sede.
-- --------------------------------------------------------------------------
create or replace function public.asta_chiusura()
returns timestamptz
language sql
stable
set search_path = ''
as $$ select timestamptz '2026-12-19 23:59:59 Europe/Rome' $$;

-- Fino a quando si tengono i dati di chi partecipa: poi la pulizia in fondo
-- cancella offerte, iscrizioni e account (tranne gli amministratori).
create or replace function public.asta_conservazione()
returns timestamptz
language sql
stable
set search_path = ''
as $$ select timestamptz '2027-03-31 23:59:59 Europe/Rome' $$;

-- Rilancio minimo rispetto all'offerta piu alta.
create or replace function public.asta_rilancio(attuale numeric)
returns numeric
language sql
immutable
set search_path = ''
as $$ select case when attuale < 50 then 2 when attuale < 200 then 5 else 10 end::numeric $$;

-- --------------------------------------------------------------------------
-- 1. Lotti
-- --------------------------------------------------------------------------
create table if not exists public.asta_lotti (
  numero       integer primary key,
  categoria    text          not null,
  titolo       text          not null,
  descrizione  text          not null,
  provenienza  text          not null default '',
  base         numeric(10,2) not null check (base > 0),
  attivo       boolean       not null default true
);
-- Oggetti uguali: un lotto duplicato dal gestionale ha un numero nuovo, offerte
-- sue e la foto del lotto da cui e copiato (copia_di). Gli originali hanno null.
alter table public.asta_lotti add column if not exists copia_di integer references public.asta_lotti (numero);

insert into public.asta_lotti (numero, categoria, titolo, descrizione, provenienza, base) values
  (1, 'Strumenti di scrittura', 'Penna Montblanc (Bordeaux e Oro)',
   'Penna Rollerball Montblanc (linea Meisterstück) in pregiata resina bordeaux scuro con dettagli e finiture dorate. Corredata dalla sua custodia morbida in tessuto bianco con logo nero e dalla scatola originale.',
   '', 200),
  (2, 'Orologeria e rappresentanza', 'Orologio Istituzionale dell''Assemblea Nazionale (Corea del Sud)',
   'Orologio da polso classico con cassa finitura oro, quadrante bianco e cinturino in pelle marrone stampa coccodrillo. Sul quadrante e sul cofanetto blu sono impressi l''emblema del Parlamento della Repubblica di Corea (국회) e la firma del Presidente Cho Jung-sik (국회의장 조정식).',
   'Dono ufficiale dall''ufficio presidenziale coreano. Non presente in commercio.', 120),
  (3, 'Strumenti di scrittura', 'Penna a sfera Parker (All Black)',
   'Penna a sfera Parker con finitura nero opaco integrale (linea Jotter XL IM All Black), presentata nella sua scatola originale nera con logo dorato.',
   '', 10),
  (4, 'Accessori tessili', 'Set Fazzoletti da Uomo "Özlem Mendilleri"',
   'Confezione regalo nera con profili dorati contenente fazzoletti in cotone multicolore con motivo a quadri e righe, firmati dal marchio turco Özlem Mendilleri.',
   '', 8),
  (5, 'Strumenti di scrittura', 'Penna Montblanc (Nera e Platino)',
   'Penna Montblanc in pregiata resina nera con dettagli e fermaglio finitura platino/argento, custodita all''interno del suo cofanetto rigido originale nero e bianco.',
   '', 180),
  (6, 'Benessere e cosmesi', 'Balsamo Anti-Stress "De-Stress Balm"',
   'Vasetto in vetro ambrato con tappo metallico dorato contenente un balsamo lenitivo da 25 g ("De-Stress Balm - Balsamo Anti-Stress - Make You Greener"), accompagnato da un sacchetto in velluto verde scuro con coulisse.',
   '', 5),
  (7, 'Set regalo istituzionali', 'Set Regalo Campo Marzio — Accademia di Bergamo',
   'Cofanetto nei colori istituzionali arancione e blu del marchio romano Campo Marzio, contenente un taccuino nero con stemma araldico e iscrizione "Accademia - 1984 Bergamo 2024" abbinato a una penna arancione con finiture dorate.',
   'Cimelio celebrativo per il 40esimo anniversario dell''insediamento dell''accademia della Guardia di Finanza nella città di Bergamo, oggetto da collezione.', 25),
  (8, 'Arte sacra', 'Icona Sacra di Sant''Antonio da Padova',
   'Icona su tavola con sfondo in foglia d''oro lavorata a sbalzo lungo i bordi, raffigurante Sant''Antonio da Padova con il saio francescano mentre tiene in braccio Gesù Bambino e un giglio bianco.',
   '', 25),
  (9, 'Gioielleria e accessori', 'Gemelli da Polso Argentati con Incisione Guardia di Finanza',
   'Una coppia di gemelli da polso rettangolari in metallo argentato lucido con incisione stilizzata a rilievo (GDF), nella sua scatola rigida nera con custodia morbida coordinata. Ci sono due set uguali, all''asta come lotti separati: la foto li mostra entrambi.',
   'Donato dal comando generale della Guardia di Finanza di Roma.', 15),
  (10, 'Oggetti commemorativi', 'Trofeo Commemorativo "Expo 2030 Riyadh"',
   'Scultura da tavolo in cristallo trasparente e metallo dorato con rilievi aurei al centro e logo ufficiale di Expo 2030 Riyadh, Saudi Arabia. Accompagnata dal cofanetto rigido verde scuro con motivi geometrici e stampa in oro.',
   'Cimelio donato dall''Arabia Saudita riservato ai paesi ospitati nell''Expo 2030 di Riyad.', 60),
  (11, 'Oggetti commemorativi', 'Segnalibro Commemorativo — Accademia Guardia di Finanza',
   'Segnalibro in metallo lucido con ciondolo pendente recante lo stemma araldico dell''Accademia della Guardia di Finanza, custodito in cofanetto di velluto blu. Incisione: "124° Corso ''Brazzano IV'' - 23° Corso ''Eridano II'' - Giuramento Solenne 22 marzo 2025".',
   '', 15),
  (12, 'Arte sacra', 'Icona Sacra della Sacra Famiglia',
   'Raffigurazione su tavola con rivestimento in lamina d''argento e dettagli dorati a sbalzo in stile bizantino, ritraente la Vergine Maria, San Giuseppe e Gesù Bambino al centro con aureole dorate.',
   '', 30),
  (13, 'Elettronica', 'Smartphone Samsung Galaxy A05s',
   'Smartphone Samsung Galaxy A05s nella colorazione Black, completo della sua confezione originale bianca sigillata.',
   '', 50),
  (14, 'Argenteria e complementi', 'Cornice Portafoto in Metallo Lucido Argentato',
   'Cornice portafoto rettangolare da tavolo con profilo ampio e bombato in finitura argentata a specchio, dotata di punzone e marchio impresso nell''angolo inferiore destro.',
   '', 20),
  (15, 'Artigianato e scultura', 'Scultura Artigianale "Maternità" in Legno',
   'Statuetta stilizzata a mezzaluna in legno intagliato e dipinto a mano (stile artigianato sudamericano), raffigurante una madre con il capo chino che culla il proprio bambino.',
   '', 15),
  (16, 'Gioielleria e argenteria', 'Medaglia Ovale in Argento (Gioielleria Claudio Grilli)',
   'Pendente ovale in argento finemente inciso a rilievo con soggetto religioso mariano, legato a un fiocco in raso marrone all''interno del cofanetto della Gioielleria Claudio Grilli di Sant''Angelo Lodigiano.',
   '', 25),
  (17, 'Oggettistica e bomboniere', 'Coppia di Statuine di Angeli in Ceramica Opaca (in bustine trasparenti)',
   'Due piccole sculture bianche a finitura opaca raffiguranti angioletti con un fiore in mano, confezionate singolarmente in buste trasparenti con laccetto oro. L''altra coppia, in scatola di acetato, e all''asta come lotto separato: la foto le mostra entrambe.',
   '', 5),
  (18, 'Sport e tempo libero', 'Borraccia Termica Ufficiale Atalanta B.C.',
   'Borraccia termica gialla in acciaio inox con isolamento sottovuoto e rivestimento interno in rame, personalizzata con lo stemma Atalanta 1907.',
   '', 12),
  (19, 'Enogastronomia di pregio', 'Tè "Red Balloon Tea" — TWG Tea',
   'Confezione cilindrica azzurra della maison singaporiana TWG Tea (1837), variante "Red Balloon Tea" (infuso di tè rosso/rooibos), decorata con l''iconica illustrazione del palloncino rosso.',
   '', 12),
  (20, 'Oggetti commemorativi', 'Spilla Commemorativa "Japan Pavilion — Expo 2025"',
   'Spilla (pin) quadrata smaltata bianca con motivi geometrici dorati e dicitura "Japan pavilion - Expo 2025" (Esposizione Universale di Osaka 2025), custodita in cofanetto espositivo con base in velluto nero.',
   '', 15),
  (21, 'Gioielleria e accessori', 'Gemelli da Polso Montblanc (Acciaio e Onice)',
   'Coppia di gemelli circolari Montblanc in metallo argentato lucido con inserto centrale nero (collezione Meisterstück), completi di sacchetto morbido in tessuto bianco logato e scatola bianca con nastro Montblanc.',
   '', 130),
  (22, 'Cosmesi naturale', 'Sapone Verde Naturale all''Olio d''Oliva (Said Saifan — 1 kg)',
   'Confezione da 1.000 g di saponette artigianali libanesi ("Natural Green Olive Oil Soap"), prodotte a base di olio d''oliva dallo storico saponificio Said Saifan s.a.l. (fondato nel 1939 ad Amioun, Libano).',
   '', 6),
  (23, 'Cosmesi naturale', 'Sapone Naturale all''Olio d''Oliva e Muschio (Said Saifan — 500 g)',
   'Confezione da 500 g di saponette naturali all''olio d''oliva profumate al muschio ("Natural Perfumed Olive Oil Soap - With Musk"), prodotte dal saponificio artigianale libanese Said Saifan.',
   '', 4),
  (24, 'Accessori moda istituzionali', 'Foulard in Seta "Holy See — Expo 2025 Osaka"',
   'Foulard / pochette in pura seta giallo ocra con motivi geometrici neri ed emblema del Padiglione della Santa Sede ("Holy See - Expo 2025 Osaka by Wilmok"), presentato nella sua scatola nera rigida con logo argentato.',
   'Oggetto da collezione, donato dai rappresentanti del padiglione della Santa Sede nell''Expo 2025 di Osaka.', 35),
  (25, 'Accessori moda istituzionali', 'Cravatta in Seta "Holy See — Expo 2025 Osaka"',
   'Cravatta elegante in seta blu scuro con ricamato sulla pala l''emblema ufficiale del Padiglione della Santa Sede ("Holy See"), custodita nella relativa scatola regalo nera con stampa in argento.',
   'Oggetto da collezione, donato dai rappresentanti del padiglione della Santa Sede nell''Expo 2025 di Osaka.', 35),
  (26, 'Strumenti di scrittura', 'Penna a sfera Parker (Finitura Canna di Fucile)',
   'Penna a sfera Parker con corpo scuro metallizzato e dettagli lucidi (linea IM Urban), con confezione originale grigio tortora e nera.',
   '', 15),
  (27, 'Oggettistica e ceramica', 'Uovo Decorativo in Ceramica Smaltata',
   'Soprammobile a forma di uovo in ceramica scura lucida (blu notte e nero marmorizzato), impreziosito da applicazioni floreali in rilievo di rose e foglie color avorio.',
   '', 10),
  (28, 'Distillati e spirits', 'Rum "Don Papa Alon" (70 cl)',
   'Bottiglia da 70 cl di Don Papa Alon (40% vol.), distillato filippino dell''isola di Negros infuso con cocco tostato, jackfruit e peperoncino, contraddistinto dall''etichetta illustrata multicolore.',
   'Dono da parte dell''ambasciata messicana per la Santa Sede.', 20),
  (29, 'Distillati e spirits', 'Brandy Armeno "Ararat Akhtamar 10 Years"',
   'Bottiglia di brandy armeno invecchiato 10 anni Ararat Akhtamar (Yerevan Brandy Company, 1887), accompagnata dal suo astuccio rigido blu scuro con dettagli e profilo del Monte Ararat in oro.',
   'Dono da parte dell''ambasciata armena presso la Santa Sede.', 22),
  (30, 'Cofanetti regalo', 'Cesto Regalo Libanese "Olive Box" (The Soap Museum)',
   'Confezione regalo trasparente con prodotti artigianali del Libano a cura de Le Musée du Savon di Sidone: telo da cucina a nido d''ape e ospite ricamati con rametti d''ulivo, ampolla in vetro scuro, vasetto di tapenade, sacchetto di Zaatar e due saponette all''olio d''oliva.',
   '', 20),
  (31, 'Oggettistica tradizionale', 'Boccale da Birra Tedesco "Hofbräuhaus" (Bierkrug)',
   'Tradizionale boccale da birra in gres smaltato blu cobalto e beige lavorato a rilievo, con raffigurazione della storica birreria Hofbräuhaus di Monaco di Baviera e coperchio conico in peltro cesellato.',
   '', 20),
  (32, 'Enogastronomia di pregio', 'Olio Extravergine d''Oliva Biologico "Masseria Calderoso" (5 litri)',
   'Latta da 5 litri di Olio Extravergine d''Oliva Biologico prodotto da Masseria Calderoso.',
   '', 35),
  (33, 'Profumazione ambiente e artigianato', 'Diffusore Pendente in Ceramica con Olio Essenziale "OUWR"',
   'Cofanetto regalo del marchio OUWR contenente un medaglione pendente in ceramica porosa scolpita a motivi floreali con nodo decorativo e doppia nappa in seta rosa e tortora, accompagnato da un flacone contagocce di olio essenziale profumato.',
   'Set di oggetti donati dalla Repubblica di Corea per la Santa Sede.', 15),
  (34, 'Oggettistica e complementi', 'Fermacarte a Cupola in Cristallo "Longevity" (Made in Korea)',
   'Fermacarte decorativo a cupola in cristallo ("Crystal Dome Longevity Paperweight") con illustrazione tradizionale coreana bianco-blu raffigurante un cervo e motivi naturalistici simbolo di longevità, accompagnato dalla sua scatola originale.',
   'Set di oggetti donati dalla Repubblica di Corea per la Santa Sede. Replica della dotazione ufficiale del presidente coreano Lee jae-myung.', 20),
  (35, 'Enogastronomia di pregio', 'Osulloc — Sejak Jeju Organic Green Tea (80 g)',
   'Pregiato tè verde biologico coreano di primo raccolto proveniente dall''isola di Jeju ("Sejak - Traditional premium green tea with delicate scent"), custodito nel suo elegante barattolo metallico cilindrico verde salvia e nero da 80 g.',
   'Set di oggetti donati dalla Repubblica di Corea per la Santa Sede.', 12),
  (36, 'Artigianato e cancelleria', 'Taccuino Tradizionale Coreano Intarsiato in Madreperla (Najeonchilgi)',
   'Elegante blocco note con copertina nera finemente decorata a motivi floreali iridescenti in madreperla secondo l''arte tradizionale coreana Najeonchilgi, dotato di segnalibro con pendente decorativo.',
   'Set di oggetti donati dalla Repubblica di Corea per la Santa Sede.', 18),
  (37, 'Oggetti commemorativi', 'Tappo per Vino da Collezione "Dignity of the Royal Family" (Corea)',
   'Tappo decorativo per bottiglia in metallo smaltato raffigurante la tigre e la gazza della tradizione pittorica Joseon ("600 years ago, a gift from the king of Joseon to you"), presentato in cofanetto espositivo rosso e blu apribile a libro.',
   'Set di oggetti donati dalla Repubblica di Corea per la Santa Sede.', 12),
  (38, 'Enogastronomia di pregio', 'Honey Ginger Tea (Infuso Coreano al Miele e Zenzero)',
   'Confezione di tè tradizionale coreano al miele e zenzero ("벌꿀 생강차") dal gusto dolce e aromatico.',
   'Set di oggetti donati dalla Repubblica di Corea per la Santa Sede.', 5),
  (39, 'Benessere e cosmesi', 'Beauty of Joseon — Green Plum Refreshing Cleanser',
   'Detergente viso coreano in gel a pH basso formulato con acqua di prugna verde (24,5%) ed estratto di fagiolo mungo ("산뜻청매실클렌저").',
   'Set di oggetti donati dalla Repubblica di Corea per la Santa Sede.', 5),
  (40, 'Oggetti commemorativi', 'Agenda Ufficiale Arma dei Carabinieri 2021',
   'Agenda istituzionale 2021 con copertina rigida nera testurizzata, fregio della Fiamma e scritta "CARABINIERI" impressi a rilievo tono su tono e anno 2021 in argento.',
   'Dono dal comando generale dei Carabinieri di Roma. Oggetto da collezione.', 10),
  (41, 'Oggetti commemorativi', 'Calendario Storico dell''Arma dei Carabinieri 2021',
   'Edizione ufficiale da collezione del Calendario Storico dell''Arma dei Carabinieri 2021 con copertina artistica illustrata e cordoncino intrecciato rosso e blu con nappa.',
   'Dono dal comando generale dei Carabinieri di Roma. Oggetto da collezione.', 10),
  (42, 'Musica e collezionismo istituzionale', 'Vinile e CD "Il Centenario della Banda Musicale dell''Arma dei Carabinieri" (Sanremo 2020)',
   'Edizione celebrativa sigillata comprensiva di disco in vinile LP e CD dedicati all''esibizione del Centenario della Banda Musicale dell''Arma dei Carabinieri al Festival di Sanremo 2020.',
   'Dono dal comando generale dei Carabinieri di Roma. Oggetto da collezione.', 25),
  -- Vini dell'Abbazia: base = prezzo dello shop dell'Abbazia; tre bottiglie
  -- ciascuno (le due copie si creano piu sotto, con la stessa foto).
  (43, 'Vini dell''Abbazia di Monte Oliveto Maggiore', 'Vino "Monaco Rosso" Toscana IGT (0,75 l)',
   'Rosso da uve Cabernet Sauvignon, Sangiovese e Merlot, affinato 12 mesi in tonneaux di rovere francese. Colore rubino, profumo erbaceo con frutta rossa e spezie dolci. Dall''azienda agricola dell''Abbazia di Monte Oliveto Maggiore (Asciano, Siena); tre bottiglie, all''asta come lotti separati.',
   '', 25),
  (44, 'Vini dell''Abbazia di Monte Oliveto Maggiore', 'Vino "1319" Toscana IGT (0,75 l)',
   'Rosso da uve Cabernet Sauvignon, Sangiovese e Merlot, affinato 12 mesi in botti di rovere di Slavonia e tonneaux e 6 mesi in bottiglia. Complesso, con note di vaniglia, tabacco e spezie: per carni rosse e selvaggina, o da meditazione. Dall''azienda agricola dell''Abbazia di Monte Oliveto Maggiore (Asciano, Siena); tre bottiglie, all''asta come lotti separati.',
   '', 25),
  (45, 'Vini dell''Abbazia di Monte Oliveto Maggiore', 'Vino "Cœnobium" Grance Senesi DOC (0,75 l)',
   'Rosso da uve Sangiovese, in prevalenza, e Merlot, affinato almeno 6 mesi in bottiglia. Dall''azienda agricola dell''Abbazia di Monte Oliveto Maggiore (Asciano, Siena); tre bottiglie, all''asta come lotti separati.',
   '', 14),
  (46, 'Vini dell''Abbazia di Monte Oliveto Maggiore', 'Vino "Sancte Benedicte" Toscana Rosso IGT (0,75 l)',
   'Rosso da uve Sangiovese, affinato 6 mesi in acciaio. Dall''azienda agricola dell''Abbazia di Monte Oliveto Maggiore (Asciano, Siena); tre bottiglie, all''asta come lotti separati.',
   '', 11),
  (47, 'Vini dell''Abbazia di Monte Oliveto Maggiore', 'Vino "In Albis" Vermentino Toscana IGT (0,75 l)',
   'Bianco da uve Vermentino, fresco e minerale, con note di frutta a polpa bianca. Premiato al Premio Vermentino 2024. Dall''azienda agricola dell''Abbazia di Monte Oliveto Maggiore (Asciano, Siena); tre bottiglie, all''asta come lotti separati.',
   '', 14)
-- Rieseguire il file aggiorna categorie, descrizioni e provenienze ma non i
-- nomi e le basi d'asta, che si cambiano dal gestionale. Non tocca i lotti
-- duplicati dal gestionale, ne 9 e 17, divisi piu sotto solo se senza offerte.
on conflict (numero) do update set
  categoria = excluded.categoria, descrizione = excluded.descrizione,
  provenienza = excluded.provenienza
  where public.asta_lotti.copia_di is null and public.asta_lotti.numero not in (9, 17);

alter table public.asta_lotti enable row level security;
revoke all on table public.asta_lotti from anon, authenticated;
grant select on table public.asta_lotti to anon, authenticated;
-- Due policy: is_admin() non e eseguibile da anon, quindi i visitatori non
-- collegati hanno la loro, senza chiamarla.
drop policy if exists "tutti vedono i lotti" on public.asta_lotti;
create policy "tutti vedono i lotti" on public.asta_lotti
  for select to anon
  using (attivo);
drop policy if exists "chi e collegato vede i lotti" on public.asta_lotti;
create policy "chi e collegato vede i lotti" on public.asta_lotti
  for select to authenticated
  using (attivo or (select public.is_admin()));
grant update (attivo, base, titolo) on table public.asta_lotti to authenticated;
drop policy if exists "amministratori ritirano i lotti" on public.asta_lotti;
drop policy if exists "amministratori modificano i lotti" on public.asta_lotti;
create policy "amministratori modificano i lotti" on public.asta_lotti
  for update to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()) and base = trunc(base) and base between 1 and 100000
              and titolo = btrim(titolo) and char_length(titolo) between 2 and 200);

-- --------------------------------------------------------------------------
-- 2. Partecipanti: una riga per account, creata alla registrazione con i dati
--    del modulo. Ognuno vede e corregge solo la propria.
-- --------------------------------------------------------------------------
create table if not exists public.asta_partecipanti (
  user_id         uuid primary key references auth.users (id) on delete cascade,
  nome            text not null check (char_length(nome)     between 1 and 80),
  cognome         text not null check (char_length(cognome)  between 1 and 80),
  email           text not null,
  telefono        text not null check (char_length(telefono) between 6 and 40),
  regolamento_il  timestamptz not null,
  privacy_il      timestamptz not null,
  creato_il       timestamptz not null default now()
);

alter table public.asta_partecipanti enable row level security;
revoke all on table public.asta_partecipanti from anon, authenticated;
grant select on table public.asta_partecipanti to authenticated;
grant update (nome, cognome, telefono) on table public.asta_partecipanti to authenticated;
drop policy if exists "ognuno vede i propri dati" on public.asta_partecipanti;
create policy "ognuno vede i propri dati" on public.asta_partecipanti
  for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));
drop policy if exists "ognuno corregge i propri dati" on public.asta_partecipanti;
create policy "ognuno corregge i propri dati" on public.asta_partecipanti
  for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Alla registrazione la pagina manda nome, cognome, telefono e le accettazioni
-- nei metadati dell'account: qui diventano la riga del partecipante. Gli account
-- creati a mano (per esempio gli amministratori) non hanno quei dati e si saltano.
create or replace function public.asta_nuovo_partecipante()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  m jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
begin
  if m->>'asta' = 'si' and coalesce(m->>'nome','') <> '' then
    insert into public.asta_partecipanti (user_id, nome, cognome, email, telefono, regolamento_il, privacy_il)
    values (new.id, left(trim(m->>'nome'), 80), left(trim(m->>'cognome'), 80), lower(new.email),
            left(trim(m->>'telefono'), 40), now(), now())
    on conflict (user_id) do nothing;
  end if;
  return new;
exception when others then
  -- Un dato sbagliato non deve bloccare la registrazione: la pagina chiede di
  -- completare il profilo se la riga manca.
  return new;
end;
$$;

drop trigger if exists asta_nuovo_partecipante on auth.users;
create trigger asta_nuovo_partecipante
  after insert on auth.users
  for each row execute function public.asta_nuovo_partecipante();

-- Per chi si e registrato ma non ha la riga (dati mancanti o non validi).
create or replace function public.asta_completa_profilo(p_nome text, p_cognome text, p_telefono text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  utente uuid := (select auth.uid());
begin
  if utente is null then raise exception 'accesso richiesto'; end if;
  insert into public.asta_partecipanti (user_id, nome, cognome, email, telefono, regolamento_il, privacy_il)
  select utente, trim(p_nome), trim(p_cognome), lower(u.email), trim(p_telefono), now(), now()
    from auth.users u where u.id = utente
  on conflict (user_id) do update set nome = excluded.nome, cognome = excluded.cognome,
                                      telefono = excluded.telefono;
end;
$$;

-- --------------------------------------------------------------------------
-- 3. Offerte. Irrevocabili: nessuno puo modificarle o cancellarle dalla pagina.
-- --------------------------------------------------------------------------
create table if not exists public.asta_offerte (
  id               bigint generated always as identity primary key,
  lotto            integer       not null references public.asta_lotti (numero),
  user_id          uuid          not null references public.asta_partecipanti (user_id),
  importo          numeric(10,2) not null check (importo > 0),
  creato_il        timestamptz   not null default now(),
  -- avviso "offerta superata": null = nessuno, 'da_inviare', 'inviato', 'superfluo'
  avviso_stato     text,
  avviso_il        timestamptz,
  avviso_tentativi integer       not null default 0,
  avviso_prossimo  timestamptz   not null default now(),
  avviso_errore    text
);
create index if not exists asta_offerte_lotto_idx on public.asta_offerte (lotto, importo desc);
create index if not exists asta_offerte_utente_idx on public.asta_offerte (user_id);

alter table public.asta_offerte enable row level security;
revoke all on table public.asta_offerte from anon, authenticated;
grant select on table public.asta_offerte to authenticated;
drop policy if exists "ognuno vede le proprie offerte" on public.asta_offerte;
create policy "ognuno vede le proprie offerte" on public.asta_offerte
  for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));

-- La base d'asta si puo cambiare solo finche il lotto non ha offerte: dopo,
-- chi ha offerto ha accettato quella base e il minimo dipende dalle offerte.
create or replace function public.asta_base_ferma()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.base <> old.base and exists (select 1 from public.asta_offerte where lotto = old.numero) then
    raise exception 'Il lotto % ha già delle offerte: la base d''asta non si può più cambiare.', old.numero;
  end if;
  return new;
end;
$$;
revoke all on function public.asta_base_ferma() from public, anon, authenticated;
drop trigger if exists asta_base_ferma on public.asta_lotti;
create trigger asta_base_ferma
  before update of base on public.asta_lotti
  for each row execute function public.asta_base_ferma();

-- Quello che vedono tutti: per lotto, quante offerte e la piu alta. Niente nomi.
create or replace function public.asta_stato()
returns table (lotto integer, offerte integer, massima numeric, minima_prossima numeric, chiusura timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select l.numero,
         count(o.id)::integer,
         max(o.importo),
         case when max(o.importo) is null then l.base
              else max(o.importo) + public.asta_rilancio(max(o.importo)) end,
         public.asta_chiusura()
    from public.asta_lotti l
    left join public.asta_offerte o on o.lotto = l.numero
   where l.attivo
   group by l.numero, l.base
   order by l.numero;
$$;

-- Fare un'offerta. Restituisce il nuovo stato del lotto.
create or replace function public.asta_offri(p_lotto integer, p_importo numeric)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  utente   uuid := (select auth.uid());
  l        public.asta_lotti;
  migliore public.asta_offerte;
  minimo   numeric;
begin
  if utente is null then
    raise exception 'Per fare un''offerta devi accedere.';
  end if;
  if not exists (select 1 from public.asta_partecipanti where user_id = utente) then
    raise exception 'Completa prima i tuoi dati: nome, cognome e telefono.';
  end if;
  if now() > public.asta_chiusura() then
    raise exception 'Le pre-offerte sono chiuse: ci vediamo all''asta del 20 dicembre.';
  end if;
  if (select count(*) from public.asta_offerte
       where user_id = utente and creato_il > now() - interval '1 hour') >= 40 then
    raise exception 'Troppe offerte in poco tempo: riprova più tardi.';
  end if;

  -- Blocca il lotto: due offerte contemporanee vengono messe in fila.
  select * into l from public.asta_lotti where numero = p_lotto and attivo for update;
  if not found then
    raise exception 'Lotto non disponibile.';
  end if;

  select * into migliore from public.asta_offerte
   where lotto = p_lotto order by importo desc, creato_il limit 1;
  minimo := case when migliore.id is null then l.base
                 else migliore.importo + public.asta_rilancio(migliore.importo) end;

  if p_importo is null or p_importo <> trunc(p_importo) then
    raise exception 'L''offerta deve essere in euro interi.';
  end if;
  if p_importo < minimo then
    raise exception 'L''offerta minima per questo lotto ora è % euro.', minimo;
  end if;
  if p_importo > 100000 then
    raise exception 'Importo non valido.';
  end if;

  insert into public.asta_offerte (lotto, user_id, importo) values (p_lotto, utente, p_importo);

  -- Chi era in testa ed e un'altra persona riceve l'avviso.
  if migliore.id is not null and migliore.user_id <> utente then
    update public.asta_offerte set avviso_stato = 'da_inviare', avviso_prossimo = now()
     where id = migliore.id;
  end if;

  return jsonb_build_object('lotto', p_lotto, 'massima', p_importo,
                            'minima_prossima', p_importo + public.asta_rilancio(p_importo));
end;
$$;

-- Cancellare il proprio account: possibile solo senza offerte, che impegnano.
create or replace function public.asta_elimina_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  utente uuid := (select auth.uid());
begin
  if utente is null then raise exception 'accesso richiesto'; end if;
  if exists (select 1 from public.asta_offerte where user_id = utente) then
    raise exception 'Hai fatto delle offerte, che ti impegnano fino all''asta: per cancellare i dati scrivici.';
  end if;
  if exists (select 1 from public.amministratori where user_id = utente) then
    raise exception 'Gli account degli amministratori non si cancellano da qui.';
  end if;
  delete from auth.users where id = utente;
end;
$$;

revoke all on function public.asta_nuovo_partecipante() from public, anon, authenticated;
revoke all on function public.asta_completa_profilo(text, text, text) from public, anon;
revoke all on function public.asta_offri(integer, numeric) from public, anon;
revoke all on function public.asta_elimina_account() from public, anon;
grant execute on function public.asta_completa_profilo(text, text, text) to authenticated;
grant execute on function public.asta_offri(integer, numeric) to authenticated;
grant execute on function public.asta_elimina_account() to authenticated;
grant execute on function public.asta_stato() to anon, authenticated;

-- Offerte annullate dagli amministratori (per esempio un importo sbagliato,
-- su richiesta di chi l'ha fatta). L'offerta esce dall'asta ma resta qui, con
-- chi l'ha annullata, quando e perche. Si cancella con la pulizia finale.
create table if not exists public.asta_offerte_annullate (
  id            bigint        primary key,
  lotto         integer       not null,
  user_id       uuid          not null,
  nome          text          not null,
  cognome       text          not null,
  email         text          not null,
  importo       numeric(10,2) not null,
  creato_il     timestamptz   not null,
  annullata_il  timestamptz   not null default now(),
  annullata_da  uuid          not null,
  motivo        text          not null
);
alter table public.asta_offerte_annullate enable row level security;
revoke all on table public.asta_offerte_annullate from anon, authenticated;
grant select on table public.asta_offerte_annullate to authenticated;
drop policy if exists "amministratori vedono le offerte annullate" on public.asta_offerte_annullate;
create policy "amministratori vedono le offerte annullate" on public.asta_offerte_annullate
  for select to authenticated
  using ((select public.is_admin()));

create or replace function public.asta_annulla_offerta(p_id bigint, p_motivo text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  o public.asta_offerte;
  p public.asta_partecipanti;
  motivo text := btrim(coalesce(p_motivo, ''));
begin
  if not public.is_admin() then
    raise exception 'Solo gli amministratori possono annullare un''offerta.';
  end if;
  if char_length(motivo) < 3 or char_length(motivo) > 500 then
    raise exception 'Scrivi il motivo dell''annullamento (da 3 a 500 caratteri).';
  end if;
  select * into o from public.asta_offerte where id = p_id;
  if not found then
    raise exception 'Offerta non trovata: forse e gia stata annullata.';
  end if;
  -- Stesso blocco di asta_offri: nessuna offerta nuova sul lotto nel frattempo.
  perform 1 from public.asta_lotti where numero = o.lotto for update;
  select * into o from public.asta_offerte where id = p_id;
  if not found then
    raise exception 'Offerta non trovata: forse e gia stata annullata.';
  end if;
  select * into p from public.asta_partecipanti where user_id = o.user_id;
  insert into public.asta_offerte_annullate
    (id, lotto, user_id, nome, cognome, email, importo, creato_il, annullata_da, motivo)
  values (o.id, o.lotto, o.user_id, coalesce(p.nome, ''), coalesce(p.cognome, ''), coalesce(p.email, ''),
          o.importo, o.creato_il, (select auth.uid()), motivo);
  delete from public.asta_offerte where id = p_id;
end;
$$;
revoke all on function public.asta_annulla_offerta(bigint, text) from public, anon;

-- Duplicare un lotto (per oggetti uguali): numero nuovo, stessi testi, base e
-- foto, nessuna offerta. Restituisce il numero del nuovo lotto.
create or replace function public.asta_duplica_lotto(p_numero integer)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  l     public.asta_lotti;
  nuovo integer;
begin
  if not public.is_admin() then
    raise exception 'Solo gli amministratori possono duplicare un lotto.';
  end if;
  select * into l from public.asta_lotti where numero = p_numero;
  if not found then
    raise exception 'Lotto non trovato.';
  end if;
  -- Un duplicato alla volta, cosi due amministratori non prendono lo stesso numero.
  perform pg_advisory_xact_lock(hashtext('asta_duplica_lotto'));
  select coalesce(max(numero), 0) + 1 into nuovo from public.asta_lotti;
  insert into public.asta_lotti (numero, categoria, titolo, descrizione, provenienza, base, attivo, copia_di)
  values (nuovo, l.categoria, l.titolo, l.descrizione, l.provenienza, l.base, true, coalesce(l.copia_di, l.numero));
  return nuovo;
end;
$$;

-- Eliminare un duplicato creato per sbaglio: solo se e una copia e non ha offerte.
create or replace function public.asta_elimina_copia(p_numero integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Solo gli amministratori possono eliminare un lotto.';
  end if;
  perform 1 from public.asta_lotti where numero = p_numero and copia_di is not null for update;
  if not found then
    raise exception 'Si possono eliminare solo i lotti duplicati.';
  end if;
  if exists (select 1 from public.asta_offerte where lotto = p_numero) then
    raise exception 'Il lotto % ha delle offerte: non si puo eliminare, al massimo ritirarlo dalla pagina.', p_numero;
  end if;
  delete from public.asta_lotti where numero = p_numero;
end;
$$;
revoke all on function public.asta_duplica_lotto(integer) from public, anon;
revoke all on function public.asta_elimina_copia(integer) from public, anon;
grant execute on function public.asta_duplica_lotto(integer) to authenticated;
grant execute on function public.asta_elimina_copia(integer) to authenticated;
grant execute on function public.asta_annulla_offerta(bigint, text) to authenticated;

-- --------------------------------------------------------------------------
-- Un pezzo per lotto
-- --------------------------------------------------------------------------
-- I lotti 9 e 17 contenevano due set uguali: diventano un set ciascuno, con
-- una copia (stessa foto), ma solo se nessuno ha ancora offerto, perche chi ha
-- offerto lo ha fatto per entrambi. Le bottiglie dell'Abbazia sono tre per
-- vino: l'originale (43-47) e due copie. Le copie prendono il primo numero
-- libero, come quelle fatte dal gestionale. Rieseguire non crea doppioni.
do $$
declare
  v integer;
begin
  perform pg_advisory_xact_lock(hashtext('asta_duplica_lotto'));

  if not exists (select 1 from public.asta_offerte where lotto = 9)
     and not exists (select 1 from public.asta_lotti where copia_di = 9)
     and exists (select 1 from public.asta_lotti where numero = 9 and titolo in (
           'Due set di Gemelli da Polso Argentati con Incisione Guardia di Finanza',
           'Gemelli da Polso Argentati con Incisione Guardia di Finanza')) then
    update public.asta_lotti
       set titolo = 'Gemelli da Polso Argentati con Incisione Guardia di Finanza',
           descrizione = 'Una coppia di gemelli da polso rettangolari in metallo argentato lucido con incisione stilizzata a rilievo (GDF), nella sua scatola rigida nera con custodia morbida coordinata. Ci sono due set uguali, all''asta come lotti separati: la foto li mostra entrambi.',
           base = 15
     where numero = 9;
    insert into public.asta_lotti (numero, categoria, titolo, descrizione, provenienza, base, attivo, copia_di)
    select (select max(numero) + 1 from public.asta_lotti), categoria, titolo, descrizione, provenienza, base, true, 9
      from public.asta_lotti where numero = 9;
  elsif exists (select 1 from public.asta_lotti where numero = 9 and titolo like 'Due set%') then
    raise warning 'Il lotto 9 ha gia offerte: resta un lotto unico con due set.';
  end if;

  if not exists (select 1 from public.asta_offerte where lotto = 17)
     and not exists (select 1 from public.asta_lotti where copia_di = 17)
     and exists (select 1 from public.asta_lotti where numero = 17 and titolo in (
           'Due Set di Statuine di Angeli in Ceramica Opaca',
           'Coppia di Statuine di Angeli in Ceramica Opaca (in bustine trasparenti)')) then
    update public.asta_lotti
       set titolo = 'Coppia di Statuine di Angeli in Ceramica Opaca (in bustine trasparenti)',
           descrizione = 'Due piccole sculture bianche a finitura opaca raffiguranti angioletti con un fiore in mano, confezionate singolarmente in buste trasparenti con laccetto oro. L''altra coppia, in scatola di acetato, e all''asta come lotto separato: la foto le mostra entrambe.',
           base = 5
     where numero = 17;
    insert into public.asta_lotti (numero, categoria, titolo, descrizione, provenienza, base, attivo, copia_di)
    select (select max(numero) + 1 from public.asta_lotti), categoria,
           'Coppia di Statuine di Angeli in Ceramica Opaca (in scatola di acetato)',
           'Due piccole sculture bianche a finitura opaca raffiguranti angioletti con un fiore in mano, in scatola di acetato. L''altra coppia, in bustine trasparenti, e all''asta come lotto separato: la foto le mostra entrambe.',
           provenienza, 5, true, 17
      from public.asta_lotti where numero = 17;
  elsif exists (select 1 from public.asta_lotti where numero = 17 and titolo like 'Due Set%') then
    raise warning 'Il lotto 17 ha gia offerte: resta un lotto unico con due set.';
  end if;

  for v in 43..47 loop
    if not exists (select 1 from public.asta_lotti where numero = v and copia_di is null and titolo like 'Vino %') then
      raise warning 'Il lotto % non e il vino previsto (numero gia usato da un duplicato?): copie non create.', v;
      continue;
    end if;
    while (select count(*) from public.asta_lotti where copia_di = v) < 2 loop
      insert into public.asta_lotti (numero, categoria, titolo, descrizione, provenienza, base, attivo, copia_di)
      select (select max(numero) + 1 from public.asta_lotti), categoria, titolo, descrizione, provenienza, base, true, v
        from public.asta_lotti where numero = v;
    end loop;
  end loop;
end;
$$;

-- --------------------------------------------------------------------------
-- 4. Coda degli avvisi "offerta superata". Usa la stessa Edge Function e lo
--    stesso segreto delle email dei pre-ordini (email.sql).
-- --------------------------------------------------------------------------
create or replace function public.asta_coda_avvisi()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  segreto text;
  x       record;
  r       extensions.http_response;
  errore  text;
begin
  if not pg_try_advisory_xact_lock(hashtext('asta_coda_avvisi')) then
    return;
  end if;
  select decrypted_secret into segreto
    from vault.decrypted_secrets where name = 'preordini_webhook_secret';
  perform extensions.http_set_curlopt('CURLOPT_TIMEOUT_MS', '30000');

  for x in
    select o.id, o.importo, o.lotto, o.user_id, p.nome, p.email, l.titolo,
           (select max(importo) from public.asta_offerte where lotto = o.lotto) as massima
      from public.asta_offerte o
      join public.asta_partecipanti p on p.user_id = o.user_id
      join public.asta_lotti l on l.numero = o.lotto
     where o.avviso_stato = 'da_inviare' and o.avviso_prossimo <= now() and o.avviso_tentativi < 10
     order by o.avviso_prossimo
     limit 10
  loop
    -- Se nel frattempo ha rilanciato ed e di nuovo in testa, l'avviso non serve.
    if exists (select 1 from public.asta_offerte
                where lotto = x.lotto and user_id = x.user_id and importo >= x.massima) then
      update public.asta_offerte set avviso_stato = 'superfluo' where id = x.id;
      continue;
    end if;
    errore := null;
    begin
      r := extensions.http((
        'POST',
        'https://yjccxzgincnywepxspkh.supabase.co/functions/v1/preordine-email',
        array[extensions.http_header('x-segreto', segreto)],
        'application/json',
        jsonb_build_object('tipo', 'offerta_superata',
          'nome', x.nome, 'email', x.email, 'lotto', x.lotto, 'titolo', x.titolo,
          'tua', x.importo, 'massima', x.massima,
          'minima', x.massima + public.asta_rilancio(x.massima),
          'chiusura', public.asta_chiusura())::text
      )::extensions.http_request);
      if r.status <> 200 then
        errore := 'HTTP ' || r.status || ': ' || left(r.content, 300);
      elsif r.content::jsonb->>'avviso' <> 'inviata' then
        errore := r.content::jsonb->>'avviso';
      end if;
    exception when others then
      errore := sqlerrm;
    end;

    update public.asta_offerte set
      avviso_stato     = case when errore is null then 'inviato' else avviso_stato end,
      avviso_il        = case when errore is null then now() else avviso_il end,
      avviso_errore    = errore,
      avviso_tentativi = case when errore is null then avviso_tentativi else avviso_tentativi + 1 end,
      avviso_prossimo  = case when errore is null then avviso_prossimo
                              else now() + least(interval '5 minutes' * power(3, avviso_tentativi), interval '6 hours') end
    where id = x.id;
  end loop;
end;
$$;
revoke all on function public.asta_coda_avvisi() from public, anon, authenticated;
select cron.schedule('asta-avvisi', '* * * * *', 'select public.asta_coda_avvisi()');

-- --------------------------------------------------------------------------
-- 5. Conservazione: dopo la data di asta_conservazione() si cancellano offerte,
--    iscrizioni e account dei partecipanti (non degli amministratori).
-- --------------------------------------------------------------------------
create or replace function public.asta_pulizia()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if now() < public.asta_conservazione() then
    return;
  end if;
  delete from public.asta_offerte;
  delete from public.asta_offerte_annullate;
  delete from auth.users u
   where exists (select 1 from public.asta_partecipanti p where p.user_id = u.id)
     and not exists (select 1 from public.amministratori a where a.user_id = u.id);
  delete from public.asta_partecipanti;
end;
$$;
revoke all on function public.asta_pulizia() from public, anon, authenticated;
select cron.schedule('asta-pulizia', '30 3 * * *', 'select public.asta_pulizia()');

-- --------------------------------------------------------------------------
-- Interrogazioni comode
-- --------------------------------------------------------------------------
-- Per ogni lotto, l'offerta piu alta e chi l'ha fatta (per la sera dell'asta):
--   select distinct on (o.lotto) o.lotto, l.titolo, o.importo, p.nome, p.cognome, p.telefono, p.email
--   from public.asta_offerte o
--   join public.asta_lotti l on l.numero = o.lotto
--   join public.asta_partecipanti p on p.user_id = o.user_id
--   order by o.lotto, o.importo desc, o.creato_il;
--
-- Avvisi non partiti:
--   select id, lotto, avviso_tentativi, avviso_errore from public.asta_offerte
--   where avviso_stato = 'da_inviare';
