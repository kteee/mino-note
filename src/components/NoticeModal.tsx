import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { koreanDate, type Notice } from "../model/notices";

/** 새 공지를 알리는 창. 지난 공지는 계정 메뉴의 공지사항에서 본다. */
export function NoticeModal({ notices, onClose }: { notices: Notice[]; onClose: () => void }) {
  const ref = useRef<HTMLButtonElement>(null);

  useEffect(() => ref.current?.focus(), []);

  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);

  return createPortal(
    <div
      className="modal-backdrop"
      onPointerDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="modal notice-modal" role="dialog" aria-modal="true" aria-label="공지사항">
        <div className="modal-title">공지사항</div>
        <div className="notice-modal-list">
          {notices.map((notice) => (
            <article key={notice.id}>
              <h3>{notice.title}</h3>
              <p className="notice-date">{koreanDate(notice.date)}</p>
              {notice.body}
            </article>
          ))}
        </div>
        <div className="modal-actions">
          <a className="contact-link" href="/notice" target="_blank" rel="noreferrer">
            지난 공지 보기
          </a>
          <button ref={ref} type="button" className="primary" onClick={onClose}>
            확인
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
