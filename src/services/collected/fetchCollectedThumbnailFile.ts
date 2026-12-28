import { fetchPreviewBlob } from '../../hooks/pageBase/fetchPreviewBlob';

/** 配信口の Content-Type（png / jpeg / webp / gif に固定）→ File 名の拡張子 */
const EXTENSION_BY_TYPE: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif'
};

/**
 * 採録サムネイルの配信口から画像を取り、既存の POST /thumbnail 経路（File）に乗せられる形にする。
 * 取れなかった（404 / 通信失敗 / 空）ときは null。Cookie セッション専用の口なので同一オリジンで叩く
 */
export async function fetchCollectedThumbnailFile(url: string): Promise<File | null> {
  const blob = await fetchPreviewBlob(url);
  if (!blob || blob.size === 0) return null;
  const ext = EXTENSION_BY_TYPE[blob.type] ?? 'img';
  return new File([blob], `thumbnail.${ext}`, { type: blob.type });
}
