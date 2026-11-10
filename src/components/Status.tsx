import { useState } from "react";
import { STATUS_LABELS, type NodeStatus } from "../model/tree";
import { READ_ONLY } from "../config";

/** 트리, 목록, 모든 문서에서 제목 앞에 붙는 작은 상태 표시 */
export function StatusMark({ status }: { status?: NodeStatus }) {
  if (!status) return null;
  return (
    <svg
      className={`status-mark ${status}`}
      width="14"
      height="14"
      viewBox="0 0 16 16"
      aria-label={STATUS_LABELS[status]}
    >
      {status === "done" ? (
        <>
          <circle cx="8" cy="8" r="7" fill="currentColor" />
          <path
            d="M4.8 8.2 7 10.4l4.2-4.6"
            fill="none"
            stroke="#fff"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      ) : (
        <>
          <circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" strokeWidth="2" />
          <path d="M8 2a6 6 0 0 1 0 12z" fill="currentColor" />
        </>
      )}
    </svg>
  );
}

const CHOICES: (NodeStatus | undefined)[] = [undefined, "doing", "done"];

/**
 * 문서 위 '속성' 칸. 지금은 상태 하나뿐이다.
 * 상태가 있으면 펼친 채로 열리고, 없으면 '속성 열기'만 보인다.
 */
export function DocProperties({
  status,
  onChange,
}: {
  status?: NodeStatus;
  onChange: (status?: NodeStatus) => void;
}) {
  const [open, setOpen] = useState(Boolean(status));
  if (READ_ONLY && !status) return <div className="doc-props-space" />;

  return (
    <div className="doc-props">
      {!READ_ONLY && (
        <button className="doc-props-toggle" onClick={() => setOpen(!open)}>
          {open ? "속성 닫기" : "속성 열기"}
        </button>
      )}
      {(open || READ_ONLY) && (
        <div className="doc-props-panel">
          <div className="doc-props-row">
            <span className="doc-props-label">상태</span>
            <div className="doc-props-choices">
              {(READ_ONLY ? [status] : CHOICES).map((choice) => (
                <button
                  key={choice ?? "none"}
                  className={`doc-props-choice ${choice === status ? "active" : ""}`}
                  aria-pressed={choice === status}
                  disabled={READ_ONLY}
                  onClick={() => onChange(choice)}
                >
                  <StatusMark status={choice} />
                  {choice ? STATUS_LABELS[choice] : "없음"}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
