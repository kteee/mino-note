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
    id: "2026-12-18-guest-import",
    date: "2026-12-18",
    title: "로그인 전 노트 가져오기 방식 변경 안내",
    popupUntil: "2026-12-25",
    body: (
      <>
        <p>
          로그인 전에 작성한 노트를 로그인할 때 계정으로 자동으로 옮기던 방식을, 로그인한 뒤 계정
          메뉴의 데이터 관리에서 직접 선택하여 가져오는 방식으로 변경했습니다.
        </p>
        <p>이에 따라 이용약관 「5. 노트의 저장」의 해당 문구를 수정했습니다.</p>
      </>
    ),
  },
  {
    id: "2026-12-17-open",
    date: "2026-12-17",
    title: "MiNo 서비스 시작 안내",
    body: (
      <p>
        MiNo 서비스를 시작했습니다. 이용약관과 개인정보 처리방침은 2026년 12월 17일부터 시행합니다.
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
