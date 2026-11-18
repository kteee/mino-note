import { describe, expect, it } from "vitest";
import { toLatex } from "./mathInput";

describe("쉬운 수식 입력", () => {
  it("나누기를 분수로 바꾼다", () => {
    expect(toLatex("b/a")).toBe("\\frac{b}{a}");
    expect(toLatex("(a+b)/2")).toBe("\\frac{a+b}{2}");
    expect(toLatex("x = b/a + 1")).toBe("x = \\frac{b}{a} + 1");
  });

  it("한글은 글자로 감싸고, 띄어쓴 한글도 분자·분모 한 덩어리로 본다", () => {
    expect(toLatex("작업 수/시간")).toBe("\\frac{\\text{작업 수}}{\\text{시간}}");
    expect(toLatex("처리량 = 작업수/시간")).toBe("\\text{처리량} = \\frac{\\text{작업수}}{\\text{시간}}");
  });

  it("제곱·루트·기호를 바꾼다", () => {
    expect(toLatex("x^2")).toBe("x^2");
    expect(toLatex("2^10")).toBe("2^{10}");
    expect(toLatex("sqrt(x)")).toBe("\\sqrt{x}");
    expect(toLatex("a*b")).toBe("a\\times b");
    expect(toLatex("a <= b")).toBe("a \\le b");
    expect(toLatex("a != b")).toBe("a \\ne b");
  });

  it("이미 LaTeX면 그대로 두고, 섞어 써도 바꿀 부분만 바꾼다", () => {
    expect(toLatex("\\frac{b}{a}")).toBe("\\frac{b}{a}");
    expect(toLatex("\\sum_{i=1}^{n} x_i")).toBe("\\sum_{i=1}^{n} x_i");
    expect(toLatex("\\text{작업 수}/2")).toBe("\\frac{\\text{작업 수}}{2}");
    expect(toLatex("\\sqrt{x}/2")).toBe("\\frac{\\sqrt{x}}{2}");
    expect(toLatex("  ")).toBe("");
  });
});
