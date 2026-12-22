/**
 * 계정마다 쓸 수 있는 저장 공간. 사진과 파일은 문서 안에 그대로 들어가므로 용량으로 잰다.
 * 화면에서만 막는 한도다. 한도를 넘으면 새로 만들기, 사진·파일 넣기, 가져오기를 막는다.
 * 이미 있는 글을 고치고 지우는 것은 한도를 넘어도 저장해서, 쓰던 내용을 잃지 않고 공간을 비울 수 있게 한다.
 */
export const USAGE_LIMIT = 30 * 1024 * 1024;

/** 한도에 걸려 새로 만들지 못할 때 띄우는 문구 */
export const FULL_MESSAGE =
  "저장 공간 30MB를 모두 사용했습니다. 사진이나 파일을 지운 뒤 다시 시도해 주세요.";

const MB = 1024 * 1024;

/** 1MB보다 작으면 KB, 크면 소수 한 자리 MB로 쓴다. */
export function formatBytes(bytes: number): string {
  if (bytes < MB) return `${Math.max(1, Math.round(bytes / 1024))}KB`;
  const mb = bytes / MB;
  return `${mb >= 10 ? Math.round(mb) : Math.round(mb * 10) / 10}MB`;
}

/** 값을 저장할 때 차지하는 크기(JSON 글자를 UTF-8로 센 바이트) */
export function jsonBytes(value: unknown): number {
  return new TextEncoder().encode(JSON.stringify(value)).length;
}

/** 파일을 넣으면 늘어나는 크기. 문서에는 base64 글자로 들어가서 원래 크기의 4/3이 된다. */
export const embeddedBytes = (fileBytes: number) => Math.ceil(fileBytes / 3) * 4;
