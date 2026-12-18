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
