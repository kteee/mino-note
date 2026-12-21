import {
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type RefObject,
} from "react";
import { filterSuggestionItems, type BlockNoteEditor, type PartialBlock } from "@blocknote/core";
import { ko } from "@blocknote/core/locales";
import { SideMenuExtension } from "@blocknote/core/extensions";
import {
  BlockColorsItem,
  blockTypeSelectItems,
  DragHandleMenu,
  FormattingToolbarController,
  RemoveBlockItem,
  TableColumnHeaderItem,
  TableRowHeaderItem,
  SideMenu,
  SideMenuController,
  type SideMenuProps,
  SuggestionMenuController,
  getDefaultReactSlashMenuItems,
  type DefaultReactSuggestionItem,
  useBlockNoteEditor,
  useComponentsContext,
  useCreateBlockNote,
  useDictionary,
  useExtensionState,
  usePortalElement,
} from "@blocknote/react";
import { BlockNoteView } from "@blocknote/mantine";
import { installMergeFix } from "./tableMergeFix";
import { loadDoc, SAVE_ERROR, saveDoc } from "../data/db";
import { docSchema, NodeLinkContext } from "./NodeLink";
import { capHeadingLevels } from "../model/docBlocks";
import { MATH_TEMPLATES, toLatex } from "../model/mathInput";
import { openNextInsertedMath } from "./InlineMath";
import { DocToc } from "./DocToc";
import { shrinkImage } from "./shrinkImage";
import { storedBytes } from "../data/db";
import { USAGE_LIMIT, embeddedBytes, formatBytes } from "../data/usage";
import { reportError } from "../data/errorLog";

const SAVE_DELAY = 400;
const MAX_FILE_BYTES = 10 * 1024 * 1024;

export type EditorHandle = RefObject<BlockNoteEditor<any, any, any> | null>;

interface Props {
  nodeId: string;
  handle: EditorHandle;
  /** 문서를 지울 때, 아직 저장하지 않은 글을 버리는 함수를 여기에 둔다. */
  discard: RefObject<(() => void) | null>;
  onError: (message: string) => void;
  /** 문서를 저장한 뒤 부른다. 고친 시각을 남기는 데 쓴다. */
  onSaved: (nodeId: string) => void;
}

