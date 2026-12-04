-- Gestione dei pre-ordini - Associazione Ss. Pietro e Paolo
-- Da eseguire nel SQL Editor del progetto, DOPO schema.sql ed email.sql.
-- Si puo rieseguire senza danni.
--
-- Cosa aggiunge:
--   1. il listino sul server: prezzi e nomi delle righe li decide il database,
--      non il browser di chi ordina;
--   2. gli stati di ogni pre-ordine (pagato, ritirato, archiviato) e le note interne;
--   3. l'accesso alla pagina /gestione per gli amministratori, e solo per loro;
--   4. lo storico delle modifiche fatte dalla pagina di gestione.

-- --------------------------------------------------------------------------
-- 1. Listino. I prezzi che contano sono questi: la pagina pubblica li legge
--    da qui, e il database ricalcola con questi ogni pre-ordine. La lista
--    PRODOTTI in app.js tiene descrizioni e foto, e i prezzi di riserva se il
--    listino non risponde: tienila allineata.
--    Prezzo e "attivo" (se l'articolo compare sulla pagina) si cambiano dalla
--    pagina di gestione, in Catalogo: i prezzi qui sotto sono solo quelli di
--    partenza. Rieseguire questo file aggiorna nomi, taglie e ordine ma non
--    tocca prezzi e scelta di cosa mostrare.
--    Un pre-ordine tiene il prezzo del momento in cui e stato fatto, anche se
--    poi il prezzo cambia o lo si modifica dalla gestione.
-- --------------------------------------------------------------------------
create table if not exists public.listino (
  id      text primary key,
  nome    text          not null,
  prezzo  numeric(10,2) not null check (prezzo >= 0),
  taglie  boolean       not null default false,
  ordine  integer       not null default 0,
  attivo  boolean       not null default true
);

insert into public.listino (id, nome, prezzo, taglie, ordine, attivo) values
  ('polo',                   'Polo bianca',             30, true,   1, true),
  ('t_shirt',                'T-shirt nera',            20, true,   2, true),
  ('felpa_con_cappuccio',    'Felpa con cappuccio',     45, true,   3, false),
  ('felpa_con_mezza_zip',    'Felpa con mezza zip',     35, true,   4, false),
  ('cravatta',               'Cravatta blu',            20, false,  5, true),
  ('sciarpa_in_maglia_nera', 'Sciarpa nera',            20, false,  6, false),
  ('cappellino',             'Cappellino bianco',       10, false,  7, true),
  ('zaino',                  'Zaino nero',              25, false,  8, true),
  ('zaino_antifurto',        'Zaino antifurto',         45, false,  9, false),
  ('bottiglia_termica',      'Bottiglia termica rossa', 25, false, 10, true),
  ('tazza',                  'Tazza in ceramica',       10, false, 11, true),
  ('penna_in_alluminio',     'Penna in alluminio',       2, false, 12, true),
  ('ombrello',               'Ombrello nero',           20, false, 13, true)
on conflict (id) do update set
  nome = excluded.nome, taglie = excluded.taglie, ordine = excluded.ordine;

alter table public.listino enable row level security;
revoke all on table public.listino from anon, authenticated;

-- Ricalcola ogni riga dal listino: nome, prezzo e totale arrivano da qui, e
-- cosi anche pezzi e totale del pre-ordine. Rifiuta articoli o taglie che non
-- esistono. Vale sia per i pre-ordini nuovi sia per le modifiche in gestione.
create or replace function public.preordini_prezzi()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  r       jsonb;
  art     public.listino;
  prezzo  numeric;
  taglia  text;
  qta     integer;
  nuove   jsonb   := '[]'::jsonb;
  n       integer := 0;
  somma   numeric := 0;
begin
  if jsonb_typeof(new.righe) <> 'array' or jsonb_array_length(new.righe) = 0 then
    raise exception 'il pre-ordine non contiene articoli';
  end if;

  for r in select value from jsonb_array_elements(new.righe) loop
    select * into art from public.listino where id = r->>'id';
    if not found then
      raise exception 'articolo sconosciuto: %', coalesce(r->>'id', '?');
    end if;
    -- Un articolo nascosto dalla pagina non si puo piu ordinare, ma i
    -- pre-ordini gia fatti si possono ancora modificare.
    if not art.attivo and tg_op = 'INSERT' then
      raise exception 'articolo non piu disponibile: %', art.nome;
    end if;

    taglia := coalesce(r->>'taglia', '');
    if art.taglie and taglia not in ('S','M','L','XL','2XL') then
      raise exception 'taglia non valida per %: %', art.nome, taglia;
    end if;
    if not art.taglie then taglia := ''; end if;

    begin
      qta := (r->>'qta')::integer;
    exception when others then
      raise exception 'quantita non valida per %', art.nome;
    end;
    if qta is null or qta < 1 or qta > 100 then
      raise exception 'quantita non valida per %', art.nome;
    end if;

    -- Nelle modifiche un articolo che era gia nel pre-ordine tiene il suo
    -- prezzo di allora; quelli aggiunti prendono il prezzo di oggi.
    prezzo := art.prezzo;
    if tg_op = 'UPDATE' then
      select coalesce((e->>'prezzo')::numeric, art.prezzo) into prezzo
        from jsonb_array_elements(old.righe) e
       where e->>'id' = art.id
       limit 1;
      prezzo := coalesce(prezzo, art.prezzo);
    end if;

    nuove := nuove || jsonb_build_array(jsonb_build_object(
      'id', art.id, 'nome', art.nome, 'taglia', taglia, 'qta', qta,
      'prezzo', prezzo, 'totale', prezzo * qta));
    n     := n + qta;
    somma := somma + prezzo * qta;
  end loop;

  new.righe  := nuove;
  new.pezzi  := n;
  new.totale := somma;
  return new;
end;
$$;

drop trigger if exists preordini_prezzi on public.preordini;
create trigger preordini_prezzi
  before insert or update of righe on public.preordini
  for each row execute function public.preordini_prezzi();

-- --------------------------------------------------------------------------
-- 2. Stati del pre-ordine e note interne.
-- --------------------------------------------------------------------------
alter table public.preordini
  add column if not exists pagato_il      timestamptz,
  add column if not exists ritirato_il    timestamptz,
  add column if not exists archiviato_il  timestamptz,
  add column if not exists note_interne   text,
  add column if not exists modificato_il  timestamptz;

alter table public.preordini drop constraint if exists preordini_note_interne_lunghezza;
alter table public.preordini add constraint preordini_note_interne_lunghezza
  check (char_length(coalesce(note_interne, '')) <= 2000);

-- --------------------------------------------------------------------------
-- 3. Amministratori. Chi e in questa tabella vede e gestisce i pre-ordini dalla
--    pagina /gestione; tutti gli altri, anche se riuscissero a creare un
--    account, non vedono nulla.
--    Per aggiungere un amministratore, dopo averlo creato in
--    Authentication > Users:
--      insert into public.amministratori (user_id)
--      select id from auth.users where email = 'indirizzo@esempio.it'
--      on conflict do nothing;
-- --------------------------------------------------------------------------
create table if not exists public.amministratori (
  user_id   uuid primary key references auth.users (id) on delete cascade,
  creato_il timestamptz not null default now()
);
alter table public.amministratori enable row level security;
revoke all on table public.amministratori from anon, authenticated;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.amministratori where user_id = (select auth.uid()));
$$;
revoke all on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

