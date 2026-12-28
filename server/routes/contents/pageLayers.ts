/**
 * psd レイヤーパネルの API（手順9）。ページが psd（作品形式 image の1ファイル）の
 * ときだけ使える3本:
 * - `GET .../layers` … レイヤーの木（DTO、`pageLayersDto.ts`）
 * - `GET .../layers/thumbs` … サムネイルスプライト（WebP）
 * - `GET .../layers/composite?f=<flip>` … 表示を反転させた合成（WebP）
 *
 * 保存・抽出・合成そのものは `server/helpers/psd/` 側（手順7〜8）の担当で、
 * ここは HTTP の皮（作品・ページの解決、`f` の検証、ETag、エラーの変換、中断）だけを持つ。
 *
 * ## 作品・ページの解決は page.ts と同じ形（意図的に共通化しない）
 * `resolvePageLocation`・視聴制限（`createContentAccessGuard`、`server/index.ts` が
 * `/api/contents/:id` に自動で掛ける）・作品形式の判定は `page.ts` と同じだが、
 * その ~25行はここへコピーしている。psd ページはさらに「entryIndex が無い単一ファイル
 * かつ拡張子が .psd」という追加条件を持つため、無理に共有すると条件分岐が増えて
 * 双方が読みにくくなる。共通化は副次改善として別途行う想定（指示どおり今回は見送り）
 *
 * ## ETag は stat だけで計算する
 * ファイルの `mtimeMs-size` と `LAYERS_VERSION`（+ composite は `f`）だけから ETag を
 * 作り、一致すれば抽出・合成（重い処理）を一切呼ばずに 304 を返す
 *
 * ## 中断
 * `res.on('close')` で `AbortController` を abort し、signal を各 store 関数へ渡す。
 * 中断由来の AbortError は応答を書かずに終える（クライアントは既に居ないため）。
 * `errorHandler` の 500 ログを汚さないよう、ここで明示的に握って `next` へ渡さない
 */
import { Router } from 'express';
import fs from 'fs/promises';
import path from 'path';
import type { PrismaClient } from '../../helpers/prismaClient';
import { asyncHandler } from '../../helpers/asyncHandler';
import { HttpError } from '../../helpers/HttpError';
import { resolvePageLocation, isViewableContentType } from '../../helpers/viewerPaging';
import { withRenderedImageHttpError } from '../../helpers/renderedImage/renderedImageHttp';
import { decodeLayerFlips, encodeLayerFlips } from '../../helpers/psd/layerFlips';
import {
  getPsdLayerTree,
  getPsdLayerThumbsPath,
  LAYERS_VERSION,
  type PersistedNode
} from '../../helpers/psd/psdLayerStore';
import { getPsdLayerComposite, PsdLayerFlipError } from '../../helpers/psd/psdLayerComposite';
import type { PsdLayerNodeDto, PsdPageLayersResponse } from './pageLayersDto';

function isAbortError(error: unknown): boolean {
  return error instanceof Error && error.name === 'AbortError';
}

function parseId(raw: unknown): number {
  const id = parseInt(raw as string, 10);
  if (Number.isNaN(id)) throw new HttpError(400, 'Invalid id');
  return id;
}

function parsePageNumber(raw: unknown): number {
  const n = parseInt(raw as string, 10);
  if (Number.isNaN(n) || n < 1) throw new HttpError(400, 'Invalid page number');
  return n;
}

interface ResolvedPsdPage {
  absPath: string;
}

/** 作品・ページを解決し、psd の単一ファイルページであることまで確かめる
 * （page.ts と同じ形。クラス冒頭 JSDoc「意図的に共通化しない」参照） */
async function resolvePsdPage(
  db: PrismaClient,
  dataDir: string,
  id: number,
  n: number
): Promise<ResolvedPsdPage> {
  const content = await db.content.findUnique({
    where: { id },
    select: {
      contentTypeId: true,
      path: true,
      deletedAt: true,
      contentFiles: {
        select: { fileIndex: true, fileName: true, length: true },
        orderBy: { fileIndex: 'asc' }
      }
    }
  });
  if (!content || content.deletedAt) throw new HttpError(404, 'Content not found');
  if (!isViewableContentType(content.contentTypeId)) {
    throw new HttpError(400, 'Unsupported content type for viewer');
  }

  let location;
  try {
    location = resolvePageLocation(content, n, dataDir);
  } catch (e) {
    throw new HttpError(404, (e as Error).message);
  }

  // manga/cg/pdf（entryIndex あり）・image 内の jpg/png/clip（拡張子が .psd でない）は対象外
  if (
    location.entryIndex !== null ||
    path.extname(location.absolutePath).toLowerCase() !== '.psd'
  ) {
    throw new HttpError(404, 'このページは psd ではありません');
  }

  return { absPath: location.absolutePath };
}

async function statOrNotFound(absPath: string): Promise<{ mtimeMs: number; size: number }> {
  try {
    const stat = await fs.stat(absPath);
    return { mtimeMs: stat.mtimeMs, size: stat.size };
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') throw new HttpError(404, 'File not found');
    throw e;
  }
}

/** `f` を検証して反転集合にする（呼び出し側で 400 にできるよう HttpError で投げる）。
 * 1. decodeLayerFlips が投げたら 400
 * 2. 正規形でなければ（encode(decode(f)) !== f）400
 * （`layerFlips.ts` の JSDoc に書かれている、まさにこのチェックの実装） */
