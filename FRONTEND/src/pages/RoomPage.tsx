// Sala de redacción en línea: borrador compartido por párrafos (con bloqueo mientras alguien
// edita), comentarios, tareas tipo hoja de cálculo y el chat del equipo con ARIA dentro.
// Arriba se ve quién está conectado, como en Word o Excel en línea.
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent as RKeyboardEvent } from "react";
import { useApp } from "../lib/app";
import { useAuth } from "../lib/auth";
import type { AcademicSource, Lang, Message, Source, WebSource } from "../lib/types";
import { inviteLink, RoomError, useRoom, type Block, type Member, type RoomComment, type RoomEvent, type Task } from "../lib/rooms";
import { ROOM_TXT, ago, type RoomText } from "../lib/roomText";
import { runTool, streamChat } from "../lib/api";
import { retryTranslation, useTranslated } from "../lib/translate";
import { Topbar } from "../components/Topbar";
import { Spinner } from "../components/Controls";
import { MessageView } from "../components/MessageView";
import { SourceDrawer } from "../components/SourceDrawer";
import { ScrollProgress } from "../components/ScrollProgress";
import { Avatar } from "./RoomsList";
import { IconChat, IconCheck, IconChevron, IconCopy, IconFile, IconGlobe, IconPlus, IconPrint, IconSend, IconShield, IconTeam, IconTrash, IconX } from "../components/Icons";

type View = "draft" | "tasks" | "chat";
const isOnline = (m: Member) => m.online;

export function RoomPage({ id }: { id: string }) {
  const { lang, navigate } = useApp();
  const T = ROOM_TXT[lang as Lang];
  const r = useRoom(id);
  const [view, setView] = useState<View>("draft");
  const [sharing, setSharing] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [drawer, setDrawer] = useState<{ s: Source | null; w: WebSource | null; a?: AcademicSource | null } | null>(null);
  const canEdit = r.me ? r.me.role !== "lector" : false;
  const say = useCallback((m: string) => {
    setToast(m);
    window.setTimeout(() => setToast((x) => (x === m ? null : x)), 3500);
  }, []);
  const colorOf = useMemo(() => new Map(r.members.map((m) => [m.user_id, m.color])), [r.members]);

  if (r.error)
    return (
      <>
        <Topbar>
          <h1 className="page-title">{T.tab}</h1>
        </Topbar>
        <div className="page">
          <div className="banner warn">{r.error}</div>
          <button type="button" className="btn btn-ghost" onClick={() => navigate("redaccion")}>
            ← {T.back}
          </button>
        </div>
      </>
    );

  const people = [...r.members].sort((a, b) => Number(b.online) - Number(a.online));
  return (
    <>
      <Topbar>
        <button type="button" className="icon-btn room-back" aria-label={T.back} title={T.back} onClick={() => navigate("redaccion")}>
          <IconChevron />
        </button>
        <div className="room-title">
          <h1 className="page-title">{r.room?.name || "…"}</h1>
          {!r.online && <span className="room-offline small">{T.offline}</span>}
        </div>
        <div className="rm-presence" aria-label={T.people}>
          {people.slice(0, 6).map((m) => (
            <Avatar
              key={m.user_id}
              name={m.name}
              color={m.color}
              url={m.avatar_url}
              online={m.online}
              size={30}
              title={`${m.name} · ${T.roles[m.role]} · ${m.online ? T.connected : `${T.lastSeen} ${ago(m.last_seen, lang as Lang)}`}`}
            />
          ))}
          {people.length > 6 && <span className="rm-more">+{people.length - 6}</span>}
        </div>
        <button type="button" className="btn btn-primary room-share" onClick={() => setSharing(true)}>
          <IconTeam /> {T.share}
        </button>
      </Topbar>

      <div className="room-body" data-view={view}>
        <div className="room-tabs" role="tablist">
          {(["draft", "tasks", "chat"] as View[]).map((v) => (
            <button key={v} type="button" role="tab" aria-selected={view === v} className={v === "chat" ? "only-mobile" : ""} onClick={() => setView(v)}>
              {v === "draft" ? <IconFile /> : v === "tasks" ? <IconCheck /> : <IconChat />} {v === "draft" ? T.draft : v === "tasks" ? T.tasks : T.chat}
              {v === "tasks" && r.tasks.length > 0 && (
                <span className="tab-count">
                  {r.tasks.filter((t) => t.status === "hecho").length}/{r.tasks.length}
                </span>
              )}
            </button>
          ))}
        </div>

        <main className="room-main">
          {!r.loaded ? (
            <Spinner />
          ) : view === "tasks" ? (
            <TaskTable T={T} tasks={r.tasks} members={r.members} canEdit={canEdit} act={r.act} say={say} putTask={r.putTask} />
          ) : (
            <Draft T={T} room={r} canEdit={canEdit} colorOf={colorOf} say={say} />
          )}
        </main>

        <aside className="room-chat">
          <TeamChat T={T} room={r} roomId={id} say={say} onCite={(s, w, a) => setDrawer({ s, w, a })} colorOf={colorOf} />
        </aside>
      </div>

      {toast && (
        <div className="room-toast" role="status">
          {toast}
        </div>
      )}
      {sharing && r.room && r.me && <ShareDialog T={T} room={r} onClose={() => setSharing(false)} say={say} />}
      {drawer && <SourceDrawer source={drawer.s} web={drawer.w} academic={drawer.a} onClose={() => setDrawer(null)} />}
    </>
  );
}

