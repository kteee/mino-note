import { useEffect, useRef, useState } from "react";

interface Props {
  /** 있으면 이름 수정, 없으면 새 그룹 */
  name?: string;
  onSave: (name: string) => void;
  onClose: () => void;
}

/** 새 그룹을 만들거나 그룹 이름을 고치는 창 */
export function GroupNameModal({ name, onSave, onClose }: Props) {
  const [value, setValue] = useState(name ?? "");
  const ref = useRef<HTMLInputElement>(null);
  const title = name === undefined ? "새 그룹 추가" : "그룹 이름 수정";

  useEffect(() => {
    ref.current?.focus();
    ref.current?.select();
  }, []);

  useEffect(() => {
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.isComposing) onClose();
    };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);

  return (
    <div
      className="modal-backdrop"
      // 글자를 끌어 고르다 바깥에서 손을 떼도 닫히지 않게, 누른 곳이 바깥일 때만 닫는다.
      onPointerDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <form
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onSubmit={(e) => {
          e.preventDefault();
          const next = value.trim();
          if (!next) return ref.current?.focus();
          onSave(next);
          onClose();
        }}
      >
        <div className="modal-title">{title}</div>
        <input
          ref={ref}
          value={value}
          aria-label="그룹 이름"
          placeholder="그룹 이름"
          onChange={(e) => setValue(e.target.value)}
        />
        <div className="modal-actions">
          <button type="button" onClick={onClose}>
            취소
          </button>
          <button type="submit" className="primary">
            {name === undefined ? "추가" : "저장"}
          </button>
        </div>
      </form>
    </div>
  );
}
