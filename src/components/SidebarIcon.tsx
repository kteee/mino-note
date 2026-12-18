/** 사이드바 접기·펼치기. 왼쪽 칸이 나뉜 창 모양 */
export function PanelIcon() {
  return (
    <svg
      className="sidebar-icon"
      width="18"
      height="18"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.3"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <rect x="2" y="3" width="12" height="10" rx="2" />
      <path d="M6.2 3v10" />
    </svg>
  );
}
