import { useEffect, useState, type ReactNode } from "react";
import type { User } from "firebase/auth";
import { CLOUD, signIn, signOut, watchUser } from "../data/firebase";
import { fetchSavedAt } from "../data/cloud";

type State =
  | { kind: "loading" }
  | { kind: "signedOut"; error?: string }
  | { kind: "denied"; user: User }
  | { kind: "ready" };

/** 클라우드 저장을 쓸 때는 로그인한 뒤에만 노트를 연다. */
export function AuthGate({ children }: { children: ReactNode }) {
  const [state, setState] = useState<State>({ kind: CLOUD ? "loading" : "ready" });

  useEffect(() => {
    if (!CLOUD) return;
    return watchUser(async (user) => {
      if (!user) return setState({ kind: "signedOut" });
      try {
        await fetchSavedAt();
        setState({ kind: "ready" });
      } catch (e) {
        // 보안 규칙에 등록되지 않은 계정. 인터넷이 끊긴 거면 이 기기에 있는 노트로 연다.
        if ((e as { code?: string }).code === "permission-denied") setState({ kind: "denied", user });
        else setState({ kind: "ready" });
      }
    });
  }, []);

  if (state.kind === "ready") return <>{children}</>;
  if (state.kind === "loading") return null;
  return (
    <div className="auth">
      <div className="auth-card">
        <h1 className="auth-title">트리로그</h1>
        {state.kind === "signedOut" ? (
          <>
            <p className="auth-text">구글 계정으로 로그인하면 어느 기기에서든 같은 노트를 볼 수 있어요.</p>
            <button
              className="auth-button"
              onClick={() =>
                signIn().catch((e: { code?: string }) => {
                  if (e.code === "auth/popup-closed-by-user" || e.code === "auth/cancelled-popup-request") return;
                  setState({ kind: "signedOut", error: "로그인하지 못했어요. 다시 해 주세요." });
                })
              }
            >
              Google로 로그인
            </button>
            {state.error && <p className="auth-error">{state.error}</p>}
          </>
        ) : (
          <>
            <p className="auth-text">
              이 계정({state.user.email})은 아직 이 노트를 쓸 수 있게 등록되지 않았어요.
            </p>
            <p className="auth-text">
              계정 ID: <code className="auth-uid">{state.user.uid}</code>
            </p>
            <button className="auth-button" onClick={() => signOut()}>
              다른 계정으로 로그인
            </button>
          </>
        )}
      </div>
    </div>
  );
}
