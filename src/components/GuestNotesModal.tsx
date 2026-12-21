import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { STORAGE_FULL } from "../data/db";
import type { WorkspaceActions } from "../data/useWorkspace";
import type { Notes } from "../model/sample";
import { docText } from "../model/docText";
import { isSingle, type Topic } from "../model/tree";
import { TopicIcon } from "./Sidebar";
import { reportError } from "../data/errorLog";

interface Props {
  actions: WorkspaceActions;
  /** 가져온 결과를 알린다 */
  onMessage: (message: string) => void;
  onClose: () => void;
}

const PREVIEW_CHARS = 80;
const PREVIEW_ITEMS = 4;

/** 노트 안에 무엇이 들었는지 한 줄로 보여 준다. 마인드맵은 항목 수와 첫 항목들, 문서는 첫머리 글. */
function preview(topic: Topic, docs: Notes["docs"]): string {
  const root = topic.nodes[topic.rootId];
  if (isSingle(topic)) {
    const text = docText(docs[topic.rootId]);
    if (!text) return "내용 없음";
    return text.length > PREVIEW_CHARS ? `${text.slice(0, PREVIEW_CHARS)}…` : text;
  }
  const count = Object.keys(topic.nodes).length - 1;
  const first = root.children
    .slice(0, PREVIEW_ITEMS)
    .map((id) => topic.nodes[id].title || "제목 없음")
    .join(", ");
  return `항목 ${count}개 · ${first}${root.children.length > PREVIEW_ITEMS ? " …" : ""}`;
}

/**
 * 로그인하기 전에 이 브라우저에서 쓴 노트를 보여 주고, 고른 것만 계정으로 가져온다.
 * 여럿이 쓰는 컴퓨터에서는 남이 쓴 노트일 수 있어서, 무엇이 들었는지 보고 고르게 한다.
 */
export function GuestNotesModal({ actions, onMessage, onClose }: Props) {
  /** undefined는 아직 읽는 중 */
  const [notes, setNotes] = useState<{ topics: Topic[]; docs: Notes["docs"] } | null>();
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    actions
      .guestNotes()
      .then((found) => {
        if (!alive) return;
        setNotes(found);
        setPicked(new Set(found?.topics.map((t) => t.id)));
      })
      .catch(() => alive && setNotes(null));
    return () => {
      alive = false;
    };
  }, [actions]);

  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);

  const topics = notes?.topics ?? [];
  const all = topics.length > 0 && picked.size === topics.length;

  const toggle = (id: string) => {
    const next = new Set(picked);
    if (!next.delete(id)) next.add(id);
    setPicked(next);
  };

  const bring = async () => {
    setBusy(true);
    try {
      const count = await actions.importGuest([...picked]);
      onMessage(count ? `노트 ${count}개를 가져왔습니다.` : "가져올 노트가 없습니다.");
      onClose();
    } catch (e) {
      reportError(e, "guest import");
      onMessage(
        e instanceof Error && e.message === STORAGE_FULL
          ? "저장 공간이 부족하여 가져오지 못했습니다."
          : "노트를 가져오지 못했습니다.",
      );
      setBusy(false);
    }
  };

  return createPortal(
    <div
      className="modal-backdrop"
      onPointerDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        className="modal guest-notes"
        role="dialog"
        aria-modal="true"
        aria-label="브라우저에서 노트 가져오기"
      >
        <div className="modal-title">브라우저에서 노트 가져오기</div>
        <p className="modal-message">
          {notes === null
            ? "가져올 노트가 없습니다."
            : "로그인 전에 이 브라우저에서 작성한 노트입니다. 계정으로 가져올 노트를 선택해 주세요."}
        </p>
        {topics.length > 1 && (
          <label className="guest-notes-all">
            <input
              type="checkbox"
              checked={all}
              onChange={() => setPicked(new Set(all ? [] : topics.map((t) => t.id)))}
            />
            전체 선택
          </label>
        )}
        {topics.length > 0 && (
          <ul className="guest-notes-list">
            {topics.map((t) => (
              <li key={t.id}>
                <label>
                  <input type="checkbox" checked={picked.has(t.id)} onChange={() => toggle(t.id)} />
                  <TopicIcon single={isSingle(t)} />
                  <span className="guest-notes-text">
                    <span className="guest-notes-name">
                      {t.nodes[t.rootId].title || "제목 없음"}
                    </span>
                    <span className="guest-notes-preview">{preview(t, notes!.docs)}</span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
        )}
        <div className="modal-actions">
          <button type="button" onClick={onClose}>
            닫기
          </button>
          {topics.length > 0 && (
            <button
              type="button"
              className="primary"
              disabled={busy || picked.size === 0}
              onClick={() => void bring()}
            >
              {picked.size}개 가져오기
            </button>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
