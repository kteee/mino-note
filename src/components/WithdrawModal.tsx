import { useEffect, useRef, useState } from "react";
import { confirmIdentity } from "../data/firebase";
import { reportError } from "../data/errorLog";

interface Props {
  /** 노트와 계정을 지운다 */
  onWithdraw: () => Promise<void>;
  onClose: () => void;
}

/** 회원 탈퇴를 확인하는 창. 구글 로그인으로 본인을 확인한 다음에 지운다. */
export function WithdrawModal({ onWithdraw, onClose }: Props) {
  const ref = useRef<HTMLButtonElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => ref.current?.focus(), []);

  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && !busy && onClose();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [busy, onClose]);

  const withdraw = async () => {
    setBusy(true);
    setError("");
    try {
      await confirmIdentity();
    } catch (e) {
      const code = (e as { code?: string }).code;
      setBusy(false);
      if (code === "auth/user-mismatch") setError("현재 로그인한 계정과 다른 계정입니다.");
      else if (code !== "auth/popup-closed-by-user" && code !== "auth/cancelled-popup-request")
        setError("본인 확인을 하지 못했습니다. 다시 시도해 주세요.");
      return;
    }
    try {
      await onWithdraw();
      // 탈퇴가 끝나면 로그아웃되면서 AuthGate가 페이지를 새로 불러온다.
    } catch (e) {
      reportError(e, "withdraw");
      setBusy(false);
      setError("탈퇴를 완료하지 못했습니다. 다시 시도해 주세요.");
    }
  };

  return (
    <div
      className="modal-backdrop"
      onPointerDown={(e) => e.target === e.currentTarget && !busy && onClose()}
    >
      <div className="modal" role="alertdialog" aria-modal="true" aria-label="회원 탈퇴">
        <div className="modal-title">회원 탈퇴</div>
        <p className="modal-message">
          계정과 저장된 노트가 모두 삭제되며, 삭제된 노트는 복구할 수 없습니다. 필요한 내용은 탈퇴
          전에 따로 저장해 주세요.
        </p>
        <p className="modal-message modal-more">
          탈퇴를 누르면 본인 확인을 위해 구글 로그인 창이 열립니다.
        </p>
        {error && (
          <p className="modal-message modal-error" role="alert">
            {error}
          </p>
        )}
        <div className="modal-actions">
          <button ref={ref} type="button" disabled={busy} onClick={onClose}>
            취소
          </button>
          <button type="button" className="danger" disabled={busy} onClick={withdraw}>
            {busy ? "처리 중" : "탈퇴"}
          </button>
        </div>
      </div>
    </div>
  );
}
