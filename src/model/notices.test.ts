import { beforeEach, describe, expect, it, vi } from "vitest";
import { markNoticesSeen, unseenNotices, type Notice } from "./notices";

const notice = (id: string, popupUntil?: string): Notice => ({
  id,
  date: "2026-12-18",
  title: id,
  body: null,
  popupUntil,
});

describe("공지 창", () => {
  beforeEach(() => {
    const saved = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => saved.get(key) ?? null,
      setItem: (key: string, value: string) => void saved.set(key, value),
    });
  });

  it("띄울 기간이 남은 공지만 고른다", () => {
    const list = [notice("a", "2026-12-25"), notice("b", "2026-12-17"), notice("c")];
    expect(unseenNotices(new Date(2026, 11, 18), list).map((n) => n.id)).toEqual(["a"]);
    expect(unseenNotices(new Date(2026, 11, 25), list).map((n) => n.id)).toEqual(["a"]);
    expect(unseenNotices(new Date(2026, 11, 26), list)).toEqual([]);
  });

  it("확인한 공지는 다시 띄우지 않고, 새 공지는 띄운다", () => {
    const first = [notice("a", "2026-12-25")];
    markNoticesSeen(first);
    expect(unseenNotices(new Date(2026, 11, 18), first)).toEqual([]);
    const next = [notice("b", "2026-12-30"), ...first];
    expect(unseenNotices(new Date(2026, 11, 18), next).map((n) => n.id)).toEqual(["b"]);
  });
});
