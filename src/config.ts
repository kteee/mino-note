/**
 * 로그인하지 않은 방문자인지. 예시 노트를 마음대로 고칠 수 있고 이 브라우저에만 저장한다.
 * 앱을 그리기 전에 정해지고(AuthGate) 그 뒤로는 바뀌지 않는다.
 */
export let GUEST = false;

export function enterGuestMode() {
  GUEST = true;
}

/** 이용약관과 개인정보 처리방침에 적는 문의 이메일. 비어 있으면 배포하지 않는다(scripts/check-contact.mjs). */
export const CONTACT_EMAIL = "kte02320@gmail.com";

const CONTACT_SUBJECT = encodeURIComponent("[MiNo] 문의");
/** 메일 앱으로 문의 메일 쓰기. 받는 사람과 제목을 미리 채운다. */
export const CONTACT_MAILTO = `mailto:${CONTACT_EMAIL}?subject=${CONTACT_SUBJECT}`;
/** 메일 앱이 없는 컴퓨터를 위해 Gmail 웹에서 바로 쓰는 주소 */
export const CONTACT_GMAIL = `https://mail.google.com/mail/?view=cm&fs=1&to=${CONTACT_EMAIL}&su=${CONTACT_SUBJECT}`;

/** 이용약관의 버전(시행일). 바꾸면 로그인한 사람에게 다시 동의를 받는다. */
export const TERMS_VERSION = "2026-12-18";

/** 처음 만든 사람의 계정 ID. 계정마다 저장소를 나누기 전부터 쓰던 브라우저 저장소를 이어서 쓴다. */
export const OWNER_UID = "seLD66y4coQPdY8vLVBc6HSbPTo2";
