import * as fs from 'fs';
import path from 'path';
import { logger } from '../logger';
import { clearPageCache } from '../pageCache';
import { META_DIR_NAME, toAbsoluteContentPath } from '../storage/contentStorage';
import { RENDERED_DIR_NAME } from '../renderedImage/renderedImageKinds';

/**
 * 作品ディレクトリから**実体だけ**を消す。`.meta/` は残す。
 *
 * 完全削除に使う purgeOwnFiles はディレクトリを丸ごと消すが、こちらは
 * 「実体を相手に寄せる」ためのもので、作品自体は一覧に残り続ける。
 * サムネイル（`.meta/thumbnail.webp`）はその作品固有の情報なので残す
 * （DLsite 版と FANZA 版で表紙が違うことは普通にある）。
 *
 * `.frame-thumbs` や `.meta/rendered`（psd / clip の描画マスタ）のような実体から作った
 * キャッシュは消す。実体が無くなれば作り直せず、残しても意味がない。
 *
 * 失敗は握り潰して warn に留める。ここで throw すると「DB は借り手になったのに
 * ファイルが残っている」のか「その逆」なのかを呼び出し側が判断できなくなる。
 * DB を先に更新してあるので、残ったファイルはストレージ画面に孤児として見え、
 * 再実行で回収できる。
 */
export async function purgePayloadFiles(
  dataDir: string,
  contentPath: string | null,
  id: number
): Promise<void> {
  if (contentPath !== null) {
    const ownDir = toAbsoluteContentPath(dataDir, contentPath);
    try {
      const entries = await fs.promises.readdir(ownDir, { withFileTypes: true });
      for (const entry of entries) {
        if (entry.name === META_DIR_NAME) continue;
        await fs.promises.rm(path.join(ownDir, entry.name), { recursive: true, force: true });
      }
      await fs.promises.rm(path.join(ownDir, META_DIR_NAME, RENDERED_DIR_NAME), {
        recursive: true,
        force: true
      });
    } catch (err) {
      // ディレクトリが無い場合もここに来る（冪等に扱う）
      logger.warn('duplicates', `Failed to purge payload at ${ownDir}`, { err });
    }
  }
  await clearPageCache(dataDir, id).catch((err) =>
    logger.warn('duplicates', 'clearPageCache failed', { id, err })
  );
}
