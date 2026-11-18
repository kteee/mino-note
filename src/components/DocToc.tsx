import { useEffect, useRef, useState } from "react";
import type { BlockNoteEditor } from "@blocknote/core";

interface Heading {
  id: string;
  level: number;
  text: string;
}

/** 블록의 글자만 이어 붙인다. 수식은 원문, 항목 링크는 @로 보인다. */
function plainText(content: unknown): string {
  if (!Array.isArray(content)) return "";
  return content
    .map((c: any) => {
      if (c.type === "text") return c.text;
      if (c.type === "link") return plainText(c.content);
      if (c.type === "math") return c.props?.latex ?? "";
      if (c.type === "nodeLink") return "@";
      return "";
    })
    .join("");
}

function collectHeadings(blocks: any[], out: Heading[] = []): Heading[] {
  for (const b of blocks) {
    if (b.type === "heading") {
      out.push({ id: b.id, level: b.props.level ?? 1, text: plainText(b.content).trim() });
    }
    if (b.children?.length) collectHeadings(b.children, out);
  }
  return out;
}

/** 이만큼 위로 지나간 제목부터 '지금 읽는 곳'으로 본다. */
const ACTIVE_OFFSET = 120;

/**
 * 문서 오른쪽 끝에 떠 있는 목차. 평소엔 제목마다 짧은 막대만 보이고,
 * 마우스를 올리면 제목 글자가 펼쳐진다. 누르면 그 제목으로 내려간다.
 * 제목이 둘 이상일 때만 나온다.
 */
export function DocToc({ editor }: { editor: BlockNoteEditor<any, any, any> }) {
  const [headings, setHeadings] = useState<Heading[]>(() => collectHeadings(editor.document));
  const [active, setActive] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const update = () => setHeadings(collectHeadings(editor.document));
    update();
    return editor.onChange(update);
  }, [editor]);

  const elementOf = (id: string) =>
    editor.domElement?.querySelector<HTMLElement>(`.bn-block[data-id="${CSS.escape(id)}"]`) ?? null;

  // 문서를 스크롤하면 지금 읽는 제목을 표시한다.
  useEffect(() => {
    const pane = ref.current?.closest<HTMLElement>(".doc-pane");
    if (!pane || headings.length < 2) return;
    const check = () => {
      const top = pane.getBoundingClientRect().top + ACTIVE_OFFSET;
      let current: string | null = headings[0].id;
      for (const h of headings) {
        const el = elementOf(h.id);
        if (el && el.getBoundingClientRect().top <= top) current = h.id;
      }
      setActive(current);
    };
    check();
    pane.addEventListener("scroll", check, { passive: true });
    return () => pane.removeEventListener("scroll", check);
    // elementOf는 editor만 쓴다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [headings, editor]);

  const go = (id: string) => {
    const el = elementOf(id);
    const pane = ref.current?.closest<HTMLElement>(".doc-pane");
    if (!el || !pane) return;
    const y = el.getBoundingClientRect().top - pane.getBoundingClientRect().top + pane.scrollTop - 24;
    pane.scrollTo({ top: y, behavior: "smooth" });
  };

  if (headings.length < 2) return <div ref={ref} hidden />;
  const minLevel = Math.min(...headings.map((h) => h.level));

  return (
    <nav className="doc-toc" ref={ref} aria-label="목차">
      <div className="doc-toc-bars" aria-hidden>
        {headings.map((h) => (
          <span
            key={h.id}
            className={`doc-toc-bar ${h.id === active ? "active" : ""}`}
            style={{ width: 16 - (h.level - minLevel) * 4 }}
          />
        ))}
      </div>
      <div className="doc-toc-panel">
        {headings.map((h) => (
          <button
            key={h.id}
            className={`doc-toc-item ${h.id === active ? "active" : ""} ${h.text ? "" : "untitled"}`}
            style={{ paddingLeft: 10 + (h.level - minLevel) * 14 }}
            onClick={() => go(h.id)}
          >
            {h.text || "제목 없음"}
          </button>
        ))}
      </div>
    </nav>
  );
}
