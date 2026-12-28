import * as fs from 'fs';
import * as path from 'path';

/** data 直下の tusd 一時ディレクトリ名 */
export const TUSD_UPLOAD_DIR_NAME = '.tusd_uploads';

/**
 * tusd が現在受信中の contentId 集合。
 * tusd（v2）は `<id>` + `<id>.info`（JSON, MetaData は先頭大文字）で管理する。
 *
 * contentId ごとに問い合わせると readdir が件数分走るため、1 回の走査で集合を返す。
 * 残骸判定のように N 件を一度に捌く用途はこちらを使う。
 */
export async function listActiveTusContentIds(tusUploadDir: string): Promise<Set<number>> {
  const names = await fs.promises.readdir(tusUploadDir).catch(() => null);
  if (!names) return new Set();

  const parsed = await Promise.all(
    names
      .filter((name) => name.endsWith('.info'))
      .map(async (infoFile) => {
        // try/catch は各ファイル単位に閉じ込める（破損ファイルはその 1 件のみスキップ）
        try {
          const raw = await fs.promises.readFile(path.join(tusUploadDir, infoFile), 'utf-8');
          return toContentId(JSON.parse(raw)?.MetaData?.contentId);
        } catch {
          return null;
        }
      })
  );

  const ids = new Set<number>();
  for (const id of parsed) if (id !== null) ids.add(id);
  return ids;
}

/** 指定 contentId のアップロードが tusd に残っているか */
export async function hasActiveTusUpload(
  tusUploadDir: string,
  contentId: number
): Promise<boolean> {
  return (await listActiveTusContentIds(tusUploadDir)).has(contentId);
}

/**
 * MetaData.contentId（文字列）を数値へ。
 * String(id) と往復一致するものだけ通し、'007' のような表記揺れは弾く
 * （元の実装が String(contentId) との完全一致で判定していた挙動を保つ）。
 */
function toContentId(raw: unknown): number | null {
  if (typeof raw !== 'string') return null;
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0 || String(id) !== raw) return null;
  return id;
}