function parseFlips(fRaw: string): ReadonlySet<number> {
  let flips: Set<number>;
  try {
    flips = decodeLayerFlips(fRaw);
  } catch (e) {
    throw new HttpError(400, (e as Error).message);
  }
  let reEncoded: string;
  try {
    reEncoded = encodeLayerFlips(flips);
  } catch (e) {
    throw new HttpError(400, (e as Error).message);
  }
  if (reEncoded !== fRaw) {
    throw new HttpError(400, '反転の符号化が正規形ではありません');
  }
  return flips;
}

function countNodes(nodes: readonly PersistedNode[]): number {
  let count = 0;
  for (const node of nodes) {
    count += 1;
    if (node.kind === 'group') count += countNodes(node.children);
  }
  return count;
}

/** 下から上（保存形式）→ 上から順（DTO）に反転しながら変換する。
 * `thumb`（スプライトのセル番号）は id と同じ値を使う（`psdLayerSprite.ts` の設計:
 * セルは id をそのままインデックスにした密なグリッドのため） */
function toDto(nodes: readonly PersistedNode[]): PsdLayerNodeDto[] {
  return [...nodes].reverse().map((node) => {
    const dto: PsdLayerNodeDto = {
      id: node.id,
      name: node.name,
      kind: node.kind,
      visible: node.visible,
      renderable: node.renderable,
      clipped: node.clipping,
      thumb: node.id
    };
    if (node.kind === 'group') dto.children = toDto(node.children);
    return dto;
  });
}

export function createContentsPageLayersRouter(db: PrismaClient, dataDir: string) {
  const router = Router();

  router.get(
    '/contents/:id/page/:n/layers',
    asyncHandler(async (req, res) => {
      const id = parseId(req.params.id);
      const n = parsePageNumber(req.params.n);
      const { absPath } = await resolvePsdPage(db, dataDir, id, n);

      const stat = await statOrNotFound(absPath);
      const etag = `"${id}-${n}-${stat.mtimeMs}-${stat.size}-v${LAYERS_VERSION}"`;
      if (req.headers['if-none-match'] === etag) {
        res.status(304).end();
        return;
      }
      res.setHeader('ETag', etag);
      res.setHeader('Cache-Control', 'private, no-cache');

      const controller = new AbortController();
      res.on('close', () => controller.abort());

      let layers;
      try {
        layers = await withRenderedImageHttpError(() =>
          getPsdLayerTree(absPath, { signal: controller.signal })
        );
      } catch (error) {
        if (isAbortError(error)) return;
        throw error;
      }

      const body: PsdPageLayersResponse = {
        stamp: `${stat.mtimeMs}-${stat.size}`,
        nodeCount: countNodes(layers.nodes),
        thumbs: { columns: layers.thumbsColumns },
        layers: toDto(layers.nodes)
      };
      res.json(body);
    })
  );

  router.get(
    '/contents/:id/page/:n/layers/thumbs',
    asyncHandler(async (req, res) => {
      const id = parseId(req.params.id);
      const n = parsePageNumber(req.params.n);
      const { absPath } = await resolvePsdPage(db, dataDir, id, n);

      const stat = await statOrNotFound(absPath);
      const etag = `"${id}-${n}-${stat.mtimeMs}-${stat.size}-v${LAYERS_VERSION}-thumbs"`;
      if (req.headers['if-none-match'] === etag) {
        res.status(304).end();
        return;
      }

      const controller = new AbortController();
      res.on('close', () => controller.abort());

      let thumbsPath: string;
      try {
        thumbsPath = await withRenderedImageHttpError(() =>
          getPsdLayerThumbsPath(absPath, { signal: controller.signal })
        );
      } catch (error) {
        if (isAbortError(error)) return;
        throw error;
      }

      res.setHeader('ETag', etag);
      res.setHeader('Cache-Control', 'private, no-cache');
      res.setHeader('Content-Type', 'image/webp');
      // 置き場（.meta/rendered/...）にドットで始まるディレクトリを含むため、
      // send の既定 dotfiles:'ignore'（隠しファイル扱いで 404 にする）を明示的に許可する
      res.sendFile(thumbsPath, { dotfiles: 'allow' });
    })
  );

  router.get(
    '/contents/:id/page/:n/layers/composite',
    asyncHandler(async (req, res) => {
      const id = parseId(req.params.id);
      const n = parsePageNumber(req.params.n);
      const fRaw = typeof req.query.f === 'string' ? req.query.f : '';
      const flips = parseFlips(fRaw);

      const { absPath } = await resolvePsdPage(db, dataDir, id, n);

      const stat = await statOrNotFound(absPath);
      const etag = `"${id}-${n}-${stat.mtimeMs}-${stat.size}-v${LAYERS_VERSION}-${fRaw}"`;
      if (req.headers['if-none-match'] === etag) {
        res.status(304).end();
        return;
      }

      const controller = new AbortController();
      res.on('close', () => controller.abort());

      let webp: Buffer;
      try {
        webp = await withRenderedImageHttpError(() =>
          getPsdLayerComposite(absPath, flips, { signal: controller.signal })
        );
      } catch (error) {
        if (isAbortError(error)) return;
        if (error instanceof PsdLayerFlipError) throw new HttpError(400, error.message);
        throw error;
      }

      res.setHeader('ETag', etag);
      res.setHeader('Cache-Control', 'private, no-cache');
      res.setHeader('Content-Type', 'image/webp');
      res.send(webp);
    })
  );

  return router;
}
