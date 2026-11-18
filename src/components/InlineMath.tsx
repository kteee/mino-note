import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import katex from "katex";
import "katex/dist/katex.min.css";
import { createReactInlineContentSpec } from "@blocknote/react";
import { READ_ONLY } from "../config";

/**
 * LaTeX를 KaTeX HTML로 바꾼다. 문법이 틀려도 깨지지 않고 빨간 글자로 보여 준다.
 * 문장 안 수식은 기본적으로 분수 등을 줄 높이에 맞춰 작게 줄이는데(분자·분모 약 12px),
 * 공부 노트에선 읽기 어려워서 \displaystyle로 본문 크기 그대로 그린다. 분수가 있는 줄은 조금 높아진다.
 */
function renderLatex(latex: string): string {
  return katex.renderToString(`\\displaystyle ${latex}`, { throwOnError: false, displayMode: false });
}

/**
 * 본문 문장 안의 수식. 원문(LaTeX)만 저장하고 보여 줄 때마다 KaTeX로 그린다.
 * 누르면 아래에 원문을 고치는 칸이 뜬다. 편집기 밖(body)에 띄워서 편집기의 키 처리와 섞이지 않게 한다.
 */
function InlineMathView({
  latex,
  onChange,
}: {
  latex: string;
  onChange: (latex: string) => void;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  // 새로 넣은 빈 수식은 바로 고치는 칸을 연다.
  const [editing, setEditing] = useState(!READ_ONLY && latex === "");
  const html = useMemo(() => renderLatex(latex), [latex]);
  // 고치는 칸은 수식 자리를 재서 띄우므로, 수식이 화면에 붙은 뒤에 그린다.
  const [mounted, setMounted] = useState(false);
  useLayoutEffect(() => setMounted(true), []);

  return (
    <>
      <span
        ref={ref}
        className={`inline-math ${latex ? "" : "empty"} ${editing ? "editing" : ""}`}
        title={READ_ONLY ? latex : "눌러서 수식 고치기"}
        onClick={(e) => {
          if (READ_ONLY) return;
          e.preventDefault();
          setEditing(true);
        }}
        dangerouslySetInnerHTML={latex ? { __html: html } : undefined}
      >
        {latex ? undefined : "수식"}
      </span>
      {editing && mounted && ref.current && (
        <MathEditor
          anchor={ref.current}
          initial={latex}
          onDone={(next) => {
            setEditing(false);
            if (next !== null && next !== latex) onChange(next);
          }}
        />
      )}
    </>
  );
}

/** 수식 아래에 뜨는 원문 고치기 칸. Enter·바깥 누르기로 저장, Esc로 취소. */
function MathEditor({
  anchor,
  initial,
  onDone,
}: {
  anchor: HTMLElement;
  initial: string;
  onDone: (latex: string | null) => void;
}) {
  const [value, setValue] = useState(initial);
  const [pos, setPos] = useState({ left: 0, top: 0 });
  const input = useRef<HTMLInputElement>(null);
  const done = useRef(onDone);
  done.current = onDone;
  const latest = useRef(value);
  latest.current = value;

  useLayoutEffect(() => {
    const r = anchor.getBoundingClientRect();
    setPos({ left: r.left, top: r.bottom + 6 });
    input.current?.focus();
    input.current?.select();
  }, [anchor]);

  // 칸 바깥을 누르면 저장하고 닫는다.
  useEffect(() => {
    const close = (e: PointerEvent) => {
      if (e.target instanceof Node && input.current?.parentElement?.contains(e.target)) return;
      done.current(latest.current.trim());
    };
    window.addEventListener("pointerdown", close, true);
    return () => window.removeEventListener("pointerdown", close, true);
  }, []);

  const preview = useMemo(() => renderLatex(value), [value]);

  return createPortal(
    <div className="math-editor" style={{ left: pos.left, top: pos.top }}>
      <input
        ref={input}
        value={value}
        placeholder="LaTeX 예: \frac{b}{a}"
        spellCheck={false}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return;
          if (e.key === "Enter") {
            e.preventDefault();
            onDone(value.trim());
          } else if (e.key === "Escape") {
            e.preventDefault();
            onDone(null);
          }
        }}
      />
      {value.trim() && (
        <div className="math-editor-preview" dangerouslySetInnerHTML={{ __html: preview }} />
      )}
      <div className="math-editor-hint">Enter 저장 · Esc 취소</div>
    </div>,
    document.body,
  );
}

export const InlineMath = createReactInlineContentSpec(
  {
    type: "math",
    propSchema: { latex: { default: "" } },
    content: "none",
  },
  {
    render: ({ inlineContent, updateInlineContent }) => (
      <InlineMathView
        latex={inlineContent.props.latex}
        onChange={(latex) => updateInlineContent({ type: "math", props: { latex } })}
      />
    ),
  },
);
