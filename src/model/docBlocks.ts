/** 문서에서 쓰는 제목 단계. 5·6은 본문보다 작아서 뺐다. */
export const HEADING_LEVELS = [1, 2, 3, 4] as const;
const MAX_LEVEL = HEADING_LEVELS[HEADING_LEVELS.length - 1];

interface StoredBlock {
  type?: string;
  props?: Record<string, unknown>;
  children?: StoredBlock[];
}

/**
 * 예전에 제목 5·6으로 저장한 블록을 제목 4로 바꾼다. 바꿀 게 없으면 받은 배열을 그대로 돌려준다.
 */
export function capHeadingLevels(blocks: unknown[]): unknown[] {
  let changed = false;
  const fix = (block: StoredBlock): StoredBlock => {
    let next = block;
    const level = block.props?.level;
    if (block.type === "heading" && typeof level === "number" && level > MAX_LEVEL) {
      next = { ...next, props: { ...block.props, level: MAX_LEVEL } };
      changed = true;
    }
    if (Array.isArray(block.children) && block.children.length > 0) {
      const children = block.children.map(fix);
      if (children.some((c, i) => c !== block.children![i])) next = { ...next, children };
    }
    return next;
  };
  const result = (blocks as StoredBlock[]).map(fix);
  return changed ? result : blocks;
}
