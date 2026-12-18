import { describe, expect, it } from "vitest";
import { embeddedBytes, formatBytes, jsonBytes } from "./usage";

describe("사용량", () => {
  it("크기를 읽기 쉽게 쓴다", () => {
    expect(formatBytes(0)).toBe("1KB");
    expect(formatBytes(300 * 1024)).toBe("300KB");
    expect(formatBytes(3.24 * 1024 * 1024)).toBe("3.2MB");
    expect(formatBytes(30 * 1024 * 1024)).toBe("30MB");
  });

  it("한글은 한 글자에 3바이트로 센다", () => {
    expect(jsonBytes("가")).toBe(5);
    expect(jsonBytes("a")).toBe(3);
  });

  it("파일은 base64로 들어가서 4/3배가 된다", () => {
    expect(embeddedBytes(3)).toBe(4);
    expect(embeddedBytes(300)).toBe(400);
  });
});