type RoomState = ReturnType<typeof useRoom>;

// =============================== Borrador ===============================
function Draft({ T, room, canEdit, colorOf, say }: { T: RoomText; room: RoomState; canEdit: boolean; colorOf: Map<string, string>; say: (m: string) => void }) {
  const { lang } = useApp();
  const [saving, setSaving] = useState(0);
  const [focusId, setFocusId] = useState<string | null>(null);
  const [openComments, setOpenComments] = useState<string | null>(null);
  const [review, setReview] = useState<any | null>(null);
  const [reviewing, setReviewing] = useState(false);
  const wantFocus = useRef<string | null>(null);
  const text = room.blocks.map((b) => b.body).join("\n\n");
  const words = (text.match(/\S+/g) || []).length;

  // tras crear un párrafo nuevo se pone el cursor en él
  useEffect(() => {
    if (!wantFocus.current) return;
    const el = document.querySelector<HTMLTextAreaElement>(`textarea[data-block="${wantFocus.current}"]`);
    if (el) {
      el.focus();
      wantFocus.current = null;
    }
  });

  const addAfter = async (after: string | null, kind = "p") => {
    try {
      const res = await room.act<{ blocks: Block[] }>("block_add", { after, kind, body: "" });
      res.blocks.forEach(room.putBlock);
      wantFocus.current = res.blocks[0]?.id || null;
    } catch (e) {
      say((e as Error).message);
    }
  };
  const del = async (b: Block, focusPrev = false) => {
    const i = room.blocks.findIndex((x) => x.id === b.id);
    try {
      await room.act("block_delete", { block: b.id });
      room.putBlock({ ...b, deleted: true });
      if (focusPrev && i > 0) wantFocus.current = room.blocks[i - 1].id;
    } catch (e) {
      say((e as Error).message);
    }
  };

  const exportDoc = () => {
    const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    const html = room.blocks
      .map((b) =>
        b.kind === "h"
          ? `<h1>${esc(b.body)}</h1>`
          : b.kind === "cita"
            ? `<blockquote><i>${esc(b.body).replace(/\n/g, "<br>")}</i></blockquote>`
            : b.kind === "lista"
              ? `<ul>${b.body.split("\n").filter(Boolean).map((l) => `<li>${esc(l.replace(/^[-•*]\s*/, ""))}</li>`).join("")}</ul>`
              : `<p>${esc(b.body).replace(/\n/g, "<br>")}</p>`,
      )
      .join("\n");
    const doc = `<html><head><meta charset="utf-8"><title>${esc(room.room?.name || "ARIA")}</title></head><body style="font-family:Georgia,serif;font-size:12pt">${html}</body></html>`;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(["\ufeff", doc], { type: "application/msword" }));
    a.download = `${(room.room?.name || "borrador").replace(/[^\p{L}\p{N} _-]+/gu, "").trim() || "borrador"}.doc`;
    a.click();
  };

  const runReview = async () => {
    setReviewing(true);
    setReview(null);
    try {
      setReview(await runTool({ tool: "checklist", draft: text, lang }));
    } catch (e) {
      say((e as Error).message);
    } finally {
      setReviewing(false);
    }
  };

  const commentsOf = (id: string) => room.comments.filter((c) => c.block_id === id);
  const editors = room.members.filter((m) => m.focus?.startsWith("block:") && m.user_id !== room.me?.user_id && m.online);

  return (
    <div className="draft">
      <div className="draft-bar">
        <span className={`draft-state ${!room.online ? "bad" : saving ? "busy" : "ok"}`}>
          {!room.online ? T.offline : saving ? T.saving : <><IconCheck /> {T.saved}</>}
        </span>
        <span className="small muted">
          {words} {T.words}
        </span>
        {editors.length > 0 && (
          <span className="draft-editors small">
            {editors.map((m) => (
              <span key={m.user_id} style={{ color: m.color }}>
                ✎ {m.name}
              </span>
            ))}
          </span>
        )}
        <span className="grow" />
        <button type="button" className="chip-btn" disabled={reviewing || words < 15} onClick={runReview}>
          <IconShield /> {T.review}
        </button>
        <button type="button" className="chip-btn" disabled={!words} onClick={exportDoc}>
          <IconFile /> {T.exportDoc}
        </button>
        <button type="button" className="chip-btn" disabled={!words} onClick={() => window.print()}>
          <IconPrint /> {T.print}
        </button>
      </div>
      {!canEdit && <div className="banner info small">{T.readOnly}</div>}

      {(reviewing || review) && (
        <div className="draft-review">
          {reviewing ? (
            <p>
              <Spinner /> {T.reviewing}
            </p>
          ) : (
            <>
              <header>
                <b className={`review-score s-${review.verdict}`}>{review.score}/100</b>
                <span>{review.summary}</span>
                <button type="button" className="icon-btn tiny" aria-label="x" onClick={() => setReview(null)}>
                  <IconX />
                </button>
              </header>
              {!review.headline_ok && review.headline_suggestion && (
                <p className="small">
                  <b>{T.kinds.h}:</b> {review.headline_issue} → <i>{review.headline_suggestion}</i>
                </p>
              )}
              <ul>
                {(review.items || []).map((it: any, i: number) => (
                  <li key={i} className={`sev-${it.severity}`}>
                    {it.excerpt && <q>{it.excerpt}</q>} {it.problem} <b>→ {it.fix}</b>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}

      <article className="paper">
        {room.blocks.map((b, i) => (
          <BlockView
            key={b.id}
            T={T}
            block={b}
            index={i}
            total={room.blocks.length}
            meId={room.me?.user_id || ""}
            canEdit={canEdit}
            lockColor={b.lock_by ? colorOf.get(b.lock_by) : undefined}
            lockedByOther={Boolean(b.lock_by && b.lock_by !== room.me?.user_id && b.lock_until && Date.parse(b.lock_until) > room.serverNow())}
            comments={commentsOf(b.id)}
            commentsOpen={openComments === b.id}
            focused={focusId === b.id}
            onToggleComments={() => setOpenComments((x) => (x === b.id ? null : b.id))}
            onFocus={() => {
              setFocusId(b.id);
              room.setFocus(`block:${b.id}`);
            }}
            onBlur={() => {
              setFocusId((x) => (x === b.id ? null : x));
              window.setTimeout(() => {
                if (!document.activeElement?.closest?.(".block")) room.setFocus(null);
              }, 50);
            }}
            setSaving={(d) => setSaving((n) => Math.max(0, n + d))}
            room={room}
            say={say}
            onEnter={() => addAfter(b.id)}
            onEmptyBackspace={() => room.blocks.length > 1 && del(b, true)}
            onDelete={() => del(b)}
            onMove={(dir) => room.act("block_move", { block: b.id, dir }).catch((e) => say(e.message))}
          />
        ))}
        {canEdit && (
          <button type="button" className="add-block" onClick={() => addAfter(room.blocks[room.blocks.length - 1]?.id || null)}>
            <IconPlus /> {T.addBlock}
          </button>
        )}
      </article>
    </div>
  );
}

function BlockView(p: {
  T: RoomText;
  block: Block;
  index: number;
  total: number;
  meId: string;
  canEdit: boolean;
  lockedByOther: boolean;
  lockColor?: string;
  comments: RoomComment[];
  commentsOpen: boolean;
  focused: boolean;
  onToggleComments: () => void;
  onFocus: () => void;
  onBlur: () => void;
  setSaving: (d: number) => void;
  room: RoomState;
  say: (m: string) => void;
  onEnter: () => void;
  onEmptyBackspace: () => void;
  onDelete: () => void;
  onMove: (dir: "up" | "down") => void;
}) {
  const { T, block: b, room } = p;
  const [text, setText] = useState(b.body);
  const dirty = useRef(false);
  const version = useRef(b.version);
  const saving = useRef(false);
  const timer = useRef<number | null>(null);
  const area = useRef<HTMLTextAreaElement>(null);

  // Lo que llega del servidor se muestra, salvo mientras esta persona escribe en este párrafo
  useEffect(() => {
    if (!dirty.current && !saving.current) {
      setText(b.body);
      version.current = b.version;
    }
  }, [b.body, b.version]);

  useEffect(() => {
    const el = area.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [text, b.kind]);

  const save = async () => {
    if (saving.current) return;
    saving.current = true;
    p.setSaving(1);
    const sent = area.current?.value ?? text;
    try {
      const r = await room.act<{ block: Block }>("block_save", { block: b.id, body: sent, version: version.current });
      version.current = r.block.version;
      room.putBlock(r.block);
      if ((area.current?.value ?? sent) === sent) dirty.current = false;
    } catch (e) {
      const err = e as RoomError;
      dirty.current = false;
      if (err.status === 409 && err.data?.block) {
        room.putBlock(err.data.block);
        version.current = err.data.block.version;
        setText(err.data.block.body);
        p.say(T.conflict);
      } else {
        setText(b.body);
        p.say(err.message);
      }
    } finally {
      saving.current = false;
      p.setSaving(-1);
      if (dirty.current) schedule(); // se siguió escribiendo mientras se guardaba
    }
  };
  const schedule = () => {
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(save, 600);
  };
  useEffect(() => () => {
    if (timer.current) window.clearTimeout(timer.current);
  }, []);

  const setKind = (kind: string) => {
    const body = kind === "lista" ? (text || "").split("\n").map((l) => (l.startsWith("• ") ? l : `• ${l}`)).join("\n") : text.replace(/^• /gm, "");
    setText(body);
    return room.act("block_save", { block: b.id, body, version: version.current, kind }).then((r: any) => {
    version.current = r.block.version;
      room.putBlock(r.block);
    }).catch((e) => p.say(e.message));
  };

  const change = (v: string) => {
    setText(v);
    dirty.current = true;
    schedule();
  };
  const onKey = (e: RKeyboardEvent<HTMLTextAreaElement>) => {
    // Listas como en Word: Enter añade una viñeta; Enter en una viñeta vacía sale de la lista
    if (e.key === "Enter" && !e.shiftKey && b.kind === "lista") {
      const el = e.currentTarget;
      const at = el.selectionStart;
      const lineStart = text.lastIndexOf("\n", at - 1) + 1;
      const line = text.slice(lineStart, at);
      if (line.trim() !== "•" && line.trim() !== "") {
        e.preventDefault();
        const v = `${text.slice(0, at)}\n• ${text.slice(at)}`;
        change(v);
        window.requestAnimationFrame(() => el.setSelectionRange(at + 3, at + 3));
        return;
      }
      e.preventDefault();
      change(text.slice(0, lineStart).replace(/\n$/, "") + text.slice(at));
      if (dirty.current) void save();
      p.onEnter();
      return;
    }
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      if (dirty.current) void save();
      p.onEnter();
    } else if (e.key === "Backspace" && !text && p.total > 1) {
      e.preventDefault();
      p.onEmptyBackspace();
    }
  };

  const open = p.comments.filter((c) => !c.resolved).length;
  const readOnly = !p.canEdit || p.lockedByOther;
  const ph = b.kind === "h" ? T.titlePh : b.kind === "cita" ? T.citaPh : b.kind === "lista" ? T.listaPh : T.paraPh;
  return (
    <div className={`block k-${b.kind} ${p.lockedByOther ? "locked" : ""} ${p.focused ? "focused" : ""}`} style={p.lockedByOther ? { ["--lock" as string]: p.lockColor || "var(--azul)" } : undefined}>
      {p.lockedByOther && (
        <span className="lock-tag" style={{ background: p.lockColor }}>
          ✎ {b.lock_name} {T.editing}
        </span>
      )}
      {p.canEdit && (
        <div className="block-tools" aria-label={T.kinds[b.kind]}>
          <select value={b.kind} disabled={readOnly} onChange={(e) => setKind(e.target.value)} aria-label={T.kinds[b.kind]}>
            {Object.entries(T.kinds).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
          <button type="button" className="icon-btn tiny" title={T.up} aria-label={T.up} disabled={p.index === 0} onClick={() => p.onMove("up")}>
            ↑
          </button>
          <button type="button" className="icon-btn tiny" title={T.down} aria-label={T.down} disabled={p.index === p.total - 1} onClick={() => p.onMove("down")}>
            ↓
          </button>
          <button type="button" className="icon-btn tiny" title={T.delete} aria-label={T.delete} disabled={readOnly || p.total <= 1} onClick={p.onDelete}>
            <IconTrash />
          </button>
        </div>
      )}
      <textarea
        ref={area}
        data-block={b.id}
        rows={1}
        value={text}
        readOnly={readOnly}
        placeholder={readOnly ? "" : ph}
        onFocus={p.onFocus}
        onBlur={() => {
          if (dirty.current) void save();
          p.onBlur();
        }}
        onKeyDown={onKey}
        onChange={(e) => change(e.target.value)}
      />
      <button type="button" className={`block-comments ${open ? "has" : ""}`} title={T.comments} aria-label={T.comments} onClick={p.onToggleComments}>
        <IconChat />
        {open > 0 && <span>{open}</span>}
      </button>
      {p.commentsOpen && <CommentThread T={T} blockId={b.id} comments={p.comments} room={room} say={p.say} />}
    </div>
  );
}

function CommentThread({ T, blockId, comments, room, say }: { T: RoomText; blockId: string; comments: RoomComment[]; room: RoomState; say: (m: string) => void }) {
  const { lang } = useApp();
  const [body, setBody] = useState("");
  const send = async () => {
    if (!body.trim()) return;
    try {
      await room.act("comment_add", { block: blockId, body });
      setBody("");
    } catch (e) {
      say((e as Error).message);
    }
  };
  return (
    <div className="comment-thread">
      {comments.map((c) => (
        <div key={c.id} className={`comment ${c.resolved ? "resolved" : ""}`}>
          <b>{c.author_name}</b> <small className="muted">{ago(c.created_at, lang as Lang, room.serverNow())}</small>
          <CommentBody text={c.body} />
          <div className="row">
            <button type="button" className="linklike small" onClick={() => room.act("comment_resolve", { comment: c.id, resolved: !c.resolved }).catch((e) => say(e.message))}>
              {c.resolved ? T.reopen : T.resolve}
            </button>
            {c.author_id === room.me?.user_id && (
              <button type="button" className="linklike small" onClick={() => room.act("comment_delete", { comment: c.id }).catch((e) => say(e.message))}>
                {T.delete}
              </button>
            )}
          </div>
        </div>
      ))}
      <form
        className="comment-new"
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
      >
        <input value={body} maxLength={2000} placeholder={T.commentPh} onChange={(e) => setBody(e.target.value)} autoFocus />
        <button type="submit" className="icon-btn" aria-label={T.comment} disabled={!body.trim()}>
          <IconSend />
        </button>
      </form>
    </div>
  );
}

/** Texto de otra persona en el idioma elegido (con «Ver original»). */
function CommentBody({ text }: { text: string }) {
  const tr = useTranslated(text, null, text.length > 380 ? "md" : "plain");
  return <p className={tr.loading ? "translating" : ""}>{tr.text}</p>;
}

// =============================== Tareas ===============================
function TaskTable({ T, tasks, members, canEdit, act, say, putTask }: { T: RoomText; tasks: Task[]; members: Member[]; canEdit: boolean; act: RoomState["act"]; say: (m: string) => void; putTask: (t: Task) => void }) {
  const [title, setTitle] = useState("");
  const done = tasks.filter((t) => t.status === "hecho").length;
  // El cambio se ve al instante (como en una hoja de cálculo) y luego se confirma con el servidor
  const upd = async (task: string, values: Record<string, unknown>) => {
    const cur = tasks.find((t) => t.id === task);
    if (cur) {
      const assignee = values.assignee_id !== undefined ? members.find((m) => m.user_id === values.assignee_id) : undefined;
      putTask({ ...cur, ...values, ...(values.assignee_id !== undefined ? { assignee_name: assignee?.name || null } : {}) } as Task);
    }
    try {
      const r = await act<{ task: Task }>("task_update", { task, ...values });
      putTask(r.task);
    } catch (e) {
      if (cur) putTask(cur);
      say((e as Error).message);
    }
  };
  const add = async () => {
    if (!title.trim()) return;
    try {
      setTitle("");
      const r = await act<{ task: Task }>("task_add", { title });
      putTask(r.task);
    } catch (e) {
      say((e as Error).message);
    }
  };
  return (
    <div className="tasks">
      <div className="tasks-progress">
        <span>
          {done}/{tasks.length} {T.done}
        </span>
        <span className="bar">
          <i style={{ width: `${tasks.length ? (done / tasks.length) * 100 : 0}%` }} />
        </span>
      </div>
      <div className="sheet-wrap">
        <table className="sheet">
          <thead>
            <tr>
              <th aria-label="✓" />
              <th>{T.task}</th>
              <th>{T.assignee}</th>
              <th>{T.status}</th>
              <th>{T.due}</th>
              <th aria-label={T.delete} />
            </tr>
          </thead>
          <tbody>
            {tasks.map((t) => (
              <tr key={t.id} className={`st-${t.status}`}>
                <td>
                  <input
                    type="checkbox"
                    aria-label={T.taskStatus.hecho}
                    checked={t.status === "hecho"}
                    disabled={!canEdit}
                    onChange={(e) => upd(t.id, { status: e.target.checked ? "hecho" : "pendiente" })}
                  />
                </td>
                <td>
                  <CellInput value={t.title} disabled={!canEdit} onCommit={(v) => v !== t.title && upd(t.id, { title: v })} />
                </td>
                <td>
                  <select value={t.assignee_id || ""} disabled={!canEdit} onChange={(e) => upd(t.id, { assignee_id: e.target.value || null })}>
                    <option value="">{T.nobody}</option>
                    {members.map((m) => (
                      <option key={m.user_id} value={m.user_id}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                </td>
                <td>
                  <select className={`status-sel s-${t.status}`} value={t.status} disabled={!canEdit} onChange={(e) => upd(t.id, { status: e.target.value })}>
                    {Object.entries(T.taskStatus).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                </td>
                <td>
                  <input type="date" value={t.due || ""} disabled={!canEdit} onChange={(e) => upd(t.id, { due: e.target.value || null })} />
                </td>
                <td>
                  {canEdit && (
                    <button type="button" className="icon-btn tiny" aria-label={T.delete} title={T.delete} onClick={() => act("task_delete", { task: t.id }).catch((e) => say(e.message))}>
                      <IconTrash />
                    </button>
                  )}
                </td>
              </tr>
            ))}
            {canEdit && (
              <tr className="sheet-new">
                <td>
                  <IconPlus />
                </td>
                <td colSpan={5}>
                  <input
                    value={title}
                    maxLength={200}
                    placeholder={T.taskPh}
                    onChange={(e) => setTitle(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") void add();
                    }}
                  />
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {!tasks.length && <p className="muted small">{T.noTasks}</p>}
    </div>
  );
}

/** Celda editable: se guarda al salir de ella o con Enter (como en una hoja de cálculo). */
function CellInput({ value, disabled, onCommit }: { value: string; disabled: boolean; onCommit: (v: string) => void }) {
  const [v, setV] = useState(value);
  const editing = useRef(false);
  useEffect(() => {
    if (!editing.current) setV(value);
  }, [value]);
  return (
    <input
      value={v}
      disabled={disabled}
      maxLength={200}
      onFocus={() => (editing.current = true)}
      onChange={(e) => setV(e.target.value)}
      onBlur={() => {
        editing.current = false;
        if (v.trim()) onCommit(v.trim());
        else setV(value);
      }}
      onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
    />
  );
}

// ============================ Chat del equipo ============================
function TeamChat({
  T,
  room,
  roomId,
  say,
  onCite,
  colorOf,
}: {
  T: RoomText;
  room: RoomState;
  roomId: string;
  say: (m: string) => void;
  onCite: (s: Source | null, w: WebSource | null, a?: AcademicSource | null) => void;
  colorOf: Map<string, string>;
}) {
  const { lang } = useApp();
  const { user } = useAuth();
  const [text, setText] = useState("");
  const [aria, setAria] = useState(false);
  const [asking, setAsking] = useState<{ query: string; text: string; sources: Source[]; evidence: any } | null>(null);
  const [sending, setSending] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const typingTimer = useRef<number | null>(null);
  const meId = room.me?.user_id;
  const toAria = aria || /^\s*@aria\b/i.test(text);

  const events = room.events.filter((e) => !(asking && e.kind === "aria" && e.status === "pendiente" && e.author_id === meId));
  const lastAria = [...events].reverse().find((e) => e.kind === "aria" && e.status === "ok");

  // se baja al último mensaje si la persona ya estaba abajo
  useEffect(() => {
    const el = list.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [events.length, asking?.text, events[events.length - 1]?.body]);

  const typers = room.members.filter((m) => m.user_id !== meId && m.typing_until && Date.parse(m.typing_until) > room.serverNow());

  const ask = async (q: string) => {
    const history = events
      .filter((e) => e.kind === "aria" && e.status === "ok")
      .slice(-3)
      .flatMap((e) => [
        { role: "user", content: String(e.data?.query || "") },
        { role: "assistant", content: e.body },
      ]);
    setAsking({ query: q, text: "", sources: [], evidence: null });
    try {
      await streamChat({ query: q, lang, client_id: user?.id || "anon", engine: "aria", history, room_id: roomId } as any, (ev, data) => {
        if (ev === "meta") setAsking((a) => a && { ...a, sources: data.sources || [], evidence: data.evidence });
        else if (ev === "token") setAsking((a) => a && { ...a, text: a.text + data.t });
        else if (ev === "error") say(data.message);
      });
    } catch (e) {
      say((e as Error).message);
    } finally {
      await room.sync();
      setAsking(null);
    }
  };

  const send = async () => {
    const body = text.trim();
    if (!body || sending) return;
    setSending(true);
    room.setTyping(false);
    stick.current = true;
    try {
      if (toAria) {
        setText("");
        setAria(false);
        await ask(body.replace(/^\s*@aria[:,]?\s*/i, "") || body);
      } else {
        const r = await room.act<{ event: RoomEvent }>("message", { body, lang });
        room.putEvent(r.event);
        setText("");
      }
    } catch (e) {
      say((e as Error).message);
    } finally {
      setSending(false);
    }
  };

  const toDraft = async (e: RoomEvent) => {
    const { bodies, kinds } = answerToBlocks(e.body, e.data?.sources || [], T.sources);
    try {
      const last = room.blocks[room.blocks.length - 1];
      await room.act("block_add", { after: last?.id || null, bodies, kinds });
      say(T.added);
    } catch (err) {
      say((err as Error).message);
    }
  };

  return (
    <div className="team-chat">
      <header className="team-chat-head">
        <IconChat /> <b>{T.chat}</b>
        <span className="small muted">
          {room.members.filter(isOnline).length} {T.online}
        </span>
      </header>
      <div className="scroll-wrap">
        <div
          className="team-msgs"
          ref={list}
          onScroll={(e) => {
            const el = e.currentTarget;
            stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
          }}
        >
          {!events.length && !asking && <p className="muted small team-empty">{T.noMessages}</p>}
          {events.map((e) =>
            e.kind === "sistema" ? (
              <p key={e.id} className="sys-line small">
                <b>{e.author_name}</b> {T.sys[e.body] || e.body} {e.data?.name ? <b>{e.data.name}</b> : null}
                {e.data?.role ? ` ${T.as} ${T.roles[e.data.role]}` : ""} · {ago(e.created_at, lang as Lang, room.serverNow())}
              </p>
            ) : e.kind === "aria" ? (
              <AriaEvent key={e.id} T={T} e={e} onCite={onCite} isLast={e.id === lastAria?.id} onFollow={(q) => ask(q)} onDraft={room.me?.role !== "lector" ? () => toDraft(e) : undefined} />
            ) : (
              <ChatBubble key={e.id} e={e} mine={e.author_id === meId} color={colorOf.get(e.author_id || "")} T={T} now={room.serverNow()} />
            ),
          )}
          {asking && (
            <>
              <AriaEvent
                T={T}
                e={{ id: -1, kind: "aria", author_id: meId || null, author_name: "ARIA", body: asking.text, data: { asker: user?.name, query: asking.query, sources: asking.sources, evidence: asking.evidence, lang }, status: "pendiente", created_at: new Date().toISOString(), updated_at: "" }}
                onCite={onCite}
              />
            </>
          )}
        </div>
        <ScrollProgress target={list} />
      </div>
      <p className="typing small">{typers.length ? `${typers.map((m) => m.name.split(" ")[0]).join(", ")} ${typers.length > 1 ? T.typingN : T.typing1}` : "\u00a0"}</p>
      <form
        className={`team-composer ${toAria ? "to-aria" : ""}`}
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
      >
        <button type="button" className={`aria-toggle ${toAria ? "on" : ""}`} title={T.askAria} aria-pressed={toAria} onClick={() => setAria((v) => !v)}>
          <img src="/logo.svg" alt="" width={16} height={16} /> ARIA
        </button>
        <textarea
          rows={1}
          value={text}
          maxLength={4000}
          placeholder={T.msgPh}
          onChange={(e) => {
            setText(e.target.value);
            room.setTyping(true);
            if (typingTimer.current) window.clearTimeout(typingTimer.current);
            typingTimer.current = window.setTimeout(() => room.setTyping(false), 3000);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              void send();
            }
          }}
        />
        <button type="submit" className="send" aria-label={T.send} disabled={!text.trim() || sending || Boolean(asking)}>
          {sending || asking ? <Spinner /> : <IconSend />}
        </button>
      </form>
      {toAria && <p className="small aria-hint">{T.ariaOn}</p>}
    </div>
  );
}

function ChatBubble({ e, mine, color, T, now }: { e: RoomEvent; mine: boolean; color?: string; T: RoomText; now: number }) {
  const { lang, t } = useApp();
  const [original, setOriginal] = useState(false);
  const fmt = e.body.length > 380 ? "md" : "plain";
  // cada persona lee los mensajes del equipo en su idioma (el original queda a un clic)
  const tr = useTranslated(e.body, (e.data?.lang as Lang) || null, fmt, !original);
  const shown = original ? e.body : tr.text;
  return (
    <div className={`chat-line ${mine ? "mine" : ""} ${e.data?.ask_aria ? "to-aria" : ""}`}>
      {!mine && <Avatar name={e.author_name || "?"} color={color} size={28} />}
      <div className="chat-bubble">
        <span className="chat-meta small">
          {!mine && <b style={{ color }}>{e.author_name}</b>}
          {e.data?.ask_aria && <span className="to-aria-tag">→ ARIA</span>}
          <span className="muted">{ago(e.created_at, lang as Lang, now)}</span>
        </span>
        <p className={tr.loading ? "translating" : ""}>{shown}</p>
        {!original && tr.failed ? (
          <span className="tr-note small tr-failed">
            <IconGlobe />
            <button type="button" className="linklike" onClick={() => retryTranslation(e.body, fmt, lang as Lang)}>
              {t("tr.retry")}
            </button>
          </span>
        ) : (
          (tr.translated || original) && (
            <span className="tr-note small">
              <IconGlobe /> {original ? t("tr.showingOriginal") : t("tr.auto")}
              <button type="button" className="linklike" onClick={() => setOriginal((v) => !v)}>
                {original ? t("tr.showTranslation") : t("tr.showOriginal")}
              </button>
            </span>
          )
        )}
      </div>
    </div>
  );
}

function AriaEvent({
  T,
  e,
  onCite,
  isLast,
  onFollow,
  onDraft,
}: {
  T: RoomText;
  e: RoomEvent;
  onCite: (s: Source | null, w: WebSource | null, a?: AcademicSource | null) => void;
  isLast?: boolean;
  onFollow?: (q: string) => void;
  onDraft?: () => void;
}) {
  const [added, setAdded] = useState(false);
  const m: Message = {
    id: `ev${e.id}`,
    role: "assistant",
    content: e.body,
    createdAt: Date.parse(e.created_at),
    sources: e.data?.sources || [],
    web: e.data?.web || [],
    academic: e.data?.academic || [],
    evidence: e.data?.evidence ?? null,
    lang: e.data?.lang,
    followups: e.data?.followups || [],
    followupsLang: e.data?.followups_lang,
    pending: e.status === "pendiente",
    error: e.status === "error",
  };
  return (
    <div className={`aria-event ${e.status}`}>
      <p className="aria-event-head small">
        <img src="/logo.svg" alt="" width={16} height={16} /> {e.status === "pendiente" ? T.ariaWriting : e.status === "error" ? T.ariaError : T.ariaAnswered} <b>{e.data?.asker}</b>
        {e.data?.query && <q>{e.data.query}</q>}
      </p>
      <MessageView message={m} onCite={onCite} onFeedback={() => undefined} readOnly isLast={isLast} onFollow={onFollow} />
      {onDraft && e.status === "ok" && (
        <button
          type="button"
          className="chip-btn"
          disabled={added}
          onClick={async () => {
            await onDraft();
            setAdded(true);
          }}
        >
          <IconFile /> {added ? T.added : T.toDraft}
        </button>
      )}
    </div>
  );
}

/**
 * Respuesta de ARIA (markdown) → párrafos del borrador: títulos, listas y párrafos sin
 * símbolos de formato, y al final la lista de fuentes citadas para no perder la trazabilidad.
 */
export function answerToBlocks(md: string, sources: Source[], sourcesLabel: string) {
  const bodies: string[] = [];
  const kinds: string[] = [];
  const clean = (x: string) => x.replace(/\*\*([^*]+)\*\*/g, "$1").replace(/(^|[^*])\*([^*\n]+)\*/g, "$1$2").replace(/_{1,2}([^_\n]+)_{1,2}/g, "$1").replace(/`/g, "").trim();
  let list: string[] = [];
  let para: string[] = [];
  const flush = () => {
    if (list.length) bodies.push(list.join("\n")), kinds.push("lista");
    if (para.length) bodies.push(para.join(" ")), kinds.push("p");
    list = [];
    para = [];
  };
  for (const raw of md.split("\n")) {
    const line = raw.trim();
    if (!line) {
      flush();
      continue;
    }
    const heading = /^#{1,4}\s+(.+)$/.exec(line) || /^\*\*([^*]{2,80})\*\*:?$/.exec(line);
    const item = /^(?:[-*•]|\d+[.)])\s+(.+)$/.exec(line);
    if (heading) {
      flush();
      bodies.push(clean(heading[1]));
      kinds.push("h");
    } else if (item) {
      if (para.length) flush();
      list.push(`• ${clean(item[1])}`);
    } else if (/^\|/.test(line)) {
      if (list.length) flush();
      if (!/^\|[\s:|-]+\|$/.test(line)) para.push(clean(line.replace(/^\||\|$/g, "").split("|").map((c) => c.trim()).join(" · ")) + "\n");
    } else {
      if (list.length) flush();
      para.push(clean(line));
    }
  }
  flush();
  const cited = sources.filter((s) => md.includes(`[${s.n}]`) || new RegExp(`\\[[^\\]]*\\b${s.n}\\b[^\\]]*\\]`).test(md));
  if (cited.length) {
    bodies.push(sourcesLabel);
    kinds.push("h");
    bodies.push(cited.map((s) => `• [${s.n}] ${s.title}${s.section ? `, ${s.section}` : ""}${s.page ? `, p. ${s.page}` : ""}`).join("\n"));
    kinds.push("lista");
  }
  // los títulos del borrador son más pequeños que el de la nota: se marcan como párrafo si son de sección
  return { bodies: bodies.slice(0, 60).map((x) => x.slice(0, 8000)), kinds: kinds.slice(0, 60) };
}

// ============================== Compartir ==============================
function ShareDialog({ T, room, onClose, say }: { T: RoomText; room: RoomState; onClose: () => void; say: (m: string) => void }) {
  const { lang, navigate } = useApp();
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("redactor");
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const me = room.me!;
  const isOwner = me.role === "propietario";
  const canInvite = isOwner || me.role === "editor";
  const link = room.room?.invite_code ? inviteLink(room.room.invite_code) : null;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const add = async () => {
    setBusy(true);
    setErr(null);
    try {
      await room.act("add_email", { email, role });
      setEmail("");
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="lab-overlay" onClick={onClose}>
      <div className="dlg dissolve share-dlg" role="dialog" aria-modal="true" aria-label={T.shareTitle} onClick={(e) => e.stopPropagation()}>
        <header className="dlg-head">
          <h2>
            {T.shareTitle} «{room.room?.name}»
          </h2>
          <button type="button" className="icon-btn" aria-label="x" onClick={onClose}>
            <IconX />
          </button>
        </header>

        {canInvite && (
          <>
            <form
              className="share-invite"
              onSubmit={(e) => {
                e.preventDefault();
                void add();
              }}
            >
              <label className="small">{T.inviteEmail}</label>
              <div className="row">
                <input type="email" value={email} placeholder={T.emailPh} onChange={(e) => setEmail(e.target.value)} />
                <select value={role} onChange={(e) => setRole(e.target.value)} aria-label={T.status}>
                  {["editor", "redactor", "lector"].map((r) => (
                    <option key={r} value={r}>
                      {T.roles[r]}
                    </option>
                  ))}
                </select>
                <button type="submit" className="btn btn-primary" disabled={busy || !email.includes("@")}>
                  {T.add}
                </button>
              </div>
              {err && <p className="small bad-text">{err}</p>}
            </form>
            {link && (
              <div className="rm-link">
                <label className="small">{T.link}</label>
                <div className="row">
                  <input readOnly value={link} onFocus={(e) => e.target.select()} />
                  <button
                    type="button"
                    className="btn btn-ghost"
                    onClick={() =>
                      navigator.clipboard?.writeText(link).then(() => {
                        setCopied(true);
                        window.setTimeout(() => setCopied(false), 1500);
                      })
                    }
                  >
                    <IconCopy /> {copied ? T.copied : T.copy}
                  </button>
                </div>
                <p className="small muted">
                  {T.linkHint}
                  {isOwner && (
                    <>
                      {" "}
                      <button type="button" className="linklike" title={T.regenHint} onClick={() => room.act("invite_regen").catch((e) => say(e.message))}>
                        {T.regen}
                      </button>
                    </>
                  )}
                </p>
              </div>
            )}
          </>
        )}

        <h3 className="small">{T.people}</h3>
        <ul className="people">
          {room.members.map((m) => (
            <li key={m.user_id}>
              <Avatar name={m.name} color={m.color} url={m.avatar_url} online={m.online} size={34} />
              <div className="who">
                <b>
                  {m.name}
                  {m.user_id === me.user_id ? ` (${T.you})` : ""}
                </b>
                <small className="muted">
                  {m.email ? `${m.email} · ` : ""}
                  {m.online ? <span className="rm-online-txt">● {T.connected}</span> : `${T.lastSeen} ${ago(m.last_seen, lang as Lang, room.serverNow())}`}
                </small>
              </div>
              {isOwner && m.user_id !== me.user_id ? (
                <>
                  <select value={m.role} title={T.roleHint[m.role]} onChange={(e) => room.act("role", { user_id: m.user_id, role: e.target.value }).catch((er) => say(er.message))}>
                    {["editor", "redactor", "lector"].map((r) => (
                      <option key={r} value={r}>
                        {T.roles[r]}
                      </option>
                    ))}
                  </select>
                  <button type="button" className="icon-btn tiny" title={T.remove} aria-label={T.remove} onClick={() => room.act("remove", { user_id: m.user_id }).catch((er) => say(er.message))}>
                    <IconTrash />
                  </button>
                </>
              ) : (
                <span className="role-chip small" title={T.roleHint[m.role]}>
                  {T.roles[m.role]}
                </span>
              )}
            </li>
          ))}
        </ul>

        <footer className="row share-foot">
          <button
            type="button"
            className="btn btn-ghost"
            onClick={async () => {
              if (!window.confirm(T.leaveConfirm)) return;
              await room.act("remove", {}).catch((e) => say(e.message));
              navigate("redaccion");
            }}
          >
            {T.leave}
          </button>
          {isOwner && (
            <button
              type="button"
              className="btn btn-danger"
              onClick={async () => {
                if (!window.confirm(T.delConfirm)) return;
                await room.act("delete", {}).catch((e) => say(e.message));
                navigate("redaccion");
              }}
            >
              <IconTrash /> {T.del}
            </button>
          )}
        </footer>
      </div>
    </div>
  );
}
