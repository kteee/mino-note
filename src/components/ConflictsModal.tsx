import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { STORAGE_FULL } from "../data/db";
import { reportError } from "../data/errorLog";
import type { WorkspaceActions } from "../data/useWorkspace";
import type { ConflictRecord } from "../model/conflicts";

interface Props {
  actions: WorkspaceActions;
  /** 복원한 결과를 알린다 */
  onMessage: (message: string) => void;
  onClose: () => void;
}

const pad = (n: number) => String(n).padStart(2, "0");

/** 2026.12.22 09:32처럼 적는다. */
function when(at: number): string {
  const d = new Date(at);
  return `${d.getFullYear()}.${pad(d.getMonth() + 1)}.${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/**
 * 여러 기기에서 같은 내용을 고쳐 반영되지 않은 내용을 보여 주고, 고른 것을 사본으로 되살린다.
 * 지금 노트는 바꾸지 않고 새 노트로 붙인다.
 */
export function ConflictsModal({ actions, onMessage, onClose }: Props) {
  /** undefined는 아직 읽는 중, null은 읽지 못함 */
  const [records, setRecords] = useState<{ record: ConflictRecord; titles: string[] }[] | null>();
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<ReadonlySet<string>>(new Set());
  /** 삭제를 한 번 눌러 다시 묻는 중인 기록 */
  const [asking, setAsking] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    actions
      .conflicts()
      .then((found) => alive && setRecords(found.filter((r) => r.titles.length > 0)))
      .catch((e) => {
        reportError(e, "conflict list");
        if (alive) setRecords(null);
      });
    return () => {
      alive = false;
    };
  }, [actions]);

  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);

  const restore = async (record: ConflictRecord) => {
    setBusy(true);
    try {
      const count = await actions.restoreConflict(record);
      setDone(new Set(done).add(record.name));
      onMessage(count ? `사본 ${count}개를 추가했습니다.` : "복원할 내용이 없습니다.");
    } catch (e) {
      reportError(e, "conflict restore");
      onMessage(
        e instanceof Error && e.message === STORAGE_FULL
          ? "저장 공간이 부족하여 복원하지 못했습니다."
          : "복원하지 못했습니다. 다시 시도해 주세요.",
      );
    }
    setBusy(false);
  };

  const remove = async (name: string) => {
    if (asking !== name) return setAsking(name);
    setBusy(true);
    try {
      await actions.deleteConflict(name);
      setRecords((old) => old?.filter((r) => r.record.name !== name));
      onMessage("충돌 기록을 삭제했습니다.");
    } catch (e) {
      reportError(e, "conflict delete");
      onMessage("삭제하지 못했습니다. 다시 시도해 주세요.");
    }
    setAsking(null);
    setBusy(false);
  };

  return createPortal(
    <div
      className="modal-backdrop"
      onPointerDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="modal conflicts" role="dialog" aria-modal="true" aria-label="충돌 기록">
        <div className="modal-title">충돌 기록</div>
        <p className="modal-message">
          {records === undefined
            ? "불러오는 중입니다."
            : records === null
              ? "충돌 기록을 불러오지 못했습니다. 다시 시도해 주세요."
              : records.length === 0
                ? "보관된 충돌 기록이 없습니다."
                : "여러 기기에서 같은 내용을 수정하여 반영되지 않은 내용입니다. 사본으로 복원하면 기존 내용은 그대로 두고 새 노트로 추가됩니다."}
        </p>
        {records && records.length > 0 && (
          <ul className="conflicts-list">
            {records.map(({ record, titles }) => (
              <li key={record.name}>
                <span className="conflicts-text">
                  <span className="conflicts-name">
                    {titles[0]}
                    {titles.length > 1 && ` 외 ${titles.length - 1}건`}
                  </span>
                  <span className="conflicts-when">{when(record.at)}</span>
                </span>
                <button
                  type="button"
                  disabled={busy || done.has(record.name)}
                  onClick={() => void restore(record)}
                >
                  {done.has(record.name) ? "복원됨" : "사본으로 복원"}
                </button>
                <button
                  type="button"
                  className={asking === record.name ? "danger" : undefined}
                  disabled={busy}
                  onClick={() => void remove(record.name)}
                  onBlur={() => setAsking((now) => (now === record.name ? null : now))}
                >
                  {asking === record.name ? "삭제 확인" : "삭제"}
                </button>
              </li>
            ))}
          </ul>
        )}
        <p className="conflicts-note">
          충돌 기록은 최근 10개까지, 30일간 보관됩니다.
          <br />
          삭제한 기록은 복구할 수 없습니다.
        </p>
        <div className="modal-actions">
          <button type="button" onClick={onClose}>
            닫기
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
