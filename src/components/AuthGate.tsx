import { useEffect, useState, type ReactNode } from "react";
import { enterGuestMode } from "../config";
import { agree, checkConsent } from "../data/consent";
import { hasGuestNotes, openStore } from "../data/db";
import { CLOUD, deleteLogin, pinAccount, signOut, watchUser } from "../data/firebase";
import { welcomed } from "../data/welcome";
import { JoinScreen } from "./JoinScreen";
import { StartScreen } from "./StartScreen";
import { reportError } from "../data/errorLog";

const JUST_JOINED_MS = 60 * 60 * 1000;

/**
 * 클라우드 저장을 쓸 때, 로그인했으면 그 계정의 노트를 열고 아니면 예시 노트를 연다.
 * 처음 한 번만 정하고, 로그인·로그아웃하거나 다른 탭에서 계정이 바뀌면 페이지를 새로 불러온다.
 * 처음 가입하는 계정은 나이와 약관을 확인한 다음에 노트를 열고 저장하기 시작한다.
 * 이 브라우저에 처음 온 방문자에게는 예시 노트보다 시작 페이지를 먼저 보여 준다.
 */
export function AuthGate({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(!CLOUD);
  const [starting, setStarting] = useState(false);
  const [asking, setAsking] = useState<{ account: string; joining: boolean } | null>(null);

  useEffect(() => {
    if (!CLOUD) return;
    let opened: string | null | undefined;
    return watchUser((user) => {
      const id = user?.uid ?? null;
      if (opened !== undefined) {
        if (id !== opened) window.location.reload();
        return;
      }
      opened = id;
      if (!user) {
        enterGuestMode();
        openStore(null);
        if (welcomed()) return setReady(true);
        // 확인하지 못하면 막지 않고 연다.
        void hasGuestNotes()
          .catch(() => true)
          .then((visited) => (visited ? setReady(true) : setStarting(true)));
        return;
      }
      pinAccount(user.uid);
      openStore(user.uid);
      void checkConsent(user.uid).then((state) => {
        if (state === "ok") return setReady(true);
        const created = Date.parse(user.metadata.creationTime ?? "");
        const joining = state === "join" && Date.now() - created < JUST_JOINED_MS;
        setAsking({ account: user.uid, joining });
      });
    });
  }, []);

  if (ready) return <>{children}</>;
  if (starting) return <StartScreen onStart={() => setReady(true)} />;
  if (!asking) return null;
  const { account, joining } = asking;
  return (
    <JoinScreen
      joining={joining}
      onCancel={() => {
        // 가입하지 않았으면 방금 만들어진 계정 정보도 남기지 않는다.
        if (joining) void deleteLogin().catch(() => signOut());
        else void signOut();
      }}
      onAgree={() => {
        agree(account).catch((e) => reportError(e, "consent save"));
        setReady(true);
      }}
    />
  );
}