-- Il listino e pubblico: la pagina lo legge per sapere cosa mostrare e a che
-- prezzo. Solo gli amministratori possono cambiare prezzi e cosa mostrare.
grant select on table public.listino to anon, authenticated;
drop policy if exists "amministratori leggono il listino" on public.listino;
drop policy if exists "tutti leggono il listino" on public.listino;
create policy "tutti leggono il listino"
  on public.listino for select to anon, authenticated
  using (true);

grant update (attivo, prezzo) on table public.listino to authenticated;
drop policy if exists "amministratori scelgono cosa mostrare" on public.listino;
drop policy if exists "amministratori modificano il listino" on public.listino;
create policy "amministratori modificano il listino"
  on public.listino for update to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()) and prezzo between 0 and 10000);

-- Lettura, modifica e cancellazione dei pre-ordini.
grant select on table public.preordini to authenticated;
revoke update on table public.preordini from authenticated;
grant update (nome, cognome, email, telefono, note, righe,
              pagato_il, ritirato_il, archiviato_il, note_interne,
              conferma_stato, email_tentativi, email_prossimo, email_errore)
  on table public.preordini to authenticated;
grant delete on table public.preordini to authenticated;

drop policy if exists "amministratori leggono i preordini" on public.preordini;
create policy "amministratori leggono i preordini"
  on public.preordini for select to authenticated
  using ((select public.is_admin()));

