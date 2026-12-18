import { TERMS_VERSION } from "../config";
import * as cloud from "./cloud";

/** 이 브라우저에서 동의를 확인한 계정과 약관 버전. 열 때마다 서버에 묻지 않으려고 둔다. */
const AGREED_KEY = "logic-note:agreed";
const mark = (account: string) => `${TERMS_VERSION}:${account}`;

/** ok: 이미 동의함, join: 처음 가입하는 계정, renew: 쓰던 계정인데 지금 약관에 동의한 기록이 없음 */
export type ConsentState = "ok" | "join" | "renew";

/** 로그인한 계정이 지금 약관에 동의했는지 본다. 확인하지 못하면(인터넷 끊김) 막지 않고 연다. */
export async function checkConsent(account: string): Promise<ConsentState> {
  if (localStorage.getItem(AGREED_KEY) === mark(account)) return "ok";
  try {
    const version = await cloud.fetchConsent();
    if (version === TERMS_VERSION) {
      localStorage.setItem(AGREED_KEY, mark(account));
      return "ok";
    }
    return version === null && (await cloud.fetchSavedAt()) === 0 ? "join" : "renew";
  } catch (e) {
    console.error("[consent]", e);
    return "ok";
  }
}

/** 동의한 것을 계정에 기록한다. 기록하지 못하면 다음에 열 때 다시 묻는다. */
export async function agree(account: string) {
  await cloud.saveConsent(TERMS_VERSION, new Date().toISOString());
  localStorage.setItem(AGREED_KEY, mark(account));
}
