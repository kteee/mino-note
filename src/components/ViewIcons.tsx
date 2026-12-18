/** 마인드맵 그림. 사이드바와 '마인드맵 보기' 버튼이 같이 쓴다. 16칸 svg 안에 넣는다. */
export function MindmapShape() {
  return (
    <>
      <circle cx="3.6" cy="8" r="1.9" />
      <path d="M5.5 8h5.3M7.6 8V5.4a1.8 1.8 0 0 1 1.8-1.8h1.4M7.6 8v2.6a1.8 1.8 0 0 0 1.8 1.8h1.4" />
      <g fill="currentColor" stroke="none">
        <circle cx="12.5" cy="3.6" r="1.25" />
        <circle cx="12.5" cy="8" r="1.25" />
        <circle cx="12.5" cy="12.4" r="1.25" />
      </g>
    </>
  );
}

/** 문서 한 장 그림. 사이드바, 항목의 문서 표시, 메뉴가 같이 쓴다. */
export function DocShape() {
  return (
    <>
      <path d="M9.3 1.8H5.2a1.8 1.8 0 0 0-1.8 1.8v8.8a1.8 1.8 0 0 0 1.8 1.8h5.6a1.8 1.8 0 0 0 1.8-1.8V5.1z" />
      <path d="M9.3 1.8v2.1a1.2 1.2 0 0 0 1.2 1.2h2.1M6 8.5h4M6 11h2.5" />
    </>
  );
}

/** 새 문서 버튼 그림. 문서 한 장의 오른쪽 아래에 +가 있다. */
export function NewDocShape() {
  return (
    <>
      <path d="M8.2 14.2h-3a1.8 1.8 0 0 1-1.8-1.8V3.6a1.8 1.8 0 0 1 1.8-1.8h4.1l3.3 3.3v3" />
      <path d="M9.3 1.8v2.1a1.2 1.2 0 0 0 1.2 1.2h2.1" />
      <path d="M12.3 10.6v4.2M10.2 12.7h4.2" />
    </>
  );
}

/** 마인드맵 보기와 목록 보기 버튼의 아이콘. 둘 다 빈 동그라미가 중심, 찬 점이 하위 항목이다. */
export function ViewIcon({ kind }: { kind: "tree" | "outline" }) {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.3"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {kind === "tree" ? (
        <MindmapShape />
      ) : (
        <>
          <circle cx="3.2" cy="3.6" r="1.7" />
          <path d="M7.4 3.6h6.6M9.4 8H14M9.4 12.4H14" />
          <g fill="currentColor" stroke="none">
            <circle cx="6" cy="8" r="1.25" />
            <circle cx="6" cy="12.4" r="1.25" />
          </g>
        </>
      )}
    </svg>
  );
}
