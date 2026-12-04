-- Email automatiche, con nuovi tentativi - Associazione Ss. Pietro e Paolo
-- Da eseguire nel SQL Editor del progetto, DOPO schema.sql e DOPO aver pubblicato
-- la Edge Function "preordine-email". Si puo rieseguire senza danni.
--
-- Come funziona: chi ordina salva la riga e basta, senza aspettare nessuna email.
-- Una volta al minuto pg_cron prende i pre-ordini con email ancora da mandare,
-- chiama la Edge Function e scrive l'esito sulla riga. Se un invio fallisce,
-- riprova piu tardi, a intervalli crescenti, fino a quattro giorni circa.

create extension if not exists pg_cron;
create extension if not exists http with schema extensions;

-- --------------------------------------------------------------------------
-- 1. Stato delle email, sulla riga stessa del pre-ordine.
--    conferma_stato: null = da mandare, 'inviata', 'saltata' (troppi invii
--    dalla stessa email: non tempestiamo nessuno).
-- --------------------------------------------------------------------------
alter table public.preordini
  add column if not exists conferma_stato      text,
  add column if not exists conferma_il         timestamptz,
  add column if not exists avviso_il           timestamptz,
  add column if not exists email_tentativi     integer     not null default 0,
  add column if not exists email_prossimo      timestamptz not null default now(),
  add column if not exists email_errore        text;

-- Dall'esterno si possono scrivere solo i campi del modulo: lo stato delle
-- email, l'id e la data li decide il database.
revoke insert on table public.preordini from anon;
grant insert (nome, cognome, email, telefono, note, righe, pezzi, totale)
  on table public.preordini to anon;

-- --------------------------------------------------------------------------
-- 2. Limite di invii. Chi lo supera vede "invio non riuscito" e il riepilogo
--    da mandare a mano. Inoltre, oltre 3 pre-ordini in 24 ore dalla stessa
--    email, la conferma non parte (l'avviso all'Associazione si).
-- --------------------------------------------------------------------------
create or replace function public.preordini_limite()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select count(*) from public.preordini
       where lower(email) = lower(new.email)
         and creato_il > now() - interval '1 hour') >= 5 then
    raise exception 'troppi pre-ordini da questa email, riprova piu tardi';
  end if;
  if (select count(*) from public.preordini
       where creato_il > now() - interval '10 minutes') >= 60 then
    raise exception 'troppi pre-ordini in pochi minuti, riprova piu tardi';
  end if;
  if (select count(*) from public.preordini
       where lower(email) = lower(new.email)
         and creato_il > now() - interval '24 hours') >= 3 then
    new.conferma_stato := 'saltata';
  end if;
  return new;
end;
$$;

drop trigger if exists preordini_limite on public.preordini;
create trigger preordini_limite
  before insert on public.preordini
  for each row execute function public.preordini_limite();

-- La versione precedente chiamava la funzione al momento dell'inserimento:
-- ora lo fa la coda, quindi quel trigger va tolto.
drop trigger if exists preordini_email on public.preordini;
drop function if exists public.preordini_email();

-- --------------------------------------------------------------------------
-- 3. Segreto condiviso con la Edge Function. Viene creato una volta sola.
--    Per copiarlo nei secret della funzione (WEBHOOK_SECRET):
--      select decrypted_secret from vault.decrypted_secrets
--      where name = 'preordini_webhook_secret';
-- --------------------------------------------------------------------------
do $$
begin
  if not exists (select 1 from vault.secrets where name = 'preordini_webhook_secret') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'),
                                'preordini_webhook_secret',
                                'Segreto per la Edge Function preordine-email');
  end if;
end $$;

-- --------------------------------------------------------------------------
-- 4. La coda: manda le email in sospeso e registra l'esito.
-- --------------------------------------------------------------------------
create or replace function public.preordini_coda_email()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  segreto text;
  p       public.preordini;
  vuole_c boolean;
  vuole_a boolean;
  nota    text;
  r       extensions.http_response;
  esito   jsonb;
  errore  text;
