import { useState, type CSSProperties, type ReactNode } from "react";
import {
  PAINT_COLORS,
  ROOT_COLOR,
  STATUS_LABELS,
  type NodePriority,
  type NodeStatus,
  type TreeNode,
} from "../model/tree";
import { PriorityMark } from "./Status";
import { DocShape } from "./ViewIcons";

export const MENU_WIDTH = 150;
/** 화면 아래쪽에서 열 때 넘치지 않게 쓴다. */
export const MENU_HEIGHT = 160;
const SUBMENU_WIDTH = 184;
const SUBMENU_HEIGHT = 120;

const STATUS_CHOICES: (NodeStatus | undefined)[] = [undefined, "doing", "done"];

/** PAINT_COLORS와 같은 순서 */
const COLOR_NAMES = [
  "빨강",
  "노랑",
  "초록",
  "청록",
  "파랑",
  "보라",
  "분홍",
  "회색",
  "남보라",
  "하늘",
  "연두",
  "갈색",
];

interface Props {
  x: number;
  y: number;
  node: TreeNode;
  /** 지금 칠해진 색 */
  color?: string;
  onStatus: (status?: NodeStatus) => void;
  onPriority: (priority?: NodePriority) => void;
  onPaint: (paint: number) => void;
  onMakeDoc: () => void;
  /** 지울 수 없는 항목이면 없다. */
  onRemove?: () => void;
  onDone: () => void;
}

/** 항목을 오른쪽 클릭하면 뜨는 메뉴. 속성과 색상은 옆으로 펼쳐지는 하위 메뉴에 모은다. */
export function NodeMenu(props: Props) {
  const { x, y, node, color, onDone } = props;
  const [sub, setSub] = useState<"props" | "color" | null>(null);
  /** 누르면 메뉴를 닫는다. 속성은 이어서 고를 수 있게 닫지 않는다. */
  const run = (fn: () => void) => () => {
    onDone();
    fn();
  };
  const placement = [
    x + MENU_WIDTH + SUBMENU_WIDTH > window.innerWidth ? "to-left" : "",
    y + MENU_HEIGHT + SUBMENU_HEIGHT > window.innerHeight ? "to-top" : "",
  ].join(" ");

  const submenu = (id: "props" | "color", icon: ReactNode, label: string, body: ReactNode) => (
    <div
      className="context-menu-parent"
      // 손가락은 누를 때 pointerenter도 같이 와서, 마우스일 때만 올리는 것으로 연다.
      onPointerEnter={(e) => e.pointerType === "mouse" && setSub(id)}
      onPointerLeave={(e) => e.pointerType === "mouse" && setSub(null)}
    >
      <button
        role="menuitem"
        aria-haspopup="menu"
        aria-expanded={sub === id}
        className={sub === id ? "open" : ""}
        onClick={() => setSub(id)}
      >
        {icon}
        {label}
        <svg
          className="context-menu-more"
          width="12"
          height="12"
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.4"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M6 3.5 10.5 8 6 12.5" />
        </svg>
      </button>
      {sub === id && (
        <div className={`context-submenu ${id} ${placement}`} role="menu" aria-label={label}>
          <div className="context-submenu-box">{body}</div>
        </div>
      )}
    </div>
  );

  // 색을 고른 적 없는 루트는 기본 색에 체크해 둔다.
  const chosen = node.paint ?? (color ? undefined : PAINT_COLORS.indexOf(ROOT_COLOR));
  const important = node.priority === "important";

  return (
    <div
      className="context-menu"
      role="menu"
      style={{ left: x, top: y, width: MENU_WIDTH }}
      // 포커스를 트리에 남겨 둬야 메뉴를 닫은 뒤에도 단축키가 듣는다.
      onMouseDown={(e) => e.preventDefault()}
      onContextMenu={(e) => e.preventDefault()}
    >
      {!node.doc && (
        <>
          <button role="menuitem" onClick={run(props.onMakeDoc)}>
            <DocIcon size={14} />
            문서 만들기
          </button>
          <div className="context-menu-line" />
        </>
      )}
      {submenu(
        "props",
        <PropsIcon />,
        "속성",
        <>
          <div className="context-menu-label">상태</div>
          <div className="status-pill" role="group" aria-label="상태">
            {STATUS_CHOICES.map((status) => (
              <button
                key={status ?? "none"}
                role="menuitemradio"
                aria-checked={node.status === status}
                onClick={() => props.onStatus(status)}
              >
                {status ? STATUS_LABELS[status] : "없음"}
              </button>
            ))}
          </div>
          <div className="context-menu-line" />
          <button
            role="menuitemcheckbox"
            aria-checked={important}
            onClick={() => props.onPriority(important ? undefined : "important")}
          >
            <PriorityMark priority="important" />
            중요
            <span className="menu-switch" />
          </button>
        </>,
      )}
      {submenu(
        "color",
        <span
          className="context-menu-color"
          style={{ "--swatch": color ?? "var(--root)" } as CSSProperties}
        />,
        "색상",
        <div className="color-swatches">
          {PAINT_COLORS.map((swatch, i) => (
            <button
              key={swatch}
              role="menuitemradio"
              aria-checked={chosen === i}
              aria-label={COLOR_NAMES[i]}
              data-tip={COLOR_NAMES[i]}
              style={{ "--swatch": swatch } as CSSProperties}
              onClick={run(() => props.onPaint(i))}
            >
              {chosen === i && <MenuCheck />}
            </button>
          ))}
        </div>,
      )}
      {props.onRemove && (
        <>
          <div className="context-menu-line" />
          <button role="menuitem" className="danger" onClick={run(props.onRemove)}>
            <TrashIcon />
            삭제
          </button>
        </>
      )}
    </div>
  );
}

/** 문서 한 장 모양 아이콘 */
export function DocIcon({ size = 14 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.3"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <DocShape />
    </svg>
  );
}

function PropsIcon() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <path d="M2 5h6M12 5h2M2 11h2M8 11h6" />
      <circle cx="10" cy="5" r="1.8" />
      <circle cx="6" cy="11" r="1.8" />
    </svg>
  );
}

function TrashIcon() {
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
      aria-hidden="true"
    >
      <path d="M2.5 4.5h11M6 4.5V2.75h4V4.5M4 4.5l.6 8.75h6.8L12 4.5" />
    </svg>
  );
}

/** 켜져 있는 항목 끝의 체크 */
function MenuCheck() {
  return (
    <svg className="context-menu-check" width="14" height="14" viewBox="0 0 16 16" fill="none">
      <path
        d="M3.5 8.5 6.5 11.5 12.5 4.5"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
