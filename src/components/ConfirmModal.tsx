import { useEffect, useRef } from "react";

interface Props {
  title: string;
  message: string;
  /** 실행 버튼에 쓸 말 */
  action: string;
  onConfirm: () => void;
  onClose: () => void;
}

/** 지우기 전에 한 번 더 묻는 창 */
export function ConfirmModal({ title, message, action, onConfirm, onClose }: Props) {
  const ref = useRef<HTMLButtonElement>(null);

  useEffect(() => ref.current?.focus(), []);

  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);

  return (
    <div
      className="modal-backdrop"
      onPointerDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="modal" role="alertdialog" aria-modal="true" aria-label={title}>
        <div className="modal-title">{title}</div>
        <p className="modal-message">{message}</p>
        <div className="modal-actions">
          <button type="button" onClick={onClose}>
            취소
          </button>
          <button
            ref={ref}
            type="button"
            className="danger"
            onClick={() => {
              onClose();
              onConfirm();
            }}
          >
            {action}
          </button>
        </div>
      </div>
    </div>
  );
}
