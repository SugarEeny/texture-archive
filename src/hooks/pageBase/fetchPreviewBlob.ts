/** プレビュー URL の本体を取る。応答が成功でない（404 の JSON 本文など）ときは失敗として null */
export async function fetchPreviewBlob(previewUrl: string): Promise<Blob | null> {
  if (!previewUrl) return null;
  try {
    const res = await fetch(previewUrl);
    if (!res.ok) return null;
    return await res.blob();
  } catch {
    return null;
  }
}
