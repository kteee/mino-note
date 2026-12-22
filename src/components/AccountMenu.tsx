import { useEffect, useRef, useState, type ReactNode } from "react";
import { ContactModal } from "./ContactModal";
import { STORAGE_FULL, storedBytes } from "../data/db";
import { BAD_BACKUP, type WorkspaceActions } from "../data/useWorkspace";
import { accountCreated, accountEmail } from "../data/firebase";
import { USAGE_LIMIT, formatBytes } from "../data/usage";
import { reportError } from "../data/errorLog";

interface Props {
  /** 로그인하지 않은 방문자일 때만 준다. 있으면 계정 대신 로그인 칸을 보여 준다. */
  onSignIn?: () => void;
  onSignOut?: () => void;
  onWithdraw?: () => void;
  /** 로그인 전에 쓴 노트를 골라 가져오는 창을 연다 */
  onGuestNotes?: () => void;
  /** 여러 기기에서 고쳐 반영되지 않은 내용을 보는 창을 연다 */
  onConflicts?: () => void;
  actions: WorkspaceActions;
  /** 가져오기·내보내기 결과를 알린다 */
  onMessage: (message: string) => void;
}

/** 가입일을 2026년 12월 18일처럼 적는다. 알 수 없으면 빈 글자. */
function joinedDay(): string {
  const at = new Date(accountCreated());
  if (Number.isNaN(at.getTime())) return "";
  return `${at.getFullYear()}년 ${at.getMonth() + 1}월 ${at.getDate()}일`;
}

const failed = (e: unknown, message: string) =>
  e instanceof Error && e.message === STORAGE_FULL
    ? "저장 공간이 부족하여 가져오지 못했습니다."
    : message;

