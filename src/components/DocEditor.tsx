import {
  useContext,
  useEffect,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type RefObject,
} from "react";
import { filterSuggestionItems, type BlockNoteEditor, type PartialBlock } from "@blocknote/core";
import { ko } from "@blocknote/core/locales";
import { SuggestionMenuController, useCreateBlockNote } from "@blocknote/react";
import { BlockNoteView } from "@blocknote/mantine";
import { loadDoc, saveDoc } from "../data/db";
import { READ_ONLY } from "../config";
import { docSchema, NodeLinkContext } from "./NodeLink";

const SAVE_DELAY = 400;
const MAX_FILE_BYTES = 10 * 1024 * 1024;

export type EditorHandle = RefObject<BlockNoteEditor<any, any, any> | null>;

interface Props {
  nodeId: string;
  handle: EditorHandle;
  onError: (message: string) => void;
  /** 문서를 저장한 뒤 부른다. 고친 시각을 남기는 데 쓴다. */
  onSaved: (nodeId: string) => void;
}

function readAsDataUrl(file: File): Promise<string> {
  if (file.size > MAX_FILE_BYTES) {
    return Promise.reject(new Error("10MB가 넘는 파일은 넣을 수 없어요."));
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

export function DocEditor({ nodeId, handle, onError, onSaved }: Props) {
  const [initial, setInitial] = useState<unknown[] | null | undefined>(undefined);

  useEffect(() => {
    let cancelled = false;
    loadDoc(nodeId)
      .then((doc) => {
        if (!cancelled) setInitial(doc ?? null);
      })
      .catch(() => onError("문서를 불러오지 못했어요."));
    return () => {
      cancelled = true;
    };
  }, [nodeId, onError]);

  if (initial === undefined) return null;
  return (
    <LoadedEditor
      nodeId={nodeId}
      initial={initial}
      handle={handle}
      onError={onError}
      onSaved={onSaved}
    />
  );
}

interface LoadedProps extends Props {
  initial: unknown[] | null;
}

function LoadedEditor({ nodeId, initial, handle, onError, onSaved }: LoadedProps) {
  const { targets } = useContext(NodeLinkContext);
  const editor = useCreateBlockNote({
    schema: docSchema,
    initialContent: initial?.length
      ? (initial as PartialBlock<
          typeof docSchema.blockSchema,
          typeof docSchema.inlineContentSchema,
          typeof docSchema.styleSchema
        >[])
      : undefined,
    dictionary: {
      ...ko,
      placeholders: { ...ko.placeholders, default: "내용을 입력하거나 / 를 눌러 블록을 고르세요" },
    },
    uploadFile: readAsDataUrl,
  });
  const pending = useRef<unknown[] | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const flushRef = useRef<() => void>(() => {});

  useEffect(() => {
    handle.current = editor;
    return () => {
      handle.current = null;
    };
  }, [editor, handle]);

  useEffect(() => {
    const flush = () => {
      window.clearTimeout(timer.current);
      const blocks = pending.current;
      if (!blocks) return;
      pending.current = null;
      saveDoc(nodeId, blocks)
        .then(() => onSaved(nodeId))
        .catch(() => onError("문서를 저장하지 못했어요. 저장 공간을 확인해 주세요."));
    };
    const onHide = () => {
      if (document.visibilityState === "hidden") flush();
    };
    flushRef.current = flush;
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", flush);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", flush);
      flush();
    };
  }, [nodeId, onError, onSaved]);

  /**
   * 글자를 끌어 고르는 동안, 마우스가 본문 왼쪽 여백으로 나가면 크롬이 선택 끝을
   * 문서 맨 앞으로 잡아 윗줄까지 선택된다. 그럴 때 선택 끝을 그 높이의 줄 맨 앞으로 바로잡는다.
   */
  const startTextSelect = (e: ReactMouseEvent<HTMLDivElement>) => {
    if (e.button !== 0 || (e.target as Element).closest(".bn-side-menu")) return;
    const root = e.currentTarget.querySelector<HTMLElement>(".bn-editor");
    if (!root) return;
    document.body.classList.add("text-selecting");
    let x = e.clientX;
    let y = e.clientY;

    const fix = () => {
      const box = root.getBoundingClientRect();
      const textLeft = box.left + parseFloat(getComputedStyle(root).paddingLeft);
      if (x >= textLeft) return;
      const at = caretAt(textLeft + 1, y);
      const sel = window.getSelection();
      if (!at || !sel?.anchorNode || !root.contains(at.node)) return;
      if (sel.focusNode === at.node && sel.focusOffset === at.offset) return;
      sel.extend(at.node, at.offset);
    };
    const move = (ev: MouseEvent) => {
      x = ev.clientX;
      y = ev.clientY;
      fix();
    };
    const done = () => {
      document.body.classList.remove("text-selecting");
      window.removeEventListener("mousemove", move);
      window.removeEventListener("mouseup", done);
      document.removeEventListener("selectionchange", fix);
    };
    window.addEventListener("mousemove", move);
    window.addEventListener("mouseup", done);
    document.addEventListener("selectionchange", fix);
  };

  return (
    // 글자를 끌어 고르는 동안에는 왼쪽 +·끌기 아이콘이 마우스를 가로채지 않게 한다.
    // 아이콘은 글자 영역 바깥에 그려져서, 그 위로 지나가면 브라우저가 윗줄까지 선택해 버린다.
    <div className="doc-editor" onMouseDown={startTextSelect}>
      <BlockNoteView
        editor={editor}
        theme="light"
        editable={!READ_ONLY}
        onChange={() => {
          pending.current = editor.document;
          window.clearTimeout(timer.current);
          timer.current = window.setTimeout(() => flushRef.current(), SAVE_DELAY);
        }}
      >
        {/* '@'를 치면 같은 주제의 다른 항목을 골라 링크로 넣는다. */}
        <SuggestionMenuController
          triggerCharacter="@"
          getItems={async (query) =>
            filterSuggestionItems(
              targets.map((t) => ({
                title: t.title,
                subtext: t.parentTitle,
                onItemClick: () =>
                  editor.insertInlineContent([{ type: "nodeLink", props: { nodeId: t.id } }, " "]),
              })),
              query,
            )
          }
        />
      </BlockNoteView>
    </div>
  );
}

/** 화면 좌표에 해당하는 글자 위치. 브라우저마다 이름이 다르다. */
function caretAt(x: number, y: number): { node: Node; offset: number } | null {
  const doc = document as Document & {
    caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null;
  };
  const pos = doc.caretPositionFromPoint?.(x, y);
  if (pos) return { node: pos.offsetNode, offset: pos.offset };
  const range = document.caretRangeFromPoint?.(x, y);
  return range ? { node: range.startContainer, offset: range.startOffset } : null;
}
