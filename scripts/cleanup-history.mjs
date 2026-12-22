// 운영자용: 모든 계정에서 보관 기한이 지난 충돌 기록을 지운다.
// 앱은 이용자가 접속할 때만 정리하므로, 오래 접속하지 않는 계정의 기록은 이 스크립트가 지운다.
//
//   node scripts/cleanup-history.mjs           지울 대상만 보여 준다(아무것도 지우지 않는다)
//   node scripts/cleanup-history.mjs --apply   실제로 지운다
//
// 관리자 키는 둘 중 하나로 준다. 키 파일은 저장소에 올리지 않는다(*.local 은 .gitignore 에 있다).
//   FIREBASE_SERVICE_ACCOUNT   키 JSON 내용 전체(GitHub Actions 비밀 값)
//   service-account.local.json 이 폴더에 둔 키 파일(내 컴퓨터에서 돌릴 때)
//
// 지키는 것:
//   - users/<uid>/history/<이름> 과 그 아래만 지운다. 지금 쓰는 노트(docs, meta)는 건드리지 않는다.
//   - 기록 시각(at)만 읽는다. 노트 내용은 읽지 않는다.
//   - 한 번에 MAX_DELETE 개까지만 지운다. 그보다 많으면 버그일 수 있으니 멈춘다.
//   - 지우다 실패한 것은 남겨 두고 끝에 알린다. 다시 돌리면 남은 것부터 지운다.
import { existsSync, readFileSync } from "node:fs";
import { cert, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { plan } from "./cleanupPlan.mjs";

const PROJECT = "treelog-369a6";
const MAX_DELETE = 500;
const KEY_FILE = new URL("../service-account.local.json", import.meta.url);

const apply = process.argv.includes("--apply");

function credentials() {
  const fromEnv = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (fromEnv) return JSON.parse(fromEnv);
  if (existsSync(KEY_FILE)) return JSON.parse(readFileSync(KEY_FILE, "utf8"));
  throw new Error(
    "관리자 키가 없습니다. FIREBASE_SERVICE_ACCOUNT 를 주거나 service-account.local.json 을 두세요.",
  );
}

const key = credentials();
if (key.project_id !== PROJECT) {
  throw new Error(`이 키는 ${PROJECT} 프로젝트의 키가 아닙니다.`);
}
initializeApp({ credential: cert(key), projectId: PROJECT });
const db = getFirestore();

// 계정 문서(users/<uid>)에는 필드가 없어 목록으로 읽히지 않으므로, history 컬렉션을 통째로 찾는다.
// select("at")로 기록 시각만 받아서 노트 내용은 내려받지 않는다.
const found = await db.collectionGroup("history").select("at").get();
const records = found.docs.map((d) => ({ path: d.ref.path, at: d.get("at") }));
const { expired, kept, skipped, accounts } = plan(records, Date.now());

console.log(`계정 ${accounts}개, 이전 기록 ${records.length}개를 확인했습니다.`);
console.log(`보관 ${kept}개, 삭제 대상 ${expired.length}개, 건너뜀 ${skipped.length}개`);
for (const path of skipped)
  console.log(`  건너뜀(이전 기록 경로가 아니거나 시각 없음): ${mask(path)}`);
for (const path of expired) console.log(`  삭제 대상: ${mask(path)}`);

if (!apply) {
  console.log("확인만 했습니다. 실제로 지우려면 --apply 를 붙이세요.");
  process.exit(0);
}
if (expired.length > MAX_DELETE) {
  throw new Error(`삭제 대상이 ${MAX_DELETE}개를 넘습니다. 확인한 뒤 나눠서 지우세요.`);
}

let done = 0;
const failed = [];
for (const path of expired) {
  try {
    // 기록 문서와 그 아래 docs, parts 까지 지운다.
    await db.recursiveDelete(db.doc(path));
    done++;
  } catch (e) {
    failed.push(path);
    console.error(`  실패: ${mask(path)} (${e instanceof Error ? e.message : e})`);
  }
}
console.log(`삭제 ${done}개, 실패 ${failed.length}개`);
if (failed.length) process.exit(1);

/** 기록에 계정 id 전체가 남지 않게 앞 6자만 적는다. */
function mask(path) {
  return path.replace(/^users\/([^/]{6})[^/]*/, "users/$1…");
}