async function exportBackup(actions: WorkspaceActions, say: (message: string) => void) {
  try {
    const backup = await actions.exportBackup();
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(backup)], { type: "application/json" }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = `mino-backup-${backup.exportedAt?.slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
  } catch (e) {
    reportError(e, "backup export");
    say("백업 파일을 만들지 못했습니다.");
  }
}

async function importBackup(actions: WorkspaceActions, file: File, say: (message: string) => void) {
  try {
    const count = await actions.importBackup(JSON.parse(await file.text()));
    say(count ? `노트 ${count}개를 가져왔습니다.` : "이미 있는 노트라 가져올 것이 없습니다.");
  } catch (e) {
    const bad = e instanceof SyntaxError || (e instanceof Error && e.message === BAD_BACKUP);
    if (!bad) reportError(e, "backup import");
    say(bad ? "MiNo 백업 파일이 아닙니다." : failed(e, "백업을 가져오지 못했습니다."));
  }
}

/** 옆으로 펼쳐지는 하위 메뉴가 달린 칸. 올리거나 누르면 펼친다. */
function Submenu({
  label,
  open,
  setOpen,
  children,
}: {
  label: string;
  open: boolean;
  setOpen: (open: boolean) => void;
  children: ReactNode;
}) {
  return (
    <div
      className="context-menu-parent"
      onPointerEnter={() => setOpen(true)}
      onPointerLeave={() => setOpen(false)}
    >
      <button
        role="menuitem"
        aria-haspopup="menu"
        aria-expanded={open}
        className={open ? "open" : ""}
        onClick={(e) => {
          e.stopPropagation();
          setOpen(!open);
        }}
      >
        {label}
        <svg
          className="context-menu-more"
          width="12"
          height="12"
          viewBox="0 0 12 12"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.3"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M4.5 3 7.5 6 4.5 9" />
        </svg>
      </button>
      {open && (
        <div className="context-submenu to-top" role="menu">
          <div className="context-submenu-box account-menu-links">{children}</div>
        </div>
      )}
    </div>
  );
}

/**
 * 사이드바 맨 아래의 계정 칸. 누르면 데이터 관리, 정책 문서, 계정(로그아웃·탈퇴) 메뉴가 위로 펼쳐진다.
 * 로그인하지 않은 방문자에게는 같은 자리에 로그인과 데이터 관리, 정책 문서를 보여 준다.
 */
export function AccountMenu({
  onSignIn,
  onSignOut,
  onWithdraw,
  onGuestNotes,
  onConflicts,
  actions,
  onMessage,
}: Props) {
  const visitor = Boolean(onSignIn);
  const [open, setOpen] = useState(false);
  const [contact, setContact] = useState(false);
  /** 펼친 하위 메뉴 */
  const [sub, setSub] = useState<"data" | "links" | "account" | null>(null);
  /** 로그인 전에 이 브라우저에서 쓴 노트 중 가져올 수 있는 개수 */
  const [guest, setGuest] = useState(0);
  const fileRef = useRef<HTMLInputElement>(null);
  const ref = useRef<HTMLDivElement>(null);
  const email = accountEmail();
  const joined = visitor ? "" : joinedDay();
  const [used, setUsed] = useState<number | null>(null);

  // 메뉴를 열 때마다 다시 잰다.
  useEffect(() => {
    setSub(null);
    if (!open || visitor) return;
    let alive = true;
    actions
      .guestNotes()
      .then((found) => alive && setGuest(found?.topics.length ?? 0))
      .catch(() => alive && setGuest(0));
    storedBytes()
      .then((bytes) => alive && setUsed(bytes))
      .catch(() => alive && setUsed(null));
    return () => {
      alive = false;
    };
  }, [open, actions, visitor]);

  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("pointerdown", outside, true);
    window.addEventListener("keydown", esc);
    return () => {
      window.removeEventListener("pointerdown", outside, true);
      window.removeEventListener("keydown", esc);
    };
  }, [open]);

  return (
    <div className="account" ref={ref}>
      {open && (
        <div className="context-menu account-menu" role="menu" onClick={() => setOpen(false)}>
          {visitor && (
            <button role="menuitem" onClick={onSignIn}>
              로그인
            </button>
          )}
          {!visitor && (
            <div className="account-head" onClick={(e) => e.stopPropagation()}>
              <span className="account-initial" aria-hidden="true">
                {email.slice(0, 1).toUpperCase()}
              </span>
              <span className="account-head-text">
                <span className="account-head-email">{email}</span>
                <span className="account-head-kind">Google 계정</span>
              </span>
            </div>
          )}
          {!visitor && <div className="context-menu-line" />}
          {!visitor && used !== null && (
            <div className="account-usage" onClick={(e) => e.stopPropagation()}>
              <div className="account-usage-text">
                <span>저장 공간</span>
                <span>
                  {formatBytes(used)} / {formatBytes(USAGE_LIMIT)}
                </span>
              </div>
              <div
                className={`account-usage-bar ${used >= USAGE_LIMIT * 0.9 ? "full" : ""}`}
                role="progressbar"
                aria-label="저장 공간 사용량"
                aria-valuenow={Math.round((used / USAGE_LIMIT) * 100)}
                aria-valuemin={0}
                aria-valuemax={100}
              >
                <span style={{ width: `${Math.min(100, (used / USAGE_LIMIT) * 100)}%` }} />
              </div>
            </div>
          )}
          {!visitor && <div className="context-menu-line" />}
          {/* 자주 쓰지 않는 것은 한 칸에 묶고, 올리거나 누르면 옆에 펼친다. */}
          {!visitor && (
            <Submenu
              label="계정 정보"
              open={sub === "account"}
              setOpen={(on) => setSub(on ? "account" : null)}
            >
              <dl className="account-facts" onClick={(e) => e.stopPropagation()}>
                <dt>이메일</dt>
                <dd>{email}</dd>
                {joined && (
                  <>
                    <dt>가입일</dt>
                    <dd>{joined}</dd>
                  </>
                )}
                <dt>로그인 방식</dt>
                <dd>Google</dd>
              </dl>
              <div className="context-menu-line" />
              <button role="menuitem" className="danger" onClick={onWithdraw}>
                회원 탈퇴
              </button>
            </Submenu>
          )}
          <Submenu
            label="데이터 관리"
            open={sub === "data"}
            setOpen={(on) => setSub(on ? "data" : null)}
          >
            <button role="menuitem" onClick={() => void exportBackup(actions, onMessage)}>
              백업 내보내기
            </button>
            <button role="menuitem" onClick={() => fileRef.current?.click()}>
              백업 가져오기
            </button>
            {guest > 0 && (
              <button role="menuitem" onClick={onGuestNotes}>
                브라우저에서 노트 가져오기 ({guest})
              </button>
            )}
            {onConflicts && (
              <button role="menuitem" onClick={onConflicts}>
                충돌 기록
              </button>
            )}
          </Submenu>
          <Submenu
            label="약관 및 문의"
            open={sub === "links"}
            setOpen={(on) => setSub(on ? "links" : null)}
          >
            <a role="menuitem" href="/notice" target="_blank" rel="noreferrer">
              공지사항
            </a>
            <a role="menuitem" href="/privacy" target="_blank" rel="noreferrer">
              개인정보 처리방침
            </a>
            <a role="menuitem" href="/terms" target="_blank" rel="noreferrer">
              이용약관
            </a>
            <button role="menuitem" onClick={() => setContact(true)}>
              문의하기
            </button>
          </Submenu>
          {!visitor && <div className="context-menu-line" />}
          {!visitor && (
            <button role="menuitem" onClick={onSignOut}>
              로그아웃
            </button>
          )}
        </div>
      )}
      <button
        className={`account-button ${open ? "open" : ""}`}
        aria-label={visitor ? "게스트" : `내 계정 ${email}`}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {visitor ? (
          <>
            <span className="account-initial account-visitor" aria-hidden="true">
              <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor">
                <circle cx="8" cy="5.6" r="2.6" strokeWidth="1.4" />
                <path
                  d="M3 13.4c.6-2.3 2.6-3.6 5-3.6s4.400 1.300 5 3.600"
                  strokeWidth="1.4"
                  strokeLinecap="round"
                />
              </svg>
            </span>
            <span className="account-email">게스트</span>
          </>
        ) : (
          <>
            <span className="account-initial" aria-hidden="true">
              {email.slice(0, 1).toUpperCase()}
            </span>
            <span className="account-email">{email}</span>
          </>
        )}
        <svg
          className="account-chevron"
          width="12"
          height="12"
          viewBox="0 0 12 12"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.3"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M3.5 4.5 6 2l2.5 2.5M3.5 7.5 6 10l2.5-2.500" />
        </svg>
      </button>
      <input
        ref={fileRef}
        type="file"
        accept="application/json,.json"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          // 같은 파일을 다시 골라도 알아채게 비운다.
          e.target.value = "";
          if (file) void importBackup(actions, file, onMessage);
        }}
      />
      {contact && <ContactModal onClose={() => setContact(false)} />}
    </div>
  );
}
