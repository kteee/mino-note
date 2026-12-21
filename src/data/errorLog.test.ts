import { expect, it } from "vitest";
import { scrub } from "./errorLog";

it("오류 문구의 이메일과 주소 뒷부분을 가리고, 길면 자른다", () => {
  expect(scrub("mino@example.com 계정을 찾지 못함")).toBe("[이메일] 계정을 찾지 못함");
  expect(scrub("Failed https://a.test/x?token=abc#doc 요청")).toBe("Failed https://a.test/x 요청");
  expect(scrub("가".repeat(500))).toHaveLength(300);
});
