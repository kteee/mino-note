import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CONTACT_EMAIL, CONTACT_GMAIL, CONTACT_MAILTO } from "../config";

/**
 * 문의 방법을 알려 주는 창. 메일 앱이 설정되지 않은 컴퓨터에서는 메일 링크가 아무 일도 하지 않아서
 * 주소 복사와 Gmail 쓰기를 함께 둔다. 사이드바 단추 모양을 물려받지 않게 body 아래에 그린다.
 */
export function ContactModal({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLAnchorElement>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => ref.current?.focus(), []);

  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);

  const copy = () =>
    navigator.clipboard
      .writeText(CONTACT_EMAIL)
      .then(() => setCopied(true))
      .catch(() => setCopied(false));

  return createPortal(
    <div
      className="modal-backdrop"
      onPointerDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="modal" role="dialog" aria-modal="true" aria-label="문의하기">
        <div className="modal-title">문의하기</div>
        <p className="modal-message">
          서비스 이용 중 궁금한 점이나 불편한 점은 아래 이메일로 보내 주세요.
        </p>
        <div className="contact-email">
          <span>{CONTACT_EMAIL}</span>
          <button type="button" onClick={copy}>
            {copied ? "복사됨" : "복사"}
          </button>
        </div>
        <div className="modal-actions">
          <button type="button" onClick={onClose}>
            닫기
          </button>
          <a className="contact-link" href={CONTACT_MAILTO}>
            메일 앱으로 쓰기
          </a>
          <a
            ref={ref}
            className="contact-link primary"
            href={CONTACT_GMAIL}
            target="_blank"
            rel="noreferrer"
          >
            Gmail로 쓰기
          </a>
        </div>
      </div>
    </div>,
    document.body,
  );
}
