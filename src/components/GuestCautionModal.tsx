import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";

/** 로그인 없이 처음 시작할 때, 노트가 이 브라우저에만 저장된다는 점을 한 번 알린다. */
export function GuestCautionModal({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLButtonElement>(null);

  useEffect(() => ref.current?.focus(), []);

  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);

  return createPortal(
    <div
      className="modal-backdrop guest-caution-backdrop"
      onPointerDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        className="modal guest-caution"
        role="dialog"
        aria-modal="true"
        aria-labelledby="guest-caution-title"
      >
        <div className="modal-title" id="guest-caution-title">
          로그인 없이 이용 시 안내
        </div>
        <p>작성한 내용은 현재 브라우저에만 저장됩니다.</p>
        <ul>
          <li>
            브라우저 저장 데이터 삭제 또는 기기 초기화 시 작성한 내용이 삭제되며 복구할 수 없습니다.
          </li>
          <li>시크릿 모드에서는 브라우저 세션 종료 시 작성한 내용이 삭제됩니다.</li>
          <li>다른 브라우저나 기기에서는 작성한 내용을 확인할 수 없습니다.</li>
        </ul>
        <p className="guest-caution-login">
          로그인하면 계정에 데이터를 저장하고 여러 기기에서 이어서 이용할 수 있습니다.
        </p>
        <div className="modal-actions">
          <button ref={ref} type="button" className="primary" onClick={onClose}>
            확인
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
