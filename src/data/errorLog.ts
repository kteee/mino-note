const DSN: string | undefined = import.meta.env.VITE_SENTRY_DSN;

type Sentry = typeof import("@sentry/browser");
let sentry: Promise<Sentry> | null = null;

/** 한 번 여는 동안 직접 알리는 오류 수. 저장이 계속 실패할 때 같은 오류가 쌓이지 않게 한다. */
const MAX_REPORTS = 10;
let reports = 0;

/** 고장이 아니라 흔히 있는 일: 인터넷이 끊겼거나, 로그인 창을 닫았거나, 저장 공간이 찼다. */
const EXPECTED = [
  "unavailable",
  "deadline-exceeded",
  "auth/network-request-failed",
  "auth/popup-closed-by-user",
  "auth/cancelled-popup-request",
  "auth/popup-blocked",
  "storage-full",
];

/**
 * 오류 문구에 섞여 들어올 수 있는 개인정보를 가린다: 이메일 주소, 주소의 ? 와 # 뒷부분.
 * 문구가 길면 잘라서, 노트 내용이 통째로 실려 가지 않게 한다.
 */
export function scrub(text: string) {
  return text
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, "[이메일]")
    .replace(/(https?:\/\/[^\s?#"']+)[?#][^\s"']*/g, "$1")
    .slice(0, 300);
}

/**
 * 화면에서 처리되지 않은 오류를 Sentry로 보낸다. 운영자가 문의 없이도 오류를 알 수 있게 하려는 것이다.
 * 오류 내용과 브라우저 정보만 보낸다. 계정 정보, 쿠키, 화면에서 한 동작(노트 제목이 섞일 수 있다)은 보내지 않는다.
 * 설정(VITE_SENTRY_DSN)이 없거나 배포한 빌드가 아니면(개발·시험 중) 아무것도 하지 않는다.
 */
export function watchErrors() {
  if (!DSN || !import.meta.env.PROD) return;
  // 첫 화면을 늦추지 않게 나중에 불러온다. 그 사이에 난 오류는 모아 두었다가 보낸다.
  const early: unknown[] = [];
  const onError = (e: ErrorEvent) => early.push(e.error ?? e.message);
  const onRejection = (e: PromiseRejectionEvent) => early.push(e.reason);
  window.addEventListener("error", onError);
  window.addEventListener("unhandledrejection", onRejection);
  sentry = import("@sentry/browser").then((Sentry) => {
    window.removeEventListener("error", onError);
    window.removeEventListener("unhandledrejection", onRejection);
    Sentry.init({
      dsn: DSN,
      release: __RELEASE__,
      // 접속할 때마다 보내는 방문 집계(BrowserSession)는 끈다. 오류가 났을 때만 보낸다.
      integrations: (defaults) => defaults.filter((item) => item.name !== "BrowserSession"),
      maxBreadcrumbs: 0,
      tracesSampleRate: 0,
      dataCollection: {
        userInfo: false,
        cookies: false,
        httpHeaders: false,
        httpBodies: [],
        urlQueryParams: false,
      },
      beforeSend(event) {
        // 보내기 직전에 한 번 더 거른다. 오류 종류, 문구, 발생 위치 말고는 싣지 않는다.
        delete event.user;
        delete event.request;
        delete event.breadcrumbs;
        delete event.extra;
        if (event.message) event.message = scrub(event.message);
        event.exception?.values?.forEach((item) => {
          if (item.value) item.value = scrub(item.value);
        });
        return event;
      },
    });
    early.splice(0, 5).forEach((error) => Sentry.captureException(error));
    return Sentry;
  });
  sentry.catch(() => {});
}

/**
 * 앱이 스스로 처리하고 안내 문구만 띄우는 오류(저장 실패 등)를 알린다. where는 어디서 났는지.
 * 인터넷이 끊긴 것처럼 고장이 아닌 일은 보내지 않는다.
 */
export function reportError(error: unknown, where: string) {
  console.error(`[${where}]`, error);
  if (!sentry || !navigator.onLine || reports >= MAX_REPORTS) return;
  const code = (error as { code?: unknown } | null)?.code;
  const message = error instanceof Error ? error.message : "";
  if (EXPECTED.some((known) => known === code || known === message)) return;
  reports += 1;
  const reason = error instanceof Error ? error : new Error(`${where}: ${String(error)}`);
  void sentry
    .then((Sentry) => Sentry.captureException(reason, { tags: { where } }))
    .catch(() => {});
}