begin
  -- Se un giro precedente e ancora in corso, questo si ferma: niente doppioni.
  if not pg_try_advisory_xact_lock(hashtext('preordini_coda_email')) then
    return;
  end if;

  select decrypted_secret into segreto
    from vault.decrypted_secrets where name = 'preordini_webhook_secret';
  perform extensions.http_set_curlopt('CURLOPT_TIMEOUT_MS', '30000');

  for p in
    select * from public.preordini
     where (conferma_stato is null or avviso_il is null)
       and email_prossimo <= now()
       and email_tentativi < 15
     order by creato_il
     limit 10
  loop
    vuole_c := p.conferma_stato is null;
    vuole_a := p.avviso_il is null;
    nota := case when p.conferma_stato = 'saltata'
                 then 'il pre-ordine è registrato, ma la conferma al cliente NON è partita: è almeno il quarto pre-ordine da questa email in 24 ore, forse un doppione. Se è valido, inviala dal gestionale con «Rinvia conferma»; se è un doppione, archivialo.'
                 else '' end;
    errore := null;
    esito  := '{}';

    begin
      r := extensions.http((
        'POST',
        'https://yjccxzgincnywepxspkh.supabase.co/functions/v1/preordine-email',
        array[extensions.http_header('x-segreto', segreto)],
        'application/json',
        jsonb_build_object('preordine', to_jsonb(p) - 'email_errore',
                           'conferma', vuole_c, 'avviso', vuole_a, 'nota', nota)::text
      )::extensions.http_request);
      if r.status = 200 then
        esito := r.content::jsonb;
      else
        errore := 'HTTP ' || r.status || ': ' || left(r.content, 300);
      end if;
    exception when others then
      errore := sqlerrm;
    end;

    if vuole_c and esito->>'conferma' is not null and esito->>'conferma' <> 'inviata' then
      errore := concat_ws('; ', errore, 'conferma: ' || (esito->>'conferma'));
    end if;
    if vuole_a and esito->>'avviso' is not null and esito->>'avviso' <> 'inviata' then
      errore := concat_ws('; ', errore, 'avviso: ' || (esito->>'avviso'));
    end if;

    update public.preordini set
      conferma_stato  = case when esito->>'conferma' = 'inviata' then 'inviata' else conferma_stato end,
      conferma_il     = case when esito->>'conferma' = 'inviata' then now() else conferma_il end,
      avviso_il       = case when esito->>'avviso' = 'inviata' then now() else avviso_il end,
      email_errore    = errore,
      email_tentativi = case when errore is null then email_tentativi else email_tentativi + 1 end,
      -- 5 min, 15 min, 45 min, 2 ore e 15, poi ogni 6 ore
      email_prossimo  = case when errore is null then email_prossimo
                             else now() + least(interval '5 minutes' * power(3, email_tentativi),
                                                interval '6 hours') end
    where id = p.id;
  end loop;
end;
$$;

revoke all on function public.preordini_limite()     from public, anon, authenticated;
revoke all on function public.preordini_coda_email() from public, anon, authenticated;

-- Una volta al minuto. Rieseguire il file aggiorna il job senza duplicarlo.
select cron.schedule('preordini-email', '* * * * *', 'select public.preordini_coda_email()');

-- --------------------------------------------------------------------------
-- Interrogazioni comode
-- --------------------------------------------------------------------------
-- Email non ancora partite, con l'ultimo errore:
--   select creato_il, nome, cognome, email, conferma_stato, avviso_il,
--          email_tentativi, email_prossimo, email_errore
--   from public.preordini
--   where conferma_stato is null or avviso_il is null
--   order by creato_il;
--
-- Far ripartire subito i tentativi (per esempio dopo aver corretto un secret):
--   update public.preordini set email_tentativi = 0, email_prossimo = now()
--   where conferma_stato is null or avviso_il is null;
--
-- Esecuzioni recenti della coda:
--   select start_time, status, return_message from cron.job_run_details
--   where jobid = (select jobid from cron.job where jobname = 'preordini-email')
--   order by start_time desc limit 10;
