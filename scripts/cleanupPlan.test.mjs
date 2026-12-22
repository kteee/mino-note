import { expect, it } from "vitest";
import { KEEP, KEEP_MS, plan } from "./cleanupPlan.mjs";

const now = 1_800_000_000_000;
const day = 24 * 60 * 60 * 1000;
const rec = (uid, name, daysAgo) => ({
  path: `users/${uid}/history/${name}`,
  at: now - daysAgo * day,
});

it("30일이 지난 기록만 고르고, 계정끼리는 섞지 않는다", () => {
  const found = plan([rec("a", "old", 31), rec("a", "new", 29), rec("b", "new", 1)], now);
  expect(found.expired).toEqual(["users/a/history/old"]);
  expect(found.kept).toBe(2);
  expect(found.accounts).toBe(2);
});

it("한 계정에 10개를 넘으면 오래된 것부터 고른다", () => {
  const records = Array.from({ length: KEEP + 2 }, (_, i) => rec("a", `r${i}`, i));
  const found = plan(records, now);
  expect(found.expired).toEqual([`users/a/history/r${KEEP}`, `users/a/history/r${KEEP + 1}`]);
});

it("이전 기록이 아닌 경로와 시각이 없는 기록은 지우지 않는다", () => {
  const found = plan(
    [
      { path: "users/a/docs/x", at: 0 },
      { path: "users/a/history/h/docs/x", at: 0 },
      { path: "users/a/history/no-time", at: undefined },
      { path: "other/a/history/h", at: 0 },
    ],
    now,
  );
  expect(found.expired).toEqual([]);
  expect(found.skipped).toHaveLength(4);
});

it("기준은 앱과 같은 10개, 30일이다", () => {
  expect(KEEP).toBe(10);
  expect(KEEP_MS).toBe(30 * day);
});
