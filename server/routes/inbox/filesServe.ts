import fs from 'fs';
import path from 'path';
import type { Router } from 'express';
import type { PrismaClient } from '../../helpers/prismaClient';
import { asyncHandler } from '../../helpers/asyncHandler';
import { HttpError } from '../../helpers/HttpError';
import { parseCollectedId } from './collectedDto';
import { parseKindQuery } from '../../helpers/inbox/files/kindQuery';
import { pickRepresentativeSet } from '../../helpers/inbox/files/representativeSet';
import { fileSetDir, storedFilePrefix } from '../../helpers/inbox/files/fileSetPaths';

/**
 * `GET /inbox/collected/:id/files/:index` — 完了済み束の index 番目を配る（プレビュー用。音声・動画は Range 要求に sendFile が 206 で応じる）。
 *
 * 認可はルータ先頭の requireAdmin（`index.ts`）に乗る。
 */

/**
 * 配信用の Content-Type（保存名の拡張子→型）。**閉じた表**（サムネイル配信と同じ流儀。
 * `collectedThumbnailContentType` を使い回さないのは、あちらはラスタ画像専用で txt を
 * 表現できないため）。表に無い拡張子は octet-stream へ倒さず 404。
 * 音声・動画は記事プレビューの再生用で、拡張子は `sniffMediaFormat` が決める保存名の全種
 */
const FILE_CONTENT_TYPE_BY_EXT: ReadonlyMap<string, string> = new Map([
  ['.png', 'image/png'],
  ['.jpeg', 'image/jpeg'],
  ['.webp', 'image/webp'],
  ['.gif', 'image/gif'],
  ['.txt', 'text/plain; charset=utf-8'],
  ['.mp3', 'audio/mpeg'],
  ['.wav', 'audio/wav'],
  ['.flac', 'audio/flac'],
  ['.m4a', 'audio/mp4'],
  ['.ogg', 'audio/ogg'],
  ['.mp4', 'video/mp4'],
  ['.m4v', 'video/mp4'],
  ['.mov', 'video/quicktime'],
  ['.webm', 'video/webm'],
  ['.mkv', 'video/x-matroska']
]);

function fileContentType(fileName: string): string | null {
  return FILE_CONTENT_TYPE_BY_EXT.get(path.extname(fileName)) ?? null;
}

/** `:index` パスパラメータ。`parseCollectedId` と同じ「10進の非負整数のみ」を別名で持つ（意味が違う値なので使い回さない） */
function parseFileIndex(raw: unknown): number | null {
  return typeof raw === 'string' && /^\d+$/.test(raw) ? Number(raw) : null;
}

export function registerCollectedFileServeRoute(router: Router, db: PrismaClient, dataDir: string) {
  router.get(
    '/inbox/collected/:id/files/:index',
    asyncHandler(async (req, res) => {
      const id = parseCollectedId(req.params.id);
      const index = parseFileIndex(req.params.index);
      if (id === null || index === null) throw new HttpError(404, '作品ファイルが見つかりません');

      // `?kind=` があればその kind の束。無ければ代表の束（images 優先。`representativeSet.ts`）。
      // 知らない kind は他の「見つからない」と同じく 404
      const kind = parseKindQuery(req.query.kind);
      if (kind === 'invalid') throw new HttpError(404, '作品ファイルが見つかりません');
      const completeSets = await db.collectedFileSet.findMany({
        where: { collectedId: id, state: 'complete', ...(kind === null ? {} : { kind }) }
      });
      const set = pickRepresentativeSet(completeSets, 'complete');
      // 束が無い / 取り込み済み（実体を消してある）/ index が範囲外はまとめて 404
      if (!set || set.importedAt !== null || index < 0 || index >= set.fileCount) {
        throw new HttpError(404, '作品ファイルが見つかりません');
      }

      const dir = fileSetDir(dataDir, set.id);
      let names: string[];
      try {
        names = await fs.promises.readdir(dir);
      } catch {
        throw new HttpError(404, '作品ファイルが見つかりません');
      }
      const name = names.find((n) => n.startsWith(storedFilePrefix(index)));
      if (name === undefined) throw new HttpError(404, '作品ファイルが見つかりません');

      const contentType = fileContentType(name);
      if (contentType === null) throw new HttpError(404, '作品ファイルが見つかりません');

      const absolutePath = path.join(dir, name);
      // 実体が無ければ 404（sendFile に任せると ENOENT が 500 に化ける）。同期 fs は使わない
      const exists = await fs.promises.stat(absolutePath).then(
        () => true,
        () => false
      );
      if (!exists) throw new HttpError(404, '作品ファイルが見つかりません');

      res.sendFile(absolutePath, {
        cacheControl: false,
        // '.inbox' がドット始まりなので既定（ignore）だと express が黙って 404 にする（thumbnail.ts と同じ）
        dotfiles: 'allow',
        headers: {
          'Content-Type': contentType,
          'X-Content-Type-Options': 'nosniff',
          'Cache-Control': 'no-cache'
        }
      });
    })
  );
}
