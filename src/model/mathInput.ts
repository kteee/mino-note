/**
 * 수식을 LaTeX 없이 계산기처럼 쓸 수 있게, 흔한 표기를 LaTeX로 바꾼다.
 *   b/a → \frac{b}{a},  (a+b)/2 → \frac{a+b}{2},  x^10 → x^{10},  sqrt(x) → \sqrt{x}
 *   * → ×,  <= → ≤,  >= → ≥,  != → ≠,  한글 → \text{한글}
 * LaTeX와 섞어 써도 된다(이미 LaTeX인 부분은 건드리지 않는다).
 */
export function toLatex(input: string): string {
  const text = input.trim();
  if (!text) return text;

  // \text{...} 안은 이미 글자라서 그대로 두고, 그 바깥만 바꾼다.
  let s = text
    .split(/(\\text\{[^}]*\})/)
    .map((part) => {
      if (part.startsWith("\\text{")) return part;
      let p = part;
      // 한글 낱말(띄어쓰기 포함)은 글자로 보여야 띄어쓰기가 살아 있다.
      p = p.replace(/[가-힣]+(?:\s+[가-힣]+)*/g, (word) => `\\text{${word}}`);
      p = p.replace(/sqrt\(([^()]*)\)/g, "\\sqrt{$1}");
      p = p.replace(/<=/g, "\\le ").replace(/>=/g, "\\ge ").replace(/!=/g, "\\ne ");
      p = p.replace(/\*/g, "\\times ");
      p = p.replace(/\^(\w{2,})/g, "^{$1}").replace(/_(\w{2,})/g, "_{$1}");
      return p;
    })
    .join("");

  // 분수: 나누기 양쪽의 한 덩어리(괄호 묶음, \text{..}, 또는 띄어쓰기·연산자 없는 글자들)를 분자·분모로 삼는다.
  const operand = String.raw`(\([^()]*\)|\\text\{[^}]*\}|[^\s=+\-/(),<>]+)`;
  const division = new RegExp(`${operand}\\s*/\\s*${operand}`);
  const unwrap = (part: string) => (part.startsWith("(") && part.endsWith(")") ? part.slice(1, -1) : part);
  for (let i = 0; i < 20 && division.test(s); i++) {
    s = s.replace(division, (_, top: string, bottom: string) => `\\frac{${unwrap(top)}}{${unwrap(bottom)}}`);
  }
  return s.replace(/\s+/g, " ").trim();
}

/** 수식 메뉴와 고치기 칸에서 바로 고를 수 있는 자주 쓰는 수식 */
export interface MathTemplate {
  name: string;
  /** 메뉴와 버튼에 보일 짧은 모양 */
  label: string;
  /** 메뉴에서 찾을 때 쓰는 다른 이름 */
  aliases: string[];
  /** 넣을 LaTeX. 고치기 칸에서는 글자 사이에 끼워 넣는다. */
  latex: string;
}

export const MATH_TEMPLATES: MathTemplate[] = [
  { name: "분수", label: "a/b", aliases: ["나누기", "fraction", "frac"], latex: "\\frac{a}{b}" },
  { name: "제곱", label: "x²", aliases: ["거듭제곱", "지수", "power"], latex: "x^{2}" },
  { name: "아래 첨자", label: "xᵢ", aliases: ["첨자", "subscript"], latex: "x_{i}" },
  { name: "루트", label: "√x", aliases: ["제곱근", "sqrt"], latex: "\\sqrt{x}" },
  { name: "곱하기", label: "×", aliases: ["times", "×"], latex: "\\times" },
  { name: "나누기 기호", label: "÷", aliases: ["div", "÷"], latex: "\\div" },
  { name: "같지 않음", label: "≠", aliases: ["ne", "≠"], latex: "\\ne" },
  { name: "이하", label: "≤", aliases: ["le", "≤"], latex: "\\le" },
  { name: "이상", label: "≥", aliases: ["ge", "≥"], latex: "\\ge" },
  { name: "합", label: "∑", aliases: ["시그마", "sum", "∑"], latex: "\\sum_{i=1}^{n} x_i" },
  { name: "평균", label: "x̄", aliases: ["바", "bar"], latex: "\\bar{x}" },
  { name: "로그", label: "log", aliases: ["log"], latex: "\\log_{2} n" },
];
