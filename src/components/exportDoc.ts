import type { BlockNoteEditor } from "@blocknote/core";

/** 파일 이름에 못 쓰는 글자를 빼고, 비었으면 '제목 없음' */
function fileName(title: string): string {
  const clean = title.replace(/[\\/:*?"<>|\n\r\t]+/g, " ").trim().slice(0, 80);
  return clean || "제목 없음";
}

/**
 * 브라우저 인쇄 창을 연다. 인쇄 창에서 'PDF로 저장'을 고르면 PDF가 된다.
 * 인쇄 화면에는 문서 제목과 본문만 나온다(styles.css의 @media print).
 * PDF 파일 이름이 문서 제목이 되도록 인쇄하는 동안만 창 제목을 바꾼다.
 */
export function printDoc(title: string) {
  const before = document.title;
  document.title = fileName(title);
  const restore = () => {
    document.title = before;
    window.removeEventListener("afterprint", restore);
  };
  window.addEventListener("afterprint", restore);
  window.print();
}

const KATEX_CSS = "https://cdn.jsdelivr.net/npm/katex@0.16.47/dist/katex.min.css";

/** 따로 연 HTML 파일에서도 앱에서 보던 모양에 가깝게 보이도록 하는 최소한의 꾸밈 */
const PAGE_CSS = `
body { margin: 0; background: #fff; color: #2b2f36; font-family: "Noto Sans KR", "Malgun Gothic", sans-serif; font-size: 16px; line-height: 1.6; }
main { max-width: 760px; margin: 0 auto; padding: 56px 24px 96px; }
h1.doc-title { font-size: 32px; line-height: 1.3; margin: 0 0 24px; }
h2 { font-size: 24px; } h3 { font-size: 20px; } h4 { font-size: 17px; }
p { margin: 4px 0; }
blockquote { margin: 8px 0; padding: 0 0 0 14px; border-left: 3px solid #c9ccd2; }
pre { background: #f5f6f8; padding: 12px 14px; border-radius: 6px; overflow-x: auto; font-size: 14px; }
code { font-family: Consolas, "D2Coding", monospace; }
ul, ol { padding-left: 24px; margin: 4px 0; }
li[data-checked] { list-style: none; display: flex; gap: 8px; align-items: baseline; margin-left: -22px; }
li[data-checked="true"] p { text-decoration: line-through; color: #a3a8b2; }
table { border-collapse: collapse; margin: 8px 0; font-size: 15px; }
th, td { border: 1px solid #dfe1e5; padding: 6px 10px; min-width: 80px; vertical-align: top; }
th { background: #eef0f3; font-weight: 600; text-align: left; }
td p, th p { margin: 0; }
img { max-width: 100%; }
.node-link { color: #4f5bd5; }
@media print { main { padding: 0; } }
`;

function escapeHtml(text: string): string {
  return text.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
}

/**
 * 문서를 HTML 파일 하나로 내려받는다. 앱 없이 브라우저로 열어 볼 수 있고, 수식 모양은 KaTeX 글꼴을 인터넷에서 받아 그린다.
 * titleOf: 다른 항목 링크(@항목)를 지금 제목으로 바꿔 넣는 데 쓴다.
 */
export async function saveDocHtml(
  editor: BlockNoteEditor<any, any, any>,
  title: string,
  titleOf: (id: string) => string | null,
) {
  const body = await editor.blocksToHTMLLossy(editor.document);
  const box = document.createElement("div");
  box.innerHTML = body;
  // 편집용 안내 문구(눌러서 수식 고치기 등)와 편집 표시는 뺀다.
  box.querySelectorAll("[title]").forEach((el) => el.removeAttribute("title"));
  box.querySelectorAll("[data-editable]").forEach((el) => el.removeAttribute("data-editable"));
  // 사용법 사진처럼 이 사이트 안에 있는 사진은 파일에서도 보이게 전체 주소로 바꾼다.
  box.querySelectorAll("img").forEach((img) => img.setAttribute("src", img.src));
  box.querySelectorAll<HTMLElement>('[data-inline-content-type="nodeLink"]').forEach((el) => {
    const id = el.getAttribute("data-node-id") ?? "";
    const name = titleOf(id);
    el.textContent = `@${name === null ? "지워진 항목" : name || "제목 없음"}`;
    el.className = "node-link";
  });

  const shown = title.trim() || "제목 없음";
  const html = `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(shown)}</title>
<link rel="stylesheet" href="${KATEX_CSS}">
<style>${PAGE_CSS}</style>
</head>
<body>
<main>
<h1 class="doc-title">${escapeHtml(shown)}</h1>
${box.innerHTML}
</main>
</body>
</html>
`;
  const url = URL.createObjectURL(new Blob([html], { type: "text/html;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `${fileName(title)}.html`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