/** 문서에 넣을 파일을 글자(data URL)로 바꾼다. 사진은 줄이고, 저장 공간 한도를 넘으면 넣지 않는다. */
async function readAsDataUrl(file: File): Promise<string> {
  const blob = await shrinkImage(file);
  if (blob.size > MAX_FILE_BYTES) throw new Error("10MB가 넘는 파일은 넣을 수 없습니다.");
  if ((await storedBytes()) + embeddedBytes(blob.size) > USAGE_LIMIT) {
    throw new Error(
      `저장 공간 ${formatBytes(USAGE_LIMIT)}를 모두 사용했습니다. 사진이나 파일을 지운 뒤 다시 시도해 주세요.`,
    );
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

export function DocEditor({ nodeId, handle, discard, onError, onSaved }: Props) {
  const [initial, setInitial] = useState<unknown[] | null | undefined>(undefined);

  useEffect(() => {
    let cancelled = false;
    loadDoc(nodeId)
      .then((doc) => {
        if (!cancelled) setInitial(doc ?? null);
      })
      .catch(() => onError("문서를 불러오지 못했습니다."));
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
      discard={discard}
      onError={onError}
      onSaved={onSaved}
    />
  );
}

interface LoadedProps extends Props {
  initial: unknown[] | null;
}

function LoadedEditor({ nodeId, initial, handle, discard, onError, onSaved }: LoadedProps) {
  const { targets } = useContext(NodeLinkContext);
  const errorRef = useRef(onError);
  errorRef.current = onError;
  const editor = useCreateBlockNote({
    schema: docSchema,
    initialContent: initial?.length
      ? (capHeadingLevels(initial) as PartialBlock<
          typeof docSchema.blockSchema,
          typeof docSchema.inlineContentSchema,
          typeof docSchema.styleSchema
        >[])
      : undefined,
    dictionary: {
      ...ko,
      placeholders: { ...ko.placeholders, default: "내용을 입력하거나 / 를 눌러 블록을 고르세요" },
      drag_handle: {
        ...ko.drag_handle,
        header_row_menuitem: "제목 행 (가로)",
        header_column_menuitem: "제목 열 (세로)",
      },
      // 색깔 메뉴의 첫 칸. 번역이 '자동'이라 헷갈려서 '기본'(텍스트는 검정, 배경은 없음)으로 부른다.
      color_picker: {
        ...ko.color_picker,
        colors: { ...ko.color_picker.colors, default: "기본" },
      },
    },
    // 넣지 못한 까닭을 알린다. 편집기는 실패를 따로 보여 주지 않는다.
    uploadFile: (file: File) =>
      readAsDataUrl(file).catch((e: Error) => {
        errorRef.current(e.message || "파일을 넣지 못했습니다.");
        throw e;
      }),
    // 표의 첫 행·첫 열을 제목 칸으로 켜고 끌 수 있게 한다. 끌기 아이콘 메뉴와 표 행·열 메뉴에 나온다.
    tables: { headers: true, splitCells: true },
  });
  const pending = useRef<unknown[] | null>(null);
  const timer = useRef<number | undefined>(undefined);
  installMergeFix(editor);
  const flushRef = useRef<() => void>(() => {});

  useEffect(() => {
    handle.current = editor;
    discard.current = () => {
      window.clearTimeout(timer.current);
      pending.current = null;
    };
    return () => {
      handle.current = null;
      discard.current = null;
    };
  }, [editor, handle, discard]);

  useEffect(() => {
    const flush = () => {
      window.clearTimeout(timer.current);
      const blocks = pending.current;
      if (!blocks) return;
      pending.current = null;
      saveDoc(nodeId, blocks)
        .then(() => onSaved(nodeId))
        .catch((e) => {
          reportError(e, "save doc");
          onError(SAVE_ERROR);
        });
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

  const startTextSelect = (e: ReactMouseEvent) => {
    // 본문 글자 칸에서 누를 때만. 끌기 아이콘 메뉴·도구 막대도 편집기 칸 안에 그려지는데,
    // 거기서 누를 때 켜면 메뉴를 감싼 칸이 마우스를 통과시켜 메뉴 항목 클릭이 사라진다.
    if (e.button !== 0 || !(e.target as Element).closest(".bn-editor")) return;
    document.body.classList.add("text-selecting");
    const done = () => {
      document.body.classList.remove("text-selecting");
      window.removeEventListener("mouseup", done);
    };
    window.addEventListener("mouseup", done);
  };

  return (
    // 글자를 끌어 고르는 동안에는 왼쪽 +·끌기 아이콘이 마우스를 가로채지 않게 한다.
    // 아이콘은 글자 영역 바깥에 그려져서, 그 위로 지나가면 브라우저가 윗줄까지 선택해 버린다.
    <div className="doc-editor" onMouseDown={startTextSelect}>
      <BlockNoteView
        editor={editor}
        sideMenu={false}
        slashMenu={false}
        formattingToolbar={false}
        theme="light"
        onChange={() => {
          pending.current = editor.document;
          window.clearTimeout(timer.current);
          timer.current = window.setTimeout(() => flushRef.current(), SAVE_DELAY);
        }}
      >
        {/* '@'를 치면 같은 주제의 다른 항목을 골라 링크로 넣는다. */}
        {/* 끌기 아이콘 메뉴: 색은 빼고, 표 제목 행·열과 삭제만 둔다. */}
        <SideMenuController sideMenu={DocSideMenu} />
        {/* 글자를 고르면 뜨는 도구 막대 */}
        <FormattingToolbarController />
        {/* / 메뉴. 기본은 제목 4가 '소제목' 묶음에 따로 있어서 제목 3 바로 아래로 옮긴다. */}
        <SuggestionMenuController
          triggerCharacter="/"
          getItems={async (query) => filterSuggestionItems(slashItems(editor), query)}
        />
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
        {/* '$' 수식 메뉴. 계산기처럼 쳐서(예: $b/a) Enter로 넣거나, 자주 쓰는 수식을 고른다. */}
        <SuggestionMenuController
          triggerCharacter="$"
          getItems={async (query) => mathMenuItems(editor, query)}
        />
      </BlockNoteView>
      <DocToc editor={editor} />
    </div>
  );
}

/** 끌기 아이콘을 눌렀을 때 나오는 메뉴: 전환, 색, (표면) 제목 행·열, 삭제 */
function DocDragHandleMenu() {
  const dict = useDictionary();
  return (
    <DragHandleMenu>
      <TurnIntoItem>전환</TurnIntoItem>
      <BlockColorsItem>{dict.drag_handle.colors_menuitem}</BlockColorsItem>
      {/* 표일 때만 보인다 */}
      <TableRowHeaderItem>{dict.drag_handle.header_row_menuitem}</TableRowHeaderItem>
      <TableColumnHeaderItem>{dict.drag_handle.header_column_menuitem}</TableColumnHeaderItem>
      <RemoveBlockItem>{dict.drag_handle.delete_menuitem}</RemoveBlockItem>
    </DragHandleMenu>
  );
}

/**
 * '전환' 하위 메뉴. 노션처럼 이 블록을 본문·제목·목록·인용 등 다른 글 블록으로 바꾼다.
 * 고를 수 있는 종류는 글자를 고르면 뜨는 도구 막대의 블록 종류 목록과 같다.
 * 글이 들어가지 않는 블록(표·이미지 등)에서는 보이지 않는다.
 */
function TurnIntoItem({ children }: { children: string }) {
  const Components = useComponentsContext()!;
  const editor = useBlockNoteEditor();
  const portalElement = usePortalElement();
  const block = useExtensionState(SideMenuExtension, { editor, selector: (s) => s?.block });
  const schema = editor.schema.blockSchema as Record<string, { content?: string } | undefined>;
  if (!block || schema[block.type]?.content !== "inline") return null;

  const items = blockTypeSelectItems(editor);
  return (
    <Components.Generic.Menu.Root position="right" sub portalElement={portalElement}>
      <Components.Generic.Menu.Trigger sub>
        <Components.Generic.Menu.Item className="bn-menu-item" subTrigger>
          {children}
        </Components.Generic.Menu.Item>
      </Components.Generic.Menu.Trigger>
      <Components.Generic.Menu.Dropdown sub className="bn-menu-dropdown bn-turn-into-dropdown">
        {items.map((item) => {
          const Icon = item.icon;
          const current =
            block.type === item.type &&
            Object.entries(item.props ?? {}).every(
              ([key, value]) => (block.props as Record<string, unknown>)[key] === value,
            );
          return (
            <Components.Generic.Menu.Item
              key={item.name}
              className="bn-menu-item"
              icon={<Icon size={16} />}
              checked={current}
              onClick={() =>
                editor.updateBlock(block, { type: item.type, props: item.props } as never)
              }
            >
              {item.name}
            </Components.Generic.Menu.Item>
          );
        })}
      </Components.Generic.Menu.Dropdown>
    </Components.Generic.Menu.Root>
  );
}

/**
 * 본문 왼쪽 +·끌기 아이콘. 편집기는 아이콘을 블록 위쪽 끝에 붙여서, 글자 크기와 위 여백이 다른
 * 제목·목록 등에서는 첫 줄과 어긋난다. 나타날 때마다 그 블록 첫 줄을 재서 세로 가운데에 맞춘다.
 */
function DocSideMenu(props: SideMenuProps) {
  const ref = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    // 편집기가 아이콘 자리를 정한 다음에 재야 해서 한 박자 늦춘다.
    const timer = window.setTimeout(() => alignToFirstLine(el), 0);
    return () => window.clearTimeout(timer);
  });

  return (
    <div ref={ref} className="doc-side-menu">
      <SideMenu {...props} dragHandleMenu={DocDragHandleMenu} />
    </div>
  );
}

function alignToFirstLine(el: HTMLElement) {
  const editor = el.closest(".bn-root")?.querySelector<HTMLElement>(".bn-editor");
  if (!editor) return;
  const previousTop = parseFloat(el.style.top) || 0;
  const previousLeft = parseFloat(el.style.left) || 0;
  const menu = el.getBoundingClientRect();
  // 편집기가 처음 놓은 자리(우리가 옮기기 전)
  const menuTop = menu.top - previousTop;
  const menuRight = menu.right - previousLeft;
  const textLeft =
    editor.getBoundingClientRect().left + parseFloat(getComputedStyle(editor).paddingLeft);
  // 편집기는 아이콘을 그 블록 바로 왼쪽에 붙이므로, 아이콘 오른쪽 바로 옆이 그 블록이다.
  const block = document
    .elementsFromPoint(menuRight + 8, menuTop + 4)
    .map((n) => n.closest<HTMLElement>(".bn-block-content"))
    .find((n): n is HTMLElement => n !== null);
  if (!block) return;
  const line = firstLine(block);
  const top = Math.round(line.top + line.height / 2 - (menuTop + menu.height / 2));
  // 들여쓴 블록이어도 아이콘은 늘 맨 바깥 블록 자리에 둔다. 들여쓴 만큼 왼쪽으로 되돌린다.
  const left = -Math.round(block.getBoundingClientRect().left - textLeft);
  if (top !== previousTop) el.style.top = `${top}px`;
  if (left !== previousLeft) el.style.left = `${left}px`;
}

/** 블록 첫 줄의 위치. 글자가 없으면 줄 높이로, 글이 없는 블록(이미지 등)은 위쪽 28px로 본다. */
function firstLine(block: HTMLElement): { top: number; height: number } {
  // 표는 위에 손잡이 자리가 비어 있어서, 블록 위쪽 대신 첫 행 가운데에 맞춘다.
  const row = block.querySelector<HTMLElement>("table tr");
  if (row) {
    const box = row.getBoundingClientRect();
    return { top: box.top, height: box.height };
  }
  const inline = block.querySelector<HTMLElement>(".bn-inline-content");
  if (inline) {
    const range = document.createRange();
    range.selectNodeContents(inline);
    const rect = Array.from(range.getClientRects()).find((r) => r.height > 0);
    if (rect) return { top: rect.top, height: rect.height };
    const box = inline.getBoundingClientRect();
    const lh = parseFloat(getComputedStyle(inline).lineHeight) || box.height;
    return { top: box.top, height: Math.min(lh, box.height) };
  }
  const box = block.getBoundingClientRect();
  return { top: box.top, height: Math.min(28, box.height) };
}

/**
 * '$' 수식 메뉴 항목.
 * - 뭔가 쳤으면 맨 위에 '수식 넣기': 계산기식 표기(b/a, x^2 …)를 LaTeX로 바꿔 넣는다.
 * - 아래에 자주 쓰는 수식(분수·제곱·루트…). 친 글자로 이름을 찾고, 고르면 넣고 바로 고치는 칸이 열린다.
 */
function mathMenuItems(
  editor: BlockNoteEditor<any, any, any>,
  query: string,
): DefaultReactSuggestionItem[] {
  const insert = (latex: string, openEditor: boolean) => {
    if (openEditor) openNextInsertedMath();
    editor.insertInlineContent([{ type: "math", props: { latex } }, " "]);
  };
  const templates = filterSuggestionItems(
    MATH_TEMPLATES.map((t) => ({
      title: t.name,
      subtext: t.label,
      aliases: t.aliases,
      group: "자주 쓰는 수식",
      onItemClick: () => insert(t.latex, true),
    })),
    query,
  );
  const typed = toLatex(query);
  if (!typed) return templates;
  const direct: DefaultReactSuggestionItem = {
    title: "수식 넣기",
    subtext: typed,
    group: "입력한 수식",
    onItemClick: () => insert(typed, false),
  };
  // '$분수'처럼 수식 이름을 쳤으면 그 수식을 먼저 보여 준다.
  return templates.length ? [...templates, direct] : [direct];
}

type SlashItem = DefaultReactSuggestionItem & { key?: string };

/** 기본 / 메뉴에서 제목 4를 제목 3 바로 다음, 같은 '제목' 묶음으로 옮긴다. */
function slashItems(editor: BlockNoteEditor<any, any, any>): DefaultReactSuggestionItem[] {
  const items = getDefaultReactSlashMenuItems(editor) as SlashItem[];
  const at = items.findIndex((i) => i.key === "heading_4");
  const h3 = items.find((i) => i.key === "heading_3");
  if (at < 0 || !h3) return items;
  const [h4] = items.splice(at, 1);
  items.splice(items.indexOf(h3) + 1, 0, { ...h4, group: h3.group });
  return items;
}
