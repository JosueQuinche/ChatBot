-- =====================================================================
--  ARIA · Esquema de base de datos (Supabase / PostgreSQL + pgvector)
--  Ejecutar completo en: Supabase → SQL Editor → New query → Run
--  Es idempotente: se puede volver a ejecutar sin romper nada.
-- =====================================================================

create extension if not exists vector;
create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------
-- 1. Documentos del corpus (un registro por PDF)
-- ---------------------------------------------------------------------
create table if not exists documents (
  id            uuid primary key default gen_random_uuid(),
  title         text not null,
  organization  text,
  country       text,
  year          int,
  doc_type      text default 'codigo',        -- codigo | guia | ley | manual | caso
  layer         text default 'normativo',     -- normativo | guia | caso
  language      text default 'es',            -- es | pt | en
  source_url    text,
  storage_path  text,                         -- ruta del PDF en Storage (bucket "corpus")
  pages         int,
  chunk_count   int default 0,
  status        text default 'processing',    -- processing | ready | error | pausado (cuota diaria agotada a medias) | archivado
  created_at    timestamptz default now()
);

-- ---------------------------------------------------------------------
-- 2. Fragmentos con su vector (768 dimensiones, normalizado)
-- ---------------------------------------------------------------------
create table if not exists chunks (
  id           bigint generated always as identity primary key,
  document_id  uuid not null references documents(id) on delete cascade,
  chunk_index  int not null,
  content      text not null,
  page         int,
  section      text,                          -- p. ej. "Art. 4" detectado al segmentar
  embedding    vector(768),
  fts          tsvector generated always as (to_tsvector('simple', content)) stored
);

-- Índice HNSW con producto interno (vectores normalizados ⇒ equivale al coseno)
create index if not exists chunks_embedding_hnsw on chunks using hnsw (embedding vector_ip_ops);
create index if not exists chunks_fts_gin       on chunks using gin (fts);
create index if not exists chunks_document_idx  on chunks (document_id);

-- ---------------------------------------------------------------------
-- 3. Conversaciones, mensajes y valoraciones (trazabilidad y mejora)
-- ---------------------------------------------------------------------
create table if not exists conversations (
  id          uuid primary key,
  client_id   text,
  title       text,
  engine      text,
  lang        text,
  created_at  timestamptz default now()
);

create table if not exists messages (
  id               uuid primary key default gen_random_uuid(),
  conversation_id  uuid references conversations(id) on delete cascade,
  role             text not null,              -- user | assistant
  content          text not null,
  sources          jsonb,
  evidence         text,                       -- alto | parcial | sin_respaldo
  detected_lang    text,
  engine           text,
  latency_ms       int,
  created_at       timestamptz default now()
);
create index if not exists messages_conversation_idx on messages (conversation_id);

create table if not exists feedback (
  id          bigint generated always as identity primary key,
  message_id  uuid references messages(id) on delete cascade,
  rating      smallint not null check (rating in (-1, 1)),
  reason      text,
  comment     text,
  created_at  timestamptz default now()
);

-- ---------------------------------------------------------------------
-- 4. Ejecuciones del banco de evaluación (resultados comparables)
-- ---------------------------------------------------------------------
create table if not exists eval_runs (
  id              bigint generated always as identity primary key,
  label           text,
  config          jsonb,
  n_questions     int,
  hit1            real,
  hitk            real,
  mrr             real,
  ndcg            real,
  avg_latency_ms  int,
  details         jsonb,
  created_at      timestamptz default now()
);

-- ---------------------------------------------------------------------
-- 4b. Usuarios (inicio de sesión con correo o con Google)
-- ---------------------------------------------------------------------
create table if not exists users (
  id             uuid primary key default gen_random_uuid(),
  email          text not null unique,
  name           text,
  password_hash  text,                        -- null si la cuenta es solo de Google
  role           text not null default 'user',
  provider       text not null default 'password',
  google_sub     text,
  avatar_url     text,
  created_at     timestamptz default now(),
  last_login     timestamptz
);

-- ---------------------------------------------------------------------
-- 5. Seguridad: solo el backend (clave secreta) accede a las tablas
-- ---------------------------------------------------------------------
-- Caché de respuestas para preguntas repetidas (pruebas, demostraciones). Opcional: sin esta
-- tabla la caché funciona solo en memoria. La clave incluye la versión de la Biblioteca.
create table if not exists answer_cache (
  key         text primary key,
  value       jsonb not null,
  created_at  timestamptz not null default now()
);
alter table answer_cache  enable row level security;

