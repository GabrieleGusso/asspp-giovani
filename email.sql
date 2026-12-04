-- Email automatiche e limite di invii - Associazione Ss. Pietro e Paolo
-- Da eseguire una volta nel SQL Editor del progetto, DOPO schema.sql e DOPO aver
-- pubblicato la Edge Function "preordine-email". Si puo rieseguire senza danni.
--
-- Fa tre cose:
-- 1. rifiuta gli invii a raffica (stessa email, o troppi invii in pochi minuti);
-- 2. genera un segreto condiviso e lo custodisce nel Vault di Supabase;
-- 3. a ogni nuovo pre-ordine chiama la Edge Function, che manda le due email.

create extension if not exists pg_net;

-- --------------------------------------------------------------------------
-- 1. Limite di invii. Chi lo supera vede "invio non riuscito" e il riepilogo
--    da mandare a mano: nessun dato viene perso.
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
  return new;
end;
$$;

drop trigger if exists preordini_limite on public.preordini;
create trigger preordini_limite
  before insert on public.preordini
  for each row execute function public.preordini_limite();

-- --------------------------------------------------------------------------
-- 2. Segreto condiviso con la Edge Function. Viene creato una volta sola.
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
-- 3. A ogni nuovo pre-ordine, chiamata alla Edge Function.
--    La chiamata e asincrona: se la funzione o Gmail hanno un problema, il
--    pre-ordine resta salvato comunque.
-- --------------------------------------------------------------------------
create or replace function public.preordini_email()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  segreto text;
  recenti int;
begin
  select decrypted_secret into segreto
    from vault.decrypted_secrets where name = 'preordini_webhook_secret';
  select count(*) into recenti from public.preordini
   where lower(email) = lower(new.email) and creato_il > now() - interval '24 hours';

  perform net.http_post(
    url     := 'https://yjccxzgincnywepxspkh.supabase.co/functions/v1/preordine-email',
    body    := jsonb_build_object('preordine', to_jsonb(new), 'recenti', recenti),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-segreto', segreto),
    timeout_milliseconds := 15000
  );
  return new;
exception when others then
  raise warning 'email del pre-ordine % non partita: %', new.id, sqlerrm;
  return new;
end;
$$;

drop trigger if exists preordini_email on public.preordini;
create trigger preordini_email
  after insert on public.preordini
  for each row execute function public.preordini_email();

-- Le due funzioni girano solo come trigger: nessuno le puo chiamare da fuori.
revoke all on function public.preordini_limite() from public, anon, authenticated;
revoke all on function public.preordini_email()  from public, anon, authenticated;

-- --------------------------------------------------------------------------
-- Per controllare le ultime chiamate alla funzione (stato e risposta):
--   select id, status_code, content, created
--   from net._http_response order by created desc limit 10;
-- --------------------------------------------------------------------------
