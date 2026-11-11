import { describe, expect, it } from "vitest";
import { dailyFileName } from "./autoBackup";

describe("자동 백업", () => {
  it("날짜별 파일 이름은 하루에 하나다", () => {
    expect(dailyFileName(new Date(2026, 10, 1, 23, 59))).toBe("treelog-backup-2026-11-01.json");
    expect(dailyFileName(new Date(2026, 0, 9))).toBe("treelog-backup-2026-01-09.json");
  });
});