alter table documents     enable row level security;
alter table chunks        enable row level security;
alter table conversations enable row level security;
alter table messages      enable row level security;
alter table feedback      enable row level security;
alter table eval_runs     enable row level security;
alter table users         enable row level security;
-- Sin políticas para "anon": el navegador nunca habla directo con la base.

-- ---------------------------------------------------------------------
-- 6. Búsqueda híbrida: semántica (pgvector) + léxica (texto completo)
--    fusionadas con Reciprocal Rank Fusion (RRF).
--    · query_embedding NULL  ⇒ solo léxica
--    · lexical_query  NULL  ⇒ solo semántica
-- ---------------------------------------------------------------------
create or replace function hybrid_search(
  lexical_query    text,
  query_embedding  vector(768),
  match_count      int   default 24,
  full_text_weight float default 1.0,
  semantic_weight  float default 1.0,
  rrf_k            int   default 50,
  filter_layer     text  default null
)
returns table (
  id            bigint,
  document_id   uuid,
  chunk_index   int,
  content       text,
  page          int,
  section       text,
  title         text,
  organization  text,
  country       text,
  year          int,
  language      text,
  layer         text,
  storage_path  text,
  source_url    text,
  similarity    float,
  semantic_rank bigint,
  lexical_rank  bigint,
  rrf_score     float
)
language sql stable
as $$
  with lexical as (
    select c.id,
           row_number() over (order by ts_rank_cd(c.fts, to_tsquery('simple', lexical_query)) desc) as rank_ix
    from chunks c
    join documents d on d.id = c.document_id
    where lexical_query is not null and lexical_query <> ''
      and d.status = 'ready'
      and (filter_layer is null or d.layer = filter_layer)
      and c.fts @@ to_tsquery('simple', lexical_query)
    order by rank_ix
    limit match_count * 2
  ),
  semantic as (
    select c.id,
           row_number() over (order by c.embedding <#> query_embedding) as rank_ix,
           -(c.embedding <#> query_embedding) as sim
    from chunks c
    join documents d on d.id = c.document_id
    where query_embedding is not null
      and c.embedding is not null
      and d.status = 'ready'
      and (filter_layer is null or d.layer = filter_layer)
    order by c.embedding <#> query_embedding
    limit match_count * 2
  )
  select c.id, c.document_id, c.chunk_index, c.content, c.page, c.section,
         d.title, d.organization, d.country, d.year, d.language, d.layer,
         d.storage_path, d.source_url,
         s.sim::float                         as similarity,
         s.rank_ix                            as semantic_rank,
         l.rank_ix                            as lexical_rank,
         ( coalesce(1.0 / (rrf_k + l.rank_ix), 0.0) * full_text_weight
         + coalesce(1.0 / (rrf_k + s.rank_ix), 0.0) * semantic_weight )::float as rrf_score
  from lexical l
  full outer join semantic s on s.id = l.id
  join chunks c    on c.id = coalesce(l.id, s.id)
  join documents d on d.id = c.document_id
  order by rrf_score desc
  limit match_count;
$$;

-- ---------------------------------------------------------------------
-- 7. Estadísticas para el panel
-- ---------------------------------------------------------------------
create or replace function aria_stats()
returns json
language sql stable
as $$
  select json_build_object(
    'documents',      (select count(*) from documents where status = 'ready'),
    'chunks',         (select count(*) from chunks),
    'conversations',  (select count(*) from conversations),
    'questions',      (select count(*) from messages where role = 'user'),
    'avg_latency_ms', (select coalesce(round(avg(latency_ms)), 0) from messages where role = 'assistant' and latency_ms is not null),
    'feedback_up',    (select count(*) from feedback where rating = 1),
    'feedback_down',  (select count(*) from feedback where rating = -1),
    'by_evidence',    (select coalesce(json_object_agg(evidence, n), '{}'::json)
                         from (select evidence, count(*) n from messages
                               where role = 'assistant' and evidence is not null group by evidence) e),
    'by_lang',        (select coalesce(json_object_agg(detected_lang, n), '{}'::json)
                         from (select detected_lang, count(*) n from messages
                               where role = 'assistant' and detected_lang is not null group by detected_lang) x),
    'by_country',     (select coalesce(json_object_agg(coalesce(country, '—'), n), '{}'::json)
                         from (select country, count(*) n from documents where status = 'ready' group by country) y)
  );
$$;

-- ---------------------------------------------------------------------
-- 7b. ARIA Plus: biblioteca que crece, sala de redacción, decisiones y seguridad
-- ---------------------------------------------------------------------
alter table documents add column if not exists origin   text default 'corpus';   -- corpus | consulta
alter table documents add column if not exists authors  text;
alter table documents add column if not exists abstract text;
create index if not exists documents_source_url_idx on documents (source_url);

-- Registro de accesos y acciones (auditoría y límite de uso)
create table if not exists access_log (
  id          bigint generated always as identity primary key,
  user_id     text,
  email       text,
  action      text not null,          -- login | login_fail | register | chat | tool | share | decision | blocked | quota_out
  detail      text,
  ip          text,
  user_agent  text,
  created_at  timestamptz default now()
);
create index if not exists access_log_user_time on access_log (user_id, action, created_at desc);
create index if not exists access_log_time on access_log (created_at desc);

-- Sala de redacción: análisis compartidos con el editor
create table if not exists shares (
  id          uuid primary key default gen_random_uuid(),
  token       text not null unique,
  owner_id    text not null,
  owner_name  text,
  title       text,
  payload     jsonb not null,
  status      text not null default 'pendiente',   -- pendiente | aprobado | cambios
  reviewer    text,
  created_at  timestamptz default now(),
  updated_at  timestamptz default now()
);
create table if not exists share_comments (
  id           bigint generated always as identity primary key,
  share_id     uuid not null references shares(id) on delete cascade,
  author_id    text,
  author_name  text,
  body         text not null,
  kind         text default 'comentario',          -- comentario | aprobado | cambios
  created_at   timestamptz default now()
);
create index if not exists share_comments_share on share_comments (share_id, created_at);

-- Registro de decisiones editoriales con cadena de integridad (hash encadenado)
create table if not exists decisions (
  id           bigint generated always as identity primary key,
  user_id      text not null,
  user_name    text,
  role         text,
  chat_id      text,
  title        text,
  question     text,
  decision     text not null,                      -- publicar | publicar_cambios | no_publicar | consultar_juridico
  rationale    text,
  measures     text,
  sources      jsonb,
  prev_hash    text,
  hash         text not null,
  created_at   timestamptz not null default now()
);

alter table access_log     enable row level security;
alter table shares         enable row level security;
alter table share_comments enable row level security;
alter table decisions      enable row level security;

-- ---------------------------------------------------------------------
-- 8. Bucket público para los PDF (son documentos de acceso abierto)
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public)
values ('corpus', 'corpus', true)
on conflict (id) do nothing;

-- ---------------------------------------------------------------------
-- 9. Permisos para el backend. Los proyectos nuevos de Supabase no
--    conceden acceso automático a las tablas creadas por SQL; sin esto
--    aparece "permission denied for table ...". Solo afecta a service_role.
-- ---------------------------------------------------------------------
grant usage on schema public to service_role;
grant all privileges on all tables    in schema public to service_role;
grant all privileges on all sequences in schema public to service_role;
grant execute on all functions        in schema public to service_role;
alter default privileges in schema public grant all on tables    to service_role;
alter default privileges in schema public grant all on sequences to service_role;
alter default privileges in schema public grant execute on functions to service_role;

-- =====================================================================
--  ARIA · Salas de redacción en línea y caché de traducciones
--  Pégalo en Supabase → SQL Editor → Run (se puede ejecutar varias veces).
--  También va incluido al final de schema.sql.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Caché compartida de traducciones (cambio de idioma instantáneo).
-- La clave es un hash del texto original; el original no se guarda.
-- ---------------------------------------------------------------------
create table if not exists translations (
  key        text primary key,
  lang       text not null,
  text       text not null,
  created_at timestamptz default now()
);
alter table translations enable row level security;

create or replace function tr_get(p_keys text[])
returns table (key text, text text)
language sql stable as $$
  select t.key, t.text from translations t where t.key = any(p_keys);
$$;

-- ---------------------------------------------------------------------
-- Salas: un equipo trabaja en línea sobre un caso (chat con ARIA,
-- borrador compartido, comentarios y tareas). Roles:
--   propietario · editor · redactor · lector (solo lee, comenta y chatea)
-- ---------------------------------------------------------------------
create table if not exists rooms (
  id           uuid primary key default gen_random_uuid(),
  name         text not null,
  description  text default '',
  owner_id     text not null,
  invite_code  text not null unique,
  created_at   timestamptz default now(),
  updated_at   timestamptz default clock_timestamp()
);

create table if not exists room_members (
  room_id      uuid not null references rooms(id) on delete cascade,
  user_id      text not null,
  name         text,
  email        text,
  avatar_url   text,
  role         text not null default 'redactor',
  color        text,
  joined_at    timestamptz default now(),
  last_seen    timestamptz,
  typing_until timestamptz,
  focus        text,                 -- qué está mirando o editando (p. ej. «block:<id>»)
  last_read    bigint default 0,     -- último mensaje leído
  primary key (room_id, user_id)
);
create index if not exists room_members_user on room_members (user_id);

-- Mensajes del equipo, respuestas de ARIA y avisos («Ana se unió»)
create table if not exists room_events (
  id           bigint generated always as identity primary key,
  room_id      uuid not null references rooms(id) on delete cascade,
  kind         text not null,                     -- mensaje | aria | sistema
  author_id    text,
  author_name  text,
  body         text default '',
  data         jsonb default '{}'::jsonb,         -- fuentes, respaldo, idioma, pregunta…
  status       text default 'ok',                 -- ok | pendiente | error
  created_at   timestamptz default now(),
  updated_at   timestamptz default clock_timestamp()
);
create index if not exists room_events_sync on room_events (room_id, updated_at);

-- Borrador compartido por párrafos: cada párrafo se bloquea mientras alguien lo edita
create table if not exists room_blocks (
  id           uuid primary key default gen_random_uuid(),
  room_id      uuid not null references rooms(id) on delete cascade,
  position     double precision not null,
  kind         text default 'p',                  -- h (título) | p (párrafo) | cita | lista
  body         text default '',
  version      int default 1,
  updated_by   text,
  lock_by      text,
  lock_name    text,
  lock_until   timestamptz,
  deleted      boolean default false,
  created_at   timestamptz default now(),
  updated_at   timestamptz default clock_timestamp()
);
create index if not exists room_blocks_sync on room_blocks (room_id, updated_at);

create table if not exists room_comments (
  id           bigint generated always as identity primary key,
  room_id      uuid not null references rooms(id) on delete cascade,
  block_id     uuid,
  author_id    text,
  author_name  text,
  body         text not null,
  resolved     boolean default false,
  deleted      boolean default false,
  created_at   timestamptz default now(),
  updated_at   timestamptz default clock_timestamp()
);
create index if not exists room_comments_sync on room_comments (room_id, updated_at);

create table if not exists room_tasks (
  id            uuid primary key default gen_random_uuid(),
  room_id       uuid not null references rooms(id) on delete cascade,
  title         text not null,
  assignee_id   text,
  assignee_name text,
  status        text default 'pendiente',         -- pendiente | en_curso | hecho
  due           date,
  position      double precision default 0,
  created_by    text,
  deleted       boolean default false,
  created_at    timestamptz default now(),
  updated_at    timestamptz default clock_timestamp()
);
create index if not exists room_tasks_sync on room_tasks (room_id, updated_at);

alter table rooms         enable row level security;
alter table room_members  enable row level security;
alter table room_events   enable row level security;
alter table room_blocks   enable row level security;
alter table room_comments enable row level security;
alter table room_tasks    enable row level security;

-- Cada cambio marca su hora real: así cada persona recibe solo lo que cambió desde su última vista
create or replace function room_touch() returns trigger language plpgsql as $$
begin
  new.updated_at := clock_timestamp();
  return new;
end $$;

drop trigger if exists rooms_touch on rooms;
create trigger rooms_touch before update on rooms for each row execute function room_touch();
drop trigger if exists room_events_touch on room_events;
create trigger room_events_touch before update on room_events for each row execute function room_touch();
drop trigger if exists room_blocks_touch on room_blocks;
create trigger room_blocks_touch before update on room_blocks for each row execute function room_touch();
drop trigger if exists room_comments_touch on room_comments;
create trigger room_comments_touch before update on room_comments for each row execute function room_touch();
drop trigger if exists room_tasks_touch on room_tasks;
create trigger room_tasks_touch before update on room_tasks for each row execute function room_touch();

-- Sincronización en una sola llamada: marca a la persona como conectada, renueva el bloqueo del
-- párrafo que edita y devuelve todo lo que cambió desde p_since.
create or replace function room_sync(p_room uuid, p_user text, p_since timestamptz default null, p_focus text default null, p_typing boolean default false)
returns json language plpgsql as $$
declare
  t      timestamptz := clock_timestamp();
  since  timestamptz := coalesce(p_since, '-infinity'::timestamptz);
  me     room_members%rowtype;
  blk    text := case when p_focus like 'block:%' then substr(p_focus, 7) else null end;
begin
  update room_members
     set last_seen = t,
         focus = p_focus,
         typing_until = case when p_typing then t + interval '5 seconds' else null end,
         last_read = greatest(last_read, (select coalesce(max(id), 0) from room_events where room_id = p_room))
   where room_id = p_room and user_id = p_user
  returning * into me;
  if not found then
    return json_build_object('error', 'not_member');
  end if;

  if blk is not null and me.role <> 'lector' then
    update room_blocks set lock_by = p_user, lock_name = me.name, lock_until = t + interval '12 seconds'
     where room_id = p_room and id::text = blk and not deleted
       and (lock_by is null or lock_by = p_user or lock_until is null or lock_until < t);
  end if;
  -- se suelta el párrafo que ya no se está editando
  update room_blocks set lock_until = t
   where room_id = p_room and lock_by = p_user and lock_until > t and (blk is null or id::text <> blk);

  return json_build_object(
    'now', t,
    'me', json_build_object('user_id', me.user_id, 'role', me.role, 'color', me.color),
    'room', (select row_to_json(r) from (select id, name, description, owner_id, invite_code, created_at, updated_at from rooms where id = p_room) r),
    'members', (select coalesce(json_agg(m order by m.joined_at), '[]'::json) from (
        select user_id, name, email, avatar_url, role, color, joined_at, last_seen, typing_until, focus,
               (last_seen > t - interval '25 seconds') as online
          from room_members where room_id = p_room) m),
    'events', (select coalesce(json_agg(e order by e.id), '[]'::json) from (
        select id, kind, author_id, author_name, body, data, status, created_at, updated_at
          from room_events where room_id = p_room and updated_at > since order by id desc limit 150) e),
    'blocks', (select coalesce(json_agg(b order by b.position), '[]'::json) from (
        select id, position, kind, body, version, updated_by, lock_by, lock_name, lock_until, deleted, updated_at
          from room_blocks where room_id = p_room and updated_at > since) b),
    'comments', (select coalesce(json_agg(c order by c.id), '[]'::json) from (
        select id, block_id, author_id, author_name, body, resolved, deleted, created_at, updated_at
          from room_comments where room_id = p_room and updated_at > since) c),
    'tasks', (select coalesce(json_agg(k order by k.position, k.created_at), '[]'::json) from (
        select id, title, assignee_id, assignee_name, status, due, position, created_by, deleted, created_at, updated_at
          from room_tasks where room_id = p_room and updated_at > since) k)
  );
end $$;

-- Mis salas, con quién está conectado y cuántos mensajes no he leído
create or replace function my_rooms(p_user text)
returns json language sql stable as $$
  select coalesce(json_agg(x order by x.last_activity desc), '[]'::json) from (
    select r.id, r.name, r.description, r.owner_id, m.role, r.created_at,
      greatest(r.updated_at, coalesce((select max(e.created_at) from room_events e where e.room_id = r.id), r.created_at)) as last_activity,
      (select count(*) from room_members mm where mm.room_id = r.id) as members,
      (select count(*) from room_members mm where mm.room_id = r.id and mm.last_seen > now() - interval '25 seconds') as online,
      (select coalesce(json_agg(json_build_object('name', f.name, 'avatar_url', f.avatar_url, 'color', f.color,
                                                  'online', f.last_seen > now() - interval '25 seconds')), '[]'::json)
         from (select * from room_members mm where mm.room_id = r.id order by mm.last_seen desc nulls last limit 5) f) as faces,
      (select count(*) from room_events e where e.room_id = r.id and e.id > m.last_read
          and coalesce(e.author_id, '') <> p_user and e.kind <> 'sistema') as unread,
      (select json_build_object('kind', e.kind, 'author', e.author_name, 'body', left(e.body, 140), 'at', e.created_at)
         from room_events e where e.room_id = r.id and e.kind <> 'sistema' order by e.id desc limit 1) as last
    from room_members m join rooms r on r.id = m.room_id
    where m.user_id = p_user
  ) x;
$$;

-- Permisos para el backend (tablas y funciones nuevas)
grant all privileges on all tables    in schema public to service_role;
grant all privileges on all sequences in schema public to service_role;
grant execute on all functions        in schema public to service_role;
notify pgrst, 'reload schema';
