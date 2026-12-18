import { useState } from "react";
import { signIn } from "../data/firebase";
import { markWelcomed } from "../data/welcome";
import { GoogleLogo } from "./JoinScreen";

/**
 * 이 브라우저에 처음 온 방문자가 보는 시작 페이지. 로그인하면 AuthGate가 페이지를 새로 불러오고,
 * 로그인 없이 시작하면 예시 노트를 연다.
 */
export function StartScreen({ onStart }: { onStart: () => void }) {
  const [failed, setFailed] = useState(false);

  const login = () => {
    setFailed(false);
    // 가입을 취소하면 다시 이 페이지로 돌아오도록, 로그인만으로는 고른 것으로 치지 않는다.
    signIn().catch((e: { code?: string }) => {
      if (e.code === "auth/popup-closed-by-user" || e.code === "auth/cancelled-popup-request")
        return;
      setFailed(true);
    });
  };

  return (
    <div className="start">
      <main className="start-card">
        <h1>
          <img src="/icon.svg" alt="" width="30" height="30" />
          MiNo
        </h1>
        <p className="start-sub">Mindmap &amp; Notes</p>
        <p className="start-lead">생각을 정리하고, 기록하세요.</p>
        <button type="button" className="join-start" onClick={login}>
          <GoogleLogo />
          Google 계정으로 시작하기
        </button>
        {failed && (
          <p className="start-note" role="alert">
            로그인하지 못했습니다. 다시 시도해 주세요.
          </p>
        )}
        <button
          type="button"
          className="join-start"
          onClick={() => {
            markWelcomed("caution");
            onStart();
          }}
        >
          로그인 없이 시작하기
        </button>
        <p className="start-note start-caution">
          <svg width="13" height="13" viewBox="0 0 16 16" aria-hidden="true">
            <circle cx="8" cy="8" r="6.3" fill="none" stroke="currentColor" strokeWidth="1.4" />
            <path d="M8 4.7v4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            <circle cx="8" cy="11.1" r="0.9" fill="currentColor" />
          </svg>
          로그인 없이 이용 시 작성한 내용은 현재 브라우저에만 저장됩니다.
        </p>
        <footer className="start-foot">
          <a href="/privacy" target="_blank" rel="noreferrer">
            개인정보 처리방침
          </a>
          <a href="/terms" target="_blank" rel="noreferrer">
            이용약관
          </a>
        </footer>
      </main>
    </div>
  );
}