drop policy if exists "amministratori modificano i preordini" on public.preordini;
create policy "amministratori modificano i preordini"
  on public.preordini for update to authenticated
  using ((select public.is_admin()))
  with check (
        (select public.is_admin())
    and char_length(nome)                  between 1 and 80
    and char_length(cognome)               between 1 and 80
    and char_length(email)                 between 5 and 120
    and email like '%@%.%'
    and char_length(coalesce(telefono,'')) <= 40
    and char_length(coalesce(note,''))     <= 1000
  );

-- Si cancella definitivamente solo un pre-ordine gia archiviato.
drop policy if exists "amministratori cancellano i preordini archiviati" on public.preordini;
create policy "amministratori cancellano i preordini archiviati"
  on public.preordini for delete to authenticated
  using ((select public.is_admin()) and archiviato_il is not null);

-- --------------------------------------------------------------------------
-- 4. Storico delle modifiche fatte dalla pagina di gestione (non quelle della
--    coda delle email). Per ogni modifica tiene solo i campi cambiati, prima e
--    dopo. Quando un pre-ordine viene cancellato, il suo storico sparisce con
--    lui e resta solo una riga senza dati personali: chi, quando, quanto.
-- --------------------------------------------------------------------------
create table if not exists public.preordini_storico (
  id            bigint generated always as identity primary key,
  preordine_id  uuid        not null,
  il            timestamptz not null default now(),
  chi           text,
  azione        text        not null,
  prima         jsonb,
  dopo          jsonb
);
create index if not exists preordini_storico_preordine_idx
  on public.preordini_storico (preordine_id, il desc);

alter table public.preordini_storico enable row level security;
revoke all on table public.preordini_storico from anon, authenticated;
grant select on table public.preordini_storico to authenticated;
drop policy if exists "amministratori leggono lo storico" on public.preordini_storico;
create policy "amministratori leggono lo storico"
  on public.preordini_storico for select to authenticated
  using ((select public.is_admin()));

create or replace function public.preordini_modificato()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is not null then
    new.modificato_il := now();
  end if;
  return new;
end;
$$;

drop trigger if exists preordini_modificato on public.preordini;
create trigger preordini_modificato
  before update on public.preordini
  for each row execute function public.preordini_modificato();

create or replace function public.preordini_traccia()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  utente text;
  vecchio jsonb;
  nuovo   jsonb;
  v_prima jsonb := '{}'::jsonb;
  v_dopo  jsonb := '{}'::jsonb;
  k       text;
  -- campi che cambiano da soli o che non interessano allo storico
  esclusi text[] := array['modificato_il','email_prossimo','email_tentativi',
                          'email_errore','conferma_il','avviso_il','pezzi','totale'];
begin
  -- Solo le azioni fatte da un utente collegato: la coda delle email no.
  if (select auth.uid()) is null then
    return null;
  end if;
  select email into utente from auth.users where id = (select auth.uid());

  if tg_op = 'DELETE' then
    delete from public.preordini_storico where preordine_id = old.id;
    insert into public.preordini_storico (preordine_id, chi, azione, prima)
    values (old.id, utente, 'cancellato',
            jsonb_build_object('creato_il', old.creato_il, 'pezzi', old.pezzi, 'totale', old.totale));
    return old;
  end if;

  vecchio := to_jsonb(old);
  nuovo   := to_jsonb(new);
  for k in select jsonb_object_keys(nuovo) loop
    if k <> all(esclusi) and vecchio->k is distinct from nuovo->k then
      v_prima := v_prima || jsonb_build_object(k, vecchio->k);
      v_dopo  := v_dopo  || jsonb_build_object(k, nuovo->k);
    end if;
  end loop;
  if v_dopo <> '{}'::jsonb then
    insert into public.preordini_storico (preordine_id, chi, azione, prima, dopo)
    values (new.id, utente, 'modificato', v_prima, v_dopo);
  end if;
  return new;
end;
$$;

drop trigger if exists preordini_traccia on public.preordini;
create trigger preordini_traccia
  after update or delete on public.preordini
  for each row execute function public.preordini_traccia();

revoke all on function public.preordini_prezzi()     from public, anon, authenticated;
revoke all on function public.preordini_modificato() from public, anon, authenticated;
revoke all on function public.preordini_traccia()    from public, anon, authenticated;

-- --------------------------------------------------------------------------
-- Interrogazioni comode
-- --------------------------------------------------------------------------
-- Chi e amministratore:
--   select u.email, a.creato_il from public.amministratori a
--   join auth.users u on u.id = a.user_id;
--
-- Ultime modifiche fatte dalla pagina di gestione:
--   select il, chi, azione, preordine_id, prima, dopo
--   from public.preordini_storico order by il desc limit 50;
