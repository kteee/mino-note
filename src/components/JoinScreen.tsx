import { useState } from "react";

interface Props {
  /** 처음 가입하는 계정인지. 아니면 쓰던 계정이 약관에 다시 동의하는 것이다. */
  joining: boolean;
  onAgree: () => void;
  onCancel: () => void;
}

/** 회원가입 화면. 만 14세 이상인지 체크해야 넘어가고, 약관은 계속 진행하면 동의하는 것으로 알린다. */
export function JoinScreen({ joining, onAgree, onCancel }: Props) {
  const [over14, setOver14] = useState(false);

  return (
    <main className="join">
      <form
        className="join-card"
        onSubmit={(e) => {
          e.preventDefault();
          if (over14) onAgree();
        }}
      >
        <button type="button" className="join-cancel" onClick={onCancel}>
          {joining ? "취소" : "로그아웃"}
        </button>
        <div className="join-brand">
          <img src="/icon.svg" alt="" width="22" height="22" />
          MiNo
        </div>
        <h1>{joining ? "회원가입" : "이용약관 동의"}</h1>
        {!joining && <p className="join-note">이용약관이 변경되어 재동의가 필요합니다.</p>}
        <div className="join-checks">
          <label>
            <input type="checkbox" checked={over14} onChange={(e) => setOver14(e.target.checked)} />
            만 14세 이상입니다.
          </label>
        </div>
        <button type="submit" className="join-start" disabled={!over14}>
          {joining && <GoogleLogo />}
          {joining ? "Google 계정으로 시작하기" : "동의하고 계속하기"}
        </button>
        <p className="join-terms">
          계속 진행하면{" "}
          <a href="/terms" target="_blank" rel="noreferrer">
            이용약관
          </a>
          에 동의하게 됩니다. 개인정보 처리에 관한 내용은{" "}
          <a href="/privacy" target="_blank" rel="noreferrer">
            개인정보 처리방침
          </a>
          에서 확인하실 수 있습니다.
        </p>
      </form>
    </main>
  );
}

function GoogleLogo() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
      <path
        fill="#EA4335"
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
      />
      <path
        fill="#4285F4"
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
      />
      <path
        fill="#FBBC05"
        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
      />
      <path
        fill="#34A853"
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
      />
    </svg>
  );
}
