// Salas de trabajo en línea: lista de mis salas, crear una nueva y unirse con un enlace.
import { useEffect, useState } from "react";
import { useApp } from "../lib/app";
import type { Lang } from "../lib/types";
import { listRooms, previewInvite, roomAction, type RoomSummary } from "../lib/rooms";
import { ROOM_TXT, ago } from "../lib/roomText";
import { Spinner } from "../components/Controls";
import { IconPlus, IconTeam, IconChat, IconFile, IconCheck } from "../components/Icons";
import { useTranslatedList } from "../lib/translate";

/** Círculo con la inicial (o la foto) y un punto verde si está conectado. */
export function Avatar({ name, color, url, online, size = 30, title }: { name: string; color?: string; url?: string | null; online?: boolean; size?: number; title?: string }) {
  const initial = (name || "?").trim().charAt(0).toUpperCase();
  return (
    <span className={`rm-avatar ${online ? "on" : ""}`} style={{ width: size, height: size, background: url ? undefined : color || "var(--azul)", fontSize: size * 0.42 }} title={title || name}>
      {url ? <img src={url} alt="" referrerPolicy="no-referrer" /> : initial}
      {online !== undefined && <i className="rm-dot" aria-hidden="true" />}
    </span>
  );
}

export function RoomsList() {
  const { lang, navigate } = useApp();
  const T = ROOM_TXT[lang as Lang];
  const [rooms, setRooms] = useState<RoomSummary[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [desc, setDesc] = useState("");
  const [busy, setBusy] = useState(false);
  const names = useTranslatedList((rooms || []).map((r) => r.description || ""));

  useEffect(() => {
    let alive = true;
    const load = () =>
      listRooms()
        .then((r) => alive && (setRooms(r), setErr(null)))
        .catch((e) => alive && setErr(e.message));
    load();
    const id = window.setInterval(() => !document.hidden && load(), 15_000); // conectados y no leídos al día
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, []);

  const create = async () => {
    setBusy(true);
    try {
      const r = await roomAction<{ room: { id: string } }>("create", { name, description: desc });
      navigate(`redaccion/sala/${r.room.id}`);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="dissolve rooms">
      <div className="rooms-head">
        <div>
          <h2>{T.listTitle}</h2>
          <p className="muted small">{T.listHint}</p>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => setCreating(true)}>
          <IconPlus /> {T.newRoom}
        </button>
      </div>
      {err && <div className="banner warn">{err}</div>}

      {creating && (
        <form
          className="room-create"
          onSubmit={(e) => {
            e.preventDefault();
            void create();
          }}
        >
          <label>
            {T.name}
            <input autoFocus value={name} maxLength={80} placeholder={T.namePh} onChange={(e) => setName(e.target.value)} />
          </label>
          <label>
            {T.description}
            <input value={desc} maxLength={300} placeholder={T.descPh} onChange={(e) => setDesc(e.target.value)} />
          </label>
          <div className="row">
            <button type="submit" className="btn btn-primary" disabled={busy || name.trim().length < 3}>
              {busy ? <Spinner /> : <IconCheck />} {T.create}
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => setCreating(false)}>
              {T.cancel}
            </button>
          </div>
        </form>
      )}

      {!rooms && !err && <Spinner />}
      {rooms?.length === 0 && !creating && (
        <div className="rooms-empty">
          <p>{T.empty}</p>
          <ol>
            {T.steps.map((s, i) => (
              <li key={s}>
                <span className="tool-ico">{[<IconPlus key="a" />, <IconTeam key="b" />, <IconChat key="c" />][i]}</span> {s}
              </li>
            ))}
          </ol>
        </div>
      )}

      <div className="room-grid">
        {rooms?.map((r, i) => (
          <button type="button" key={r.id} className="room-card" onClick={() => navigate(`redaccion/sala/${r.id}`)}>
            <header>
              <h3>{r.name}</h3>
              {r.unread > 0 && (
                <span className="room-unread" title={`${r.unread} ${T.unread}`}>
                  {r.unread > 99 ? "99+" : r.unread}
                </span>
              )}
            </header>
            {r.description && <p className="small muted room-desc">{names[i]}</p>}
            {r.last && (
              <p className="small room-last">
                <IconChat /> <b>{r.last.author}:</b> {r.last.body}
              </p>
            )}
            <footer>
              <span className="rm-stack">
                {r.faces.map((f, k) => (
                  <Avatar key={k} name={f.name} color={f.color} url={f.avatar_url} online={f.online} size={26} />
                ))}
              </span>
              <span className="small muted">
                {r.members} {T.members}
                {r.online > 0 && (
                  <>
                    {" · "}
                    <span className="rm-online-txt">● {r.online} {T.online}</span>
                  </>
                )}
              </span>
              <span className="small muted room-when">{ago(r.last_activity, lang as Lang)}</span>
            </footer>
            <span className="room-role small">
              <IconFile /> {T.roles[r.role]}
            </span>
          </button>
        ))}
      </div>
    </section>
  );
}

/** Página de un enlace de invitación: muestra la sala y permite unirse. */
export function RoomJoin({ code }: { code: string }) {
  const { lang, navigate } = useApp();
  const T = ROOM_TXT[lang as Lang];
  const [room, setRoom] = useState<Awaited<ReturnType<typeof previewInvite>> | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    previewInvite(code).then(setRoom).catch((e) => setErr(e.message));
  }, [code]);
  const join = async () => {
    setBusy(true);
    try {
      const r = await roomAction<{ room: { id: string } }>("join", { code });
      navigate(`redaccion/sala/${r.room.id}`);
    } catch (e) {
      setErr((e as Error).message);
      setBusy(false);
    }
  };
  return (
    <section className="dissolve room-join">
      {err && <div className="banner warn">{err}</div>}
      {!room && !err && <Spinner />}
      {room && (
        <div className="room-join-card">
          <span className="tool-ico big">
            <IconTeam />
          </span>
          <p className="muted small">{T.joinTitle}</p>
          <h2>{room.name}</h2>
          {room.description && <p>{room.description}</p>}
          <p className="small muted">
            {room.owner ? `${T.roles.propietario}: ${room.owner} · ` : ""}
            {room.members} {T.members}
          </p>
          {room.joined ? (
            <button type="button" className="btn btn-primary" onClick={() => navigate(`redaccion/sala/${room.id}`)}>
              {T.goRoom} →
            </button>
          ) : (
            <button type="button" className="btn btn-primary" disabled={busy} onClick={join}>
              {busy ? <Spinner /> : <IconCheck />} {T.joinBtn}
            </button>
          )}
        </div>
      )}
    </section>
  );
}
