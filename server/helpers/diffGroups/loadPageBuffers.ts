import { openSharp } from '../openSharp';
import { readCbzPage } from '../cbzReader';
import { logger } from '../logger';
import { readImageFileForSharp } from '../renderedImage/readImageSource';
import { DIFF_DECODE_CONCURRENCY, DIFF_WORK_SIZE } from './diffGroupConstants';
import type { DiffFamily, FamilyMember } from './resolveFamily';
import type { FamilyPage } from './types';

/**
 * 1 ページを `DIFF_WORK_SIZE × DIFF_WORK_SIZE` のグレースケール raw（長さ size²）に
 * デコードする関数の型。テストで差し替える。
 */
export type PageDecoder = (
  page: FamilyPage,
  member: FamilyMember,
  containerAbsPath: string
) => Promise<Uint8Array>;

/**
 * 既定のデコーダ。entryIndex があれば cbz の該当エントリだけをランダムアクセスで読み、
 * 無ければコンテナ自体（image 種別の 1 ファイル）を読む。
 * image 種別の 1 ファイルが psd/clip の場合は `readImageFileForSharp` が描画マスタ
 * （webp/png）へ差し替えて返すため、sharp がそのまま decode できる（cbz には psd/clip を
 * 入れない設計なので、entryIndex ありの経路では常に sharp が直接読める画像のみ）。
 */
export const decodePageToWorkImage: PageDecoder = async (page, _member, containerAbsPath) => {
  const buffer =
    page.entryIndex != null
      ? (await readCbzPage(containerAbsPath, page.entryIndex)).buffer
      : (await readImageFileForSharp(containerAbsPath)).buffer;
  return openSharp(buffer)
    .resize(DIFF_WORK_SIZE, DIFF_WORK_SIZE, { fit: 'fill' })
    .greyscale()
    .raw()
    .toBuffer();
};

export interface LoadPageBuffersDeps {
  decodePage?: PageDecoder;
  /** ページのコンテナ絶対パスを返す。fileName が無い等で解決できなければ null（DB を知らないのでここで注入する） */
  containerPathOf: (page: FamilyPage) => string | null;
}

/**
 * 候補になったページ（`pages` の添字集合）だけをデコードし、添字 → raw の Map を返す。
 *
 * 候補ページだけを読む（漫画の大半はデコードゼロ）。並列は `DIFF_DECODE_CONCURRENCY`
 * のワーカープール（`runFingerprintBackfill.ts` と同じ「1 件終わったら次を取る」形。
 * chunk + Promise.all だと遅い 1 本が同じ塊の速いものを待たせる）。
 *
 * ランダムアクセス（`readCbzPage`）の上乗せは 1 cbz あたり ~6.6ms（`archiveEntries.ts`
 * の実測）で、1 枚のデコード 16〜24ms より小さいので `readCbzPage` 一本にした。
 * 候補が総ページの半分を超える家族が実データで見つかったら、`iterateCbzImageBuffers`
 * の 1 パス（cbz を開き直さず全ページを順に読む）へ切り替える余地がある。
 *
 * 1 枚の失敗（デコード例外・コンテナ未解決）は warn して飛ばす（Map に入れない。
 * そのページを含むペアは比較しない）。**PDF-backed のページは常にデコードしない**
 * （ImageMeta の pHash が空なので前段候補には残らないはずだが、`readCbzPage` に
 * .pdf を渡す経路を原理的に塞ぐ最後の砦）。
 */
export async function loadPageBuffers(
  pages: readonly FamilyPage[],
  indices: ReadonlySet<number>,
  family: DiffFamily,
  deps: LoadPageBuffersDeps
): Promise<Map<number, Uint8Array>> {
  const decode = deps.decodePage ?? decodePageToWorkImage;
  const memberByContentId = new Map(family.members.map((m) => [m.contentId, m]));
  const result = new Map<number, Uint8Array>();

  const targets = [...indices];
  let cursor = 0;
  let pdfSkipped = 0;

  const worker = async (): Promise<void> => {
    for (;;) {
      const pos = cursor++;
      if (pos >= targets.length) return;
      const idx = targets[pos];
      const page = pages[idx];
      const member = memberByContentId.get(page.contentId);
      const logCtx = {
        contentId: page.contentId,
        fileIndex: page.fileIndex,
        entryIndex: page.entryIndex
      };

      if (!member) {
        logger.warn('diffGroups', 'Skipped a candidate page outside the content family', logCtx);
        continue;
      }
      const containerAbsPath = deps.containerPathOf(page);
      if (!containerAbsPath) {
        logger.warn('diffGroups', 'Could not resolve the container path, page skipped', logCtx);
        continue;
      }
      if (containerAbsPath.toLowerCase().endsWith('.pdf')) {
        pdfSkipped++;
        continue;
      }

      try {
        const raw = await decode(page, member, containerAbsPath);
        result.set(idx, raw);
      } catch (err) {
        logger.warn('diffGroups', 'Failed to decode a page', {
          ...logCtx,
          err: err instanceof Error ? err.message : String(err)
        });
      }
    }
  };

  const workers = Math.min(DIFF_DECODE_CONCURRENCY, targets.length);
  await Promise.all(Array.from({ length: workers }, () => worker()));
  if (pdfSkipped > 0) {
    // 計算側が PDF-backed のメンバーを前段から外しているので、ここへ来るのは想定外。1 回だけ知らせる
    logger.warn('diffGroups', 'Skipped PDF-backed pages', {
      rootId: family.rootId,
      skipped: pdfSkipped
    });
  }
  return result;
}
