/** 넣는 사진의 긴 쪽 최대 길이. 문서 폭에서 선명하게 보일 만큼이다. */
const MAX_SIDE = 1600;
const QUALITY = 0.85;

/**
 * 사진을 문서에 넣기 전에 줄인다. 긴 쪽을 1600px 이하로 맞추고 webp로 바꾼다.
 * 움직이는 GIF와 SVG는 바꾸면 망가지므로 그대로 둔다. 줄인 쪽이 더 크면 원본을 쓴다.
 */
export async function shrinkImage(file: File): Promise<Blob> {
  if (!/^image\/(jpeg|png|webp|bmp)$/.test(file.type)) return file;
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    return file;
  }
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/webp", QUALITY),
  );
  return blob && blob.size < file.size ? blob : file;
}
