import { readAppSettings } from '../appSettings';
import { checkUploadAllowed, diskFreeBytes, type CheckUploadAllowedResult } from './uploadLimits';

/**
 * アップロード作成時のディスク空き判定に使う外部依存。
 *
 * `getFreeBytes` をテストで固定値（または null）を返す関数に差し替えることで、
 * 実際の `statfs` を叩かずに 507 / ok の分岐を固定できる
 * （`server/helpers/inbox/files/stageFileSet.ts` の `StageFileSetDeps` と同じ注入パターン）。
 */
export interface UploadGateDeps {
  getFreeBytes: (dataDir: string) => Promise<number | null>;
}

export const defaultUploadGateDeps: UploadGateDeps = {
  getFreeBytes: diskFreeBytes
};

/**
 * `data/settings.json` の `uploads` 設定と実ディスクの空きから、このアップロード作成を
 * 受け付けてよいか判定する。中継の2口（作品のアップロード `upload.ts` / 作品ファイルの
 * 受信 `inbox/uploadsCreate.ts`）が共有する。
 *
 * 設定は再起動なしで次のアップロードから効かせるため、呼び出しのたびに読み直す
 * （プロセス起動時にメモリへ固定しない）。
 */
export async function evaluateUploadCreate(
  dataDir: string,
  length: number,
  deps: Partial<UploadGateDeps> = {}
): Promise<CheckUploadAllowedResult> {
  const { getFreeBytes } = { ...defaultUploadGateDeps, ...deps };
  const [settings, freeBytes] = await Promise.all([
    readAppSettings(dataDir),
    getFreeBytes(dataDir)
  ]);
  return checkUploadAllowed({
    length,
    maxFileBytes: settings.uploads.maxFileBytes,
    freeBytes,
    diskReserveBytes: settings.uploads.diskReserveBytes
  });
}
