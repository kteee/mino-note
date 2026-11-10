/**
 * 사이드바 접기·펼치기 화살표. 글자 «, »는 글꼴에서 아래쪽에 그려져
 * 버튼 가운데보다 낮아 보이므로 가운데에 정확히 그려지는 아이콘을 쓴다.
 */
export function SidebarIcon({ open }: { open: boolean }) {
  return (
    <svg
      className="sidebar-icon"
      width="14"
      height="14"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={open ? "M8.5 4 4.5 8l4 4M12.5 4l-4 4 4 4" : "M7.5 4l4 4-4 4M3.5 4l4 4-4 4"} />
    </svg>
  );
}
