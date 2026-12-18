/** 시작 페이지에서 로그인할지 로그인 없이 쓸지 고른 적이 있는지. */
const WELCOME_KEY = "logic-note:welcome";
/** 이 브라우저에서 로그인한 적이 있으면 남는 기록. 쓰던 사람에게는 시작 페이지를 띄우지 않는다. */
const AGREED_KEY = "logic-note:agreed";

/** 이미 골랐거나 로그인한 적이 있는 브라우저인지. */
export function welcomed(): boolean {
  try {
    return Boolean(localStorage.getItem(WELCOME_KEY) || localStorage.getItem(AGREED_KEY));
  } catch {
    return true;
  }
}

/** caution: 로그인 없이 시작했고, 브라우저 저장 유의사항을 아직 확인하지 않았다. */
export function markWelcomed(state: "done" | "caution" = "done") {
  try {
    localStorage.setItem(WELCOME_KEY, state);
  } catch {
    // 저장하지 못하면 다음에 한 번 더 뜰 뿐이다.
  }
}

/** 로그인 없이 시작한 뒤 유의사항을 아직 확인하지 않았는지. */
export function cautionPending(): boolean {
  try {
    return localStorage.getItem(WELCOME_KEY) === "caution";
  } catch {
    return false;
  }
}
