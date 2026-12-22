// 서버에 남은 충돌 기록 가운데 지울 것을 고른다. 서버를 건드리지 않는 계산만 한다.
// 기준은 앱(src/data/cloud.ts)의 KEEP_HISTORY, KEEP_HISTORY_MS와 같아야 한다.

export const KEEP = 10;
export const KEEP_MS = 30 * 24 * 60 * 60 * 1000;

/** users/<uid>/history/<이름> 꼴인 경로만 다룬다. 지금 쓰는 노트(docs, meta)는 이 꼴이 아니다. */
const HISTORY_PATH = /^users\/([^/]+)\/history\/[^/]+$/;

/**
 * 계정마다 최근 것부터 세어, 30일이 지났거나 10개를 넘는 기록을 고른다.
 * 경로가 이전 기록이 아니거나 기록 시각이 없는 것은 지우지 않고 skipped에 넣는다.
 *
 * @param {{ path: string, at: unknown }[]} records
 * @param {number} now
 * @returns {{ expired: string[], kept: number, skipped: string[], accounts: number }}
 */
export function plan(records, now) {
  const byAccount = new Map();
  const skipped = [];
  for (const r of records) {
    const uid = HISTORY_PATH.exec(r.path)?.[1];
    if (!uid || typeof r.at !== "number" || !Number.isFinite(r.at)) {
      skipped.push(r.path);
      continue;
    }
    if (!byAccount.has(uid)) byAccount.set(uid, []);
    byAccount.get(uid).push(r);
  }
  const expired = [];
  let kept = 0;
  for (const list of byAccount.values()) {
    list.sort((a, b) => b.at - a.at);
    list.forEach((r, i) => {
      if (i >= KEEP || r.at < now - KEEP_MS) expired.push(r.path);
      else kept++;
    });
  }
  return { expired, kept, skipped, accounts: byAccount.size };
}
