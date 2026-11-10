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
 * 펼칠지는 문서 위 '속성' 버튼이 정한다. 공개 사이트는 속성이 있으면 늘 펼친다.
 */
export function DocProperties({
  open,
  status,
  createdAt,
  updatedAt,
  onChange,
}: {
  open: boolean;
  status?: NodeStatus;
  createdAt?: number;
  updatedAt?: number;
  onChange: (status?: NodeStatus) => void;
}) {
  // 공개 사이트는 보여 줄 속성이 하나라도 있으면 늘 펼친다.
  if (READ_ONLY && !status && !createdAt && !updatedAt) return null;

  return (
    <div className="doc-props">
      {(open || READ_ONLY) && (
        <div className="doc-props-panel">
          <div className="doc-props-heading">속성</div>
          {/* 공개 사이트에서 상태가 없으면 상태 줄을 뺀다 */}
          {(!READ_ONLY || status) && (
            <div className="doc-props-row">
              <span className="doc-props-label">
                <PropIcon kind="status" />
                상태
              </span>
              <div className="doc-props-choices">
                {(READ_ONLY ? (status ? [status] : []) : CHOICES).map((choice) => (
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
          )}
          <div className="doc-props-row">
            <span className="doc-props-label">
              <PropIcon kind="created" />
              작성일
            </span>
            <span className="doc-props-value">{formatDate(createdAt)}</span>
          </div>
          <div className="doc-props-row">
            <span className="doc-props-label">
              <PropIcon kind="updated" />
              수정일
            </span>
            <span className="doc-props-value">{formatDate(updatedAt)}</span>
          </div>
        </div>
      )}
    </div>
  );
}

/** 2026.11.10 22:30 꼴. 기록이 없는 예전 항목은 '—' */
function formatDate(time?: number): string {
  if (!time) return "—";
  const d = new Date(time);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}.${pad(d.getMonth() + 1)}.${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** 속성 이름 앞의 작은 아이콘 */
function PropIcon({ kind }: { kind: "status" | "created" | "updated" }) {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {kind === "status" && (
        <>
          <circle cx="8" cy="8" r="5.75" />
          <path d="M8 2.25a5.75 5.75 0 0 1 0 11.5z" fill="currentColor" />
        </>
      )}
      {kind === "created" && (
        <>
          <rect x="2.5" y="3.5" width="11" height="10" rx="1.5" />
          <path d="M2.5 6.5h11M5.5 2v3M10.5 2v3" />
        </>
      )}
      {kind === "updated" && (
        <>
          <circle cx="8" cy="8" r="5.75" />
          <path d="M8 5v3.25l2 1.25" />
        </>
      )}
    </svg>
  );
}
