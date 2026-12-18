import type { NodePriority, NodeStatus, Side, Topic, TreeNode } from "./tree";
import { createTopic } from "./tree";
import type { Workspace } from "./workspace";

/** 처음 시작할 때 넣어 주는 노트 묶음 */
export interface Notes {
  workspace: Workspace;
  docs: Record<string, unknown[]>;
  /** 처음 열 때 마인드맵 옆에 펼쳐 둘 문서의 항목 id */
  introId?: string;
}

interface Item {
  title: string;
  side?: Side;
  status?: NodeStatus;
  priority?: NodePriority;
  doc?: unknown[];
  items?: (Item | string)[];
}

const text = (value: string) => [{ type: "text", text: value, styles: {} }];
const p = (value: string) => ({ type: "paragraph", content: text(value) });
const h = (value: string) => ({ type: "heading", props: { level: 3 }, content: text(value) });
const li = (value: string) => ({ type: "bulletListItem", content: text(value) });
const photo = (file: string) => ({
  type: "image",
  props: { url: `${import.meta.env.BASE_URL}guide/${file}`, name: file, previewWidth: 640 },
});
const table = (...rows: string[][]) => ({
  type: "table",
  content: {
    type: "tableContent",
    headerRows: 1,
    rows: rows.map((cells) => ({
      cells: cells.map((value) => ({ type: "tableCell", content: text(value) })),
    })),
  },
});
export const GUIDE_TITLE = "MiNo 사용법";
const INTRO_TITLE = "MiNo 소개";

/** 사용법 마인드맵. 항목마다 문서를 두어 마인드맵과 문서가 어떻게 이어지는지 바로 보여 준다. */
const GUIDE: Item = {
  title: GUIDE_TITLE,
  items: [
    {
      title: INTRO_TITLE,
      doc: [
        p(
          "MiNo는 마인드맵과 문서를 결합한 노트 서비스입니다. 생각을 자유롭게 펼치고, 정보를 체계적으로 정리하며, 필요한 내용을 문서로 기록할 수 있습니다.",
        ),
        h("구성"),
        li("마인드맵: 생각과 정보를 계층 구조로 펼칩니다."),
        li("문서: 마인드맵 항목마다 문서를 작성하거나, 독립된 문서를 만들 수 있습니다."),
        li("그룹: 마인드맵과 문서를 그룹으로 묶어 관리합니다."),
        h("시작하기"),
        p("좌측 상단의 아이콘을 클릭하여 새로운 마인드맵 또는 문서를 만들 수 있습니다."),
        photo("start.webp"),
        p("마인드맵에서 항목 옆의 문서 아이콘을 클릭하면 다른 안내 문서를 볼 수 있습니다."),
      ],
    },
    {
      title: "마인드맵 사용법",
      doc: [
        photo("mindmap.webp"),
        li("항목을 선택한 후 + 버튼을 클릭하면 하위 항목이 추가됩니다."),
        li("항목을 드래그하여 위치를 변경할 수 있습니다."),
        li("항목을 우클릭하면 문서 생성, 속성 설정, 색상 변경 등의 기능을 이용할 수 있습니다."),
        photo("menu.webp"),
        li("우측 상단의 버튼을 클릭하면 마인드맵 형태와 목록 형태로 전환하여 볼 수 있습니다."),
        photo("list.webp"),
      ],
    },
    {
      title: "문서 사용법",
      doc: [
        p("문서는 독립적으로 만들거나 마인드맵 항목에 연결하여 만들 수 있습니다."),
        li(
          "마인드맵에서 문서 만들기: 항목을 우클릭한 후 '문서 만들기'를 클릭하면 해당 항목에 연결된 문서가 생성됩니다.",
        ),
        photo("nodedoc.webp"),
        li("문서 열기: 항목 제목 옆의 문서 아이콘을 클릭하면 오른쪽에 문서가 열립니다."),
        photo("document.webp"),
        li("문서 본문에서 /를 입력하면 제목, 표, 체크리스트 등을 추가할 수 있습니다."),
      ],
    },
    {
      title: "활용 예시",
      doc: [
        h("아이디어 펼치기"),
        p(
          "떠오르는 생각을 마인드맵에 먼저 펼치고, 구체화가 필요한 항목에는 문서를 만들어 내용을 정리합니다.",
        ),
        photo("example-idea.webp"),
        h("정보 정리하기"),
        p(
          "학습한 내용이나 업무 지식을 주제별 계층 구조로 정리하고, 항목마다 상세 설명을 문서로 기록합니다.",
        ),
        photo("example-network.webp"),
        h("계획 세우기"),
        p(
          "프로젝트나 여행 계획을 단계별로 나누고, 항목에 진행 상태와 중요 표시를 설정하여 관리합니다.",
        ),
        photo("example-project.webp"),
        p("항목에 문서를 연결하면 일정, 예산 등의 상세 내용을 함께 관리할 수 있습니다."),
        photo("example-trip.webp"),
      ],
    },
    {
      title: "브라우저에서 노트 가져오기",
      doc: [
        p("로그인 전에 브라우저에서 작성한 노트를 로그인한 계정으로 가져옵니다."),
        h("가져오는 방법"),
        li("로그인한 후 사이드바 하단의 계정 버튼을 클릭합니다."),
        li("'데이터 관리'에서 '브라우저에서 노트 가져오기'를 클릭합니다."),
        photo("data-import.webp"),
        li("노트의 내용을 미리 확인하고, 가져올 노트를 선택한 후 '가져오기'를 클릭합니다."),
        photo("data-import-pick.webp"),
        h("참고 사항"),
        li("로그인 전에 작성한 노트는 로그인해도 계정으로 자동 이동되지 않습니다."),
        li("선택하지 않은 노트는 브라우저에 그대로 남으며, 나중에 다시 가져올 수 있습니다."),
        li("수정하지 않은 사용법과 내용이 없는 노트는 목록에 표시되지 않습니다."),
      ],
    },
    {
      title: "백업 내보내기·가져오기",
      doc: [
        p(
          "전체 마인드맵과 문서를 파일로 저장하고 다시 불러옵니다. 로그인 여부와 관계없이 이용할 수 있습니다.",
        ),
        h("백업 내보내기"),
        li("사이드바 하단의 계정 버튼을 클릭합니다."),
        li("'데이터 관리'에서 '백업 내보내기'를 클릭하면 백업 파일(.json)이 다운로드됩니다."),
        photo("data-backup.webp"),
        li(
          "로그인 없이 이용하는 경우 브라우저 데이터 삭제에 대비하여 주기적으로 백업하는 것을 권장합니다.",
        ),
        h("백업 가져오기"),
        li("'데이터 관리'에서 '백업 가져오기'를 클릭한 후 백업 파일을 선택합니다."),
        li("현재 없는 노트만 추가되며, 기존 노트는 변경되거나 삭제되지 않습니다."),
        li("저장 공간이 부족한 경우에는 가져올 수 없습니다."),
        li("다른 브라우저나 기기로 노트를 옮길 때에도 이용할 수 있습니다."),
      ],
    },
    {
      title: "단축키",
      doc: [
        h("공통"),
        table(["단축키", "기능"], ["Ctrl + K", "검색"]),
        h("마인드맵"),
        p("항목을 선택한 상태에서 사용합니다."),
        table(
          ["단축키", "기능"],
          ["Tab", "하위 항목 추가"],
          ["Enter", "같은 단계에 항목 추가"],
          ["F2", "항목 이름 수정"],
          ["Space", "하위 항목 접기·펼치기"],
          ["Delete", "항목 삭제"],
          ["방향키", "항목 간 이동"],
          ["Ctrl + Z", "되돌리기"],
          ["Ctrl + 마우스 휠", "확대·축소"],
        ),
        h("항목 이름 입력 중"),
        table(
          ["단축키", "기능"],
          ["Enter", "입력 완료"],
          ["Tab", "입력 완료 후 하위 항목 추가"],
          ["Shift + Enter", "줄 바꿈"],
          ["Esc", "입력 취소"],
        ),
        h("문서"),
        table(
          ["단축키", "기능"],
          ["/", "제목, 표, 체크리스트 등 추가"],
          ["Ctrl + B", "굵게"],
          ["Ctrl + I", "기울임"],
          ["Ctrl + U", "밑줄"],
          ["Ctrl + Z", "실행 취소"],
        ),
        p("Mac에서는 Ctrl 대신 Cmd를 사용합니다."),
      ],
    },
  ],
};

