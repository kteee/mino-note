import { useEffect, useMemo, useState, type RefObject } from "react";
import { outlineOrder, type Topic } from "../model/tree";
import { NodeLinkContext } from "./NodeLink";
import { DocProperties } from "./Status";
import type { WorkspaceActions } from "../data/useWorkspace";
import { DocEditor, type EditorHandle } from "./DocEditor";
import { useAutoHeight } from "./useAutoHeight";

interface Props {
  topic: Topic;
  /** 보여 줄 문서의 항목 */
  nodeId: string;
  /** 문서 안에서 다른 항목으로 가는 링크를 눌렀을 때 */
  onGoTo: (id: string) => void;
  actions: WorkspaceActions;
  onError: (message: string) => void;
  /** 새 주제를 만들었을 때처럼 이 항목의 제목을 바로 고치기 시작할 항목 */
  /** 속성 칸을 펼칠지(문서 위 '속성' 버튼) */
  propsOpen: boolean;
  onToggleProps: () => void;
  /** 문서 맨 아래 하위 항목 목록을 보일지 */
  childrenOpen: boolean;
  onToggleChildren: () => void;
  /** 바깥(⋯ 메뉴의 HTML로 저장)에서도 편집기를 쓸 수 있게 받는다. */
  handle: EditorHandle;
  discard: RefObject<(() => void) | null>;
  /** 바뀌면 본문을 저장소에서 다시 읽는다(문서를 지우거나 되살렸을 때). */
  revision: number;
  editTitleId?: string | null;
  onTitleEditStarted?: () => void;
}

export function DocPane({
  topic,
  nodeId,
  onGoTo,
  actions,
  onError,
  propsOpen,
  onToggleProps,
  childrenOpen,
  onToggleChildren,
  handle,
  discard,
  revision,
  editTitleId,
  onTitleEditStarted,
}: Props) {
  const node = topic.nodes[nodeId];

  const links = useMemo(
    () => ({
      titleOf: (id: string) => topic.nodes[id]?.title ?? null,
      open: onGoTo,
      targets: outlineOrder(topic)
        .filter((id) => id !== node.id)
        .map((id) => {
          const parent = topic.nodes[id].parent;
          return {
            id,
            title: topic.nodes[id].title || "제목 없음",
            parentTitle: parent ? topic.nodes[parent].title || "제목 없음" : undefined,
          };
        }),
    }),
    [topic, onGoTo, node.id],
  );

  return (
    <div className="doc-pane">
      <div className="doc-column">
        {/* 노션처럼 제목 위에 '속성 보기'를 두고, 제목 근처에 마우스를 올릴 때만 보인다. */}
        <div className="doc-head">
          <div className="doc-props-bar">
            <button className="doc-props-toggle" onClick={onToggleProps}>
              {propsOpen ? "속성 숨기기" : "속성 보기"}
            </button>
            {node.children.length > 0 && (
              <button className="doc-props-toggle" onClick={onToggleChildren}>
                {childrenOpen ? "하위 항목 숨기기" : "하위 항목 보기"}
              </button>
            )}
          </div>
          <DocTitle
            key={`title:${node.id}`}
            value={node.title}
            onChange={(title) => actions.renameLive(node.id, title)}
            onEnter={() => handle.current?.focus()}
            startEditing={editTitleId === node.id}
            onEditStarted={onTitleEditStarted}
          />
        </div>
        <DocProperties
          key={`props:${node.id}`}
          open={propsOpen}
          status={node.status}
          priority={node.priority}
          createdAt={node.createdAt}
          updatedAt={node.updatedAt}
          onChange={(status) => actions.setStatus(node.id, status)}
          onPriorityChange={(priority) => actions.setPriority(node.id, priority)}
        />
        <NodeLinkContext.Provider value={links}>
          <DocEditor
            key={`${node.id}:${revision}`}
            nodeId={node.id}
            handle={handle}
            discard={discard}
            onError={onError}
            onSaved={actions.touch}
          />
        </NodeLinkContext.Provider>
        {childrenOpen && node.children.length > 0 && (
          <nav className="doc-children" aria-label="하위 항목">
            <div className="doc-children-title">하위 항목</div>
            {node.children.map((id) => (
              <button key={id} className="doc-child" onClick={() => onGoTo(id)}>
                <span className="doc-child-arrow">›</span>
                <span className={topic.nodes[id].title ? "" : "untitled"}>
                  {topic.nodes[id].title || "제목 없음"}
                </span>
              </button>
            ))}
          </nav>
        )}
      </div>
    </div>
  );
}

interface TitleProps {
  value: string;
  onChange: (title: string) => void;
  onEnter: () => void;
}

/** 평소엔 한 줄로 줄여 보여주고, 고칠 때만 전체를 펼친다. */
function DocTitle({
  startEditing,
  onEditStarted,
  ...props
}: TitleProps & { startEditing?: boolean; onEditStarted?: () => void }) {
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    if (!startEditing) return;
    setEditing(true);
    onEditStarted?.();
  }, [startEditing, onEditStarted]);

  if (editing) return <TitleInput {...props} onDone={() => setEditing(false)} />;
  return (
    <div
      className={`doc-title doc-title-view ${props.value ? "" : "empty"}`}
      tabIndex={0}
      onFocus={() => setEditing(true)}
    >
      {props.value || "제목 없음"}
    </div>
  );
}

function TitleInput({ value, onChange, onEnter, onDone }: TitleProps & { onDone: () => void }) {
  const ref = useAutoHeight(value);

  useEffect(() => {
    const el = ref.current;
    el?.focus({ preventScroll: true });
    el?.setSelectionRange(el.value.length, el.value.length);
  }, [ref]);

  return (
    <textarea
      ref={ref}
      className="doc-title"
      rows={1}
      value={value}
      placeholder="제목 없음"
      onChange={(e) => onChange(e.target.value)}
      onBlur={onDone}
      onKeyDown={(e) => {
        if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
          e.preventDefault();
          onEnter();
        }
      }}
    />
  );
}
