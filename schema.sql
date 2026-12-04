-- Pre-ordini merchandising - Associazione Ss. Pietro e Paolo
-- Da eseguire una sola volta nel SQL Editor del progetto Supabase dell'Associazione.
-- Crea la tabella, la protegge con RLS e permette a chiunque (ruolo anon) solo di
-- inserire una riga. Nessuno puo leggere, modificare o cancellare dall'esterno:
-- i pre-ordini si leggono dalla pagina /gestione (vedi gestione.sql) o dalla dashboard.

create table if not exists public.preordini (
  id          uuid primary key default gen_random_uuid(),
  creato_il   timestamptz not null default now(),
  nome        text        not null,
  cognome     text        not null,
  email       text        not null,
  telefono    text,
  note        text,
  righe       jsonb       not null,
  pezzi       integer     not null,
  totale      numeric(10,2) not null
);

comment on table public.preordini is
  'Pre-ordini del merchandising raccolti dalla pagina pubblica. Una riga per invio.';

alter table public.preordini enable row level security;

-- Il ruolo anon e quello della chiave pubblicabile usata dalla pagina.
revoke all on table public.preordini from anon, authenticated;
grant insert on table public.preordini to anon;

drop policy if exists "inserimento pubblico dei preordini" on public.preordini;
create policy "inserimento pubblico dei preordini"
  on public.preordini
  for insert
  to anon
  with check (
        char_length(nome)                 between 1 and 80
    and char_length(cognome)              between 1 and 80
    and char_length(email)                between 5 and 120
    and email like '%@%.%'
    and char_length(coalesce(telefono,'')) <= 40
    and char_length(coalesce(note,''))     <= 1000
    and pezzi                             between 1 and 200
    and totale                            between 0 and 20000
    and jsonb_typeof(righe) = 'array'
    and jsonb_array_length(righe)         between 1 and 40
  );

create index if not exists preordini_creato_il_idx on public.preordini (creato_il desc);


-- --------------------------------------------------------------------------
-- Due interrogazioni comode, da usare quando vuoi guardare i risultati.
-- Non servono alla pagina: puoi eseguirle quando ti pare.
-- --------------------------------------------------------------------------

-- Tutti i pre-ordini, uno per riga, dal piu recente:
--   select creato_il, nome, cognome, email, telefono, pezzi, totale, note
--   from public.preordini order by creato_il desc;

-- Quanti pezzi per articolo e taglia, che e il numero che serve per ordinare:
--   select r->>'nome' as articolo,
--          nullif(r->>'taglia','') as taglia,
--          sum((r->>'qta')::int) as pezzi,
--          sum((r->>'qta')::int * (r->>'prezzo')::numeric) as valore
--   from public.preordini, jsonb_array_elements(righe) as r
--   group by 1, 2
--   order by 1, 2;