/** 항목 목록으로 마인드맵을 만들고 문서를 docs에 담는다. 부를 때마다 id를 새로 붙인다. */
function build(item: Item, docs: Notes["docs"]): Topic {
  const now = Date.now();
  const topic = createTopic(item.title, "mindmap");
  const add = (parent: string, child: Item | string) => {
    const { title, side, status, priority, doc, items }: Item =
      typeof child === "string" ? { title: child } : child;
    const id = crypto.randomUUID();
    const node: TreeNode = { id, title, parent, children: [], createdAt: now };
    if (parent === topic.rootId) node.side = side ?? "right";
    if (status) node.status = status;
    if (priority) node.priority = priority;
    if (doc) {
      node.doc = true;
      docs[id] = doc;
    }
    topic.nodes[id] = node;
    topic.nodes[parent].children.push(id);
    items?.forEach((next) => add(id, next));
  };
  item.items?.forEach((child) => add(topic.rootId, child));
  return topic;
}

/**
 * 처음 시작할 때 넣어 주는 사용법 마인드맵 하나. 로그인하지 않은 방문자와 새로 가입한 계정이
 * 같은 것으로 시작하고, 소개 문서를 펼쳐 둘 수 있게 그 항목을 알려 준다.
 */
export function createGuide(): Notes {
  const docs: Notes["docs"] = {};
  const built = build(GUIDE, docs);
  const introId = Object.values(built.nodes).find((n) => n.title === INTRO_TITLE)?.id;
  const guide = introId ? { ...built, selectedId: introId } : built;
  return {
    workspace: { topics: [guide], groups: [], activeId: guide.id, docsMarked: true },
    docs,
    introId,
  };
}

/** 로그인하지 않은 방문자의 브라우저에 처음 채우는 노트 */
export const createSample = createGuide;
