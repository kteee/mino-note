/** 마인드맵이 차지하는 자리. 루트 항목의 왼쪽 끝과 세로 가운데를 0으로 잰다. */
export interface MapBounds {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/** 이보다 작으면 글자를 읽기 어렵다. 여기까지 줄여도 다 안 보이는 큰 마인드맵은 줄이지 않는다. */
const MIN_OPENING_SCALE = 0.7;
const MARGIN_X = 32;
/** 위쪽 제목과 아래쪽 확대 버튼에 가리지 않을 만큼 */
const MARGIN_Y = 56;

/**
 * 마인드맵을 처음 열 때의 자리와 배율.
 * 루트가 아니라 마인드맵 전체를 화면 가운데에 둔다. 가지가 한쪽에만 있어도 반대쪽이 비지 않는다.
 * 화면보다 크면 전체가 보이게 조금 줄인다.
 */
export function openingView(map: MapBounds, rootWidth: number, width: number, height: number) {
  const mapWidth = map.right - map.left;
  const mapHeight = map.bottom - map.top;
  const scale = Math.min(1, (width - MARGIN_X * 2) / mapWidth, (height - MARGIN_Y * 2) / mapHeight);
  // 줄여도 다 안 보이는 큰 마인드맵은 줄이지 않고 루트를 가운데에 둔다.
  if (scale < MIN_OPENING_SCALE) return { x: (width - rootWidth) / 2, y: height / 2, scale: 1 };
  return {
    scale,
    x: (width - mapWidth * scale) / 2 - map.left * scale,
    y: (height - mapHeight * scale) / 2 - map.top * scale,
  };
}
