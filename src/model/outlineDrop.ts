import { canMove, type Place, type Topic } from "./tree";

export interface OutlineDrop {
  id: string;
  place: Place;
  /** 표시 막대를 그릴 줄. 넣을 기준 항목과 다를 수 있다. */
  row: string;
  /** 놓으면 들어갈 단계. 막대를 여기서 시작해 어느 단계인지 보여 준다. */
  depth: number;
}

export function depthOf(topic: Topic, id: string): number {
  let depth = 0;
  for (let p = topic.nodes[id].parent; p; p = topic.nodes[p].parent) depth++;
  return depth;
}

/**
 * 목록에서 어느 줄의 위·안·아래에 놓았는지를 실제로 들어갈 자리로 바꾼다.
 * 막대가 보이는 자리와 놓인 뒤의 자리가 늘 같게 하려는 것이다.
 * - 펼쳐진 항목의 바로 아래는 첫 하위 항목 자리다.
 * - 묶음의 마지막 줄 아래에서는 wantedDepth(포인터의 가로 위치)까지 윗단계로 빠져나올 수 있다.
 */
export function outlineDrop(
  topic: Topic,
  id: string,
  row: string,
  place: Place,
  wantedDepth: number,
): OutlineDrop | null {
  const result = (target: string, at: Place, shownRow = row): OutlineDrop | null =>
    canMove(topic, id, target, at)
      ? {
          id: target,
          place: at,
          row: shownRow,
          depth: depthOf(topic, target) + (at === "inside" ? 1 : 0),
        }
      : null;

  if (place !== "after" || !canMove(topic, id, row, "inside")) return result(row, place);
  const node = topic.nodes[row];
  if (!node.collapsed && node.children.length > 0)
    return result(node.children[0], "before", node.children[0]);

  let target = row;
  let depth = depthOf(topic, row);
  while (depth > Math.max(1, wantedDepth)) {
    const parent = topic.nodes[target].parent!;
    // 끌고 있는 항목은 곧 빠질 자리라서 세지 않는다.
    const rest = topic.nodes[parent].children.filter((c) => c !== id);
    if (rest[rest.length - 1] !== target) break;
    target = parent;
    depth--;
  }
  return result(target, "after");
}
