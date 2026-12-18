import { useRef, useState, type PointerEvent as ReactPointerEvent } from "react";

/** 확대하지 않은 트리 좌표의 네모. 원점은 루트의 왼쪽 가운데다. */
export interface MapBox {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  /** 없으면 회색으로 그린다. */
  color?: string;
}

interface Frame {
  x: number;
  y: number;
  /** 미니맵에서 트리 1px이 차지하는 크기 */
  scale: number;
}

interface Props {
  boxes: MapBox[];
  view: { x: number; y: number; scale: number };
  /** 트리 칸의 크기 */
  size: { width: number; height: number };
  onMove: (x: number, y: number) => void;
}

const WIDTH = 168;
const HEIGHT = 108;
const PAD = 8;
/** 트리 칸이 이보다 좁으면 자리를 너무 차지해서 보여 주지 않는다. */
const MIN_PANE_WIDTH = 440;

/**
 * 오른쪽 아래 작은 지도. 마인드맵이 화면을 벗어났을 때만 보인다.
 * 누르거나 끌면 그 자리로 화면을 옮긴다.
 */
export function Minimap({ boxes, view, size, onMove }: Props) {
  const ref = useRef<SVGSVGElement>(null);
  /** 끄는 동안은 지도 배율이 바뀌지 않게 시작할 때의 틀을 그대로 쓴다. */
  const [held, setHeld] = useState<Frame | null>(null);
  if (boxes.length === 0 || size.width < MIN_PANE_WIDTH) return null;

  const screen = {
    x: -view.x / view.scale,
    y: -view.y / view.scale,
    width: size.width / view.scale,
    height: size.height / view.scale,
  };
  const left = Math.min(...boxes.map((b) => b.x));
  const top = Math.min(...boxes.map((b) => b.y));
  const right = Math.max(...boxes.map((b) => b.x + b.width));
  const bottom = Math.max(...boxes.map((b) => b.y + b.height));
  const allVisible =
    left >= screen.x - 1 &&
    top >= screen.y - 1 &&
    right <= screen.x + screen.width + 1 &&
    bottom <= screen.y + screen.height + 1;
  if (allVisible && !held) return null;

  const fitFrame = (): Frame => {
    // 화면이 트리에서 멀리 벗어나도 지금 자리가 보이도록 둘을 함께 담는다.
    const x0 = Math.min(left, screen.x);
    const y0 = Math.min(top, screen.y);
    const width = Math.max(right, screen.x + screen.width) - x0;
    const height = Math.max(bottom, screen.y + screen.height) - y0;
    const scale = Math.min((WIDTH - PAD * 2) / width, (HEIGHT - PAD * 2) / height);
    return {
      x: x0 - (WIDTH / scale - width) / 2,
      y: y0 - (HEIGHT / scale - height) / 2,
      scale,
    };
  };
  const frame = held ?? fitFrame();

  const start = (e: ReactPointerEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const box = ref.current!.getBoundingClientRect();
    const at = (ev: { clientX: number; clientY: number }) => ({
      x: frame.x + (ev.clientX - box.left) / frame.scale,
      y: frame.y + (ev.clientY - box.top) / frame.scale,
    });
    const p = at(e);
    const inside =
      p.x >= screen.x &&
      p.x <= screen.x + screen.width &&
      p.y >= screen.y &&
      p.y <= screen.y + screen.height;
    // 지금 화면 네모를 잡으면 잡은 자리를 지키고, 바깥을 누르면 그곳이 가운데로 온다.
    const grab = inside
      ? { x: p.x - screen.x, y: p.y - screen.y }
      : { x: screen.width / 2, y: screen.height / 2 };
    const go = (ev: { clientX: number; clientY: number }) => {
      const q = at(ev);
      onMove(-(q.x - grab.x) * view.scale, -(q.y - grab.y) * view.scale);
    };
    setHeld(frame);
    go(e);
    const end = () => {
      window.removeEventListener("pointermove", go);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
      setHeld(null);
    };
    window.addEventListener("pointermove", go);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
  };

  const place = (b: { x: number; y: number; width: number; height: number }) => ({
    x: (b.x - frame.x) * frame.scale,
    y: (b.y - frame.y) * frame.scale,
    width: Math.max(2, b.width * frame.scale),
    height: Math.max(1.5, b.height * frame.scale),
  });

  return (
    <svg
      ref={ref}
      className={`minimap ${held ? "dragging" : ""}`}
      width={WIDTH}
      height={HEIGHT}
      role="img"
      aria-label="마인드맵 전체 지도"
      onPointerDown={start}
    >
      {boxes.map((b) => (
        <rect key={b.id} {...place(b)} rx={1} style={b.color ? { fill: b.color } : undefined} />
      ))}
      <rect className="minimap-screen" {...place(screen)} rx={3} />
    </svg>
  );
}
