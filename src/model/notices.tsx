import type { ReactNode } from "react";

export interface Notice {
  id: string;
  date: string;
  title: string;
  body: ReactNode;
  /** 이 날까지는 로그인한 이용자에게 창으로 한 번 띄운다. 없으면 공지사항 페이지에만 싣는다. */
  popupUntil?: string;
}

/** 공지사항. 새 공지를 맨 위에 추가한다. 약관·처리방침 변경은 시행 전에 여기에 알린다. */
export const NOTICES: Notice[] = [
  {
    id: "2026-12-17-open",
    date: "2026-12-17",
    title: "MiNo 서비스 시작 안내",
    body: (
      <p>
        MiNo 서비스를 시작했습니다. 이용약관과 개인정보 처리방침은 각 페이지에서 확인하실 수
        있습니다.
      </p>
    ),
  },
];

const SEEN_KEY = "logic-note:notice-seen";

const seenIds = (): string[] => {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(SEEN_KEY) ?? "[]");
    return Array.isArray(saved) ? saved.filter((id) => typeof id === "string") : [];
  } catch {
    return [];
  }
};

const localDay = (now: Date) =>
  `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;

/** 아직 창으로 띄울 기간이고 이 브라우저에서 확인하지 않은 공지. */
export function unseenNotices(now = new Date(), notices = NOTICES): Notice[] {
  const today = localDay(now);
  const seen = new Set(seenIds());
  return notices.filter(
    (notice) => notice.popupUntil && notice.popupUntil >= today && !seen.has(notice.id),
  );
}

export function markNoticesSeen(notices: Notice[]) {
  const ids = new Set([...seenIds(), ...notices.map((notice) => notice.id)]);
  try {
    localStorage.setItem(SEEN_KEY, JSON.stringify([...ids]));
  } catch {
    // 저장하지 못하면 다음에 한 번 더 뜰 뿐이다.
  }
}

export const koreanDate = (day: string) => {
  const [y, m, d] = day.split("-").map(Number);
  return `${y}년 ${m}월 ${d}일`;
};
