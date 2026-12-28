import type { PrismaClient } from './prismaClient';
import { computeDHashPair } from './perceptualHash';
import { getImageDimensions } from './imageDimensions';
import { toSharpInput } from './bmpToPng';
import { logger } from './logger';

export interface ImageMetaSource {
  fileIndex: number;
  entryIndex: number | null;
  buffer: Buffer;
  // 明示指定があれば getImageDimensions より優先（PDF: pdfimages のネイティブ寸法を使う場合）
  width?: number;
  height?: number;
  // ファイル名アンカー（ページ削除後の再マップに使用）
  filePath?: string | null;
  fileName?: string | null;
}

const BATCH_SIZE = 50;

/**
 * 画像 Buffer から知覚ハッシュと寸法を計算して ImageMeta テーブルへ保存する。
 * 配列または AsyncIterable を受け付け、バッチサイズ単位で createMany する。
 * Buffer は 1 件処理後 GC 可能（配列版も 1 件ずつ処理する）。
 * BMP は sharp が読めないため ffmpeg で PNG にしてから計算する。
 * 個々の Buffer 計算失敗はスキップ（warn ログのみ）。createMany 失敗時も throw しない。
 * onProgress(done) は 1 件処理（成功・失敗問わず）するたびに呼ばれる。
 */
export async function persistImageMetas(
  db: PrismaClient,
  contentId: number,
  sources: ImageMetaSource[] | AsyncIterable<ImageMetaSource>,
  onProgress?: (done: number) => void
): Promise<void> {
  const batch: {
    contentId: number;
    fileIndex: number;
    entryIndex: number | null;
    pHash64: string;
    pHash256: string;
    width: number | null;
    height: number | null;
    filePath: string | null;
    fileName: string | null;
  }[] = [];

  // 同一呼び出し内の (filePath, fileName) 重複スキップ（2倍化 cbz 対策）
  // fileName=null の場合（PDF / files モード）は各ソースが別物のためスキップしない
  const seenFileNames = new Set<string>();
  let doneCount = 0;

  async function flushBatch() {
    if (batch.length === 0) return;
    try {
      await db.imageMeta.createMany({ data: batch });
    } catch (err) {
      logger.warn('imageMeta', `createMany failed contentId=${contentId}`, { err });
      batch.length = 0;
      return;
    }

    batch.length = 0;
  }

  for await (const src of sources) {
    if (src.fileName != null) {
      const seenKey = `${src.filePath ?? ''}\x00${src.fileName}`;
      if (seenFileNames.has(seenKey)) {
        logger.warn('imageMeta', `duplicate fileName skipped contentId=${contentId}`, {
          filePath: src.filePath,
          fileName: src.fileName
        });
        continue;
      }
      seenFileNames.add(seenKey);
    }

    try {
      // sharp は BMP を読めないので、ハッシュ・寸法の前に 1 回だけ PNG にする
      const buffer = await toSharpInput(src.buffer);
      const { hash64: pHash64, hash256: pHash256 } = await computeDHashPair(buffer);
      const { width, height } =
        src.width != null && src.height != null
          ? { width: src.width, height: src.height }
          : await getImageDimensions(buffer);
      batch.push({
        contentId,
        fileIndex: src.fileIndex,
        entryIndex: src.entryIndex,
        pHash64,
        pHash256,
        width,
        height,
        filePath: src.filePath ?? null,
        fileName: src.fileName ?? null
      });
    } catch (err) {
      logger.warn(
        'imageMeta',
        `compute failed contentId=${contentId} fileIndex=${src.fileIndex} entryIndex=${src.entryIndex}`,
        { err }
      );
    }

    if (batch.length >= BATCH_SIZE) await flushBatch();
    // 失敗スキップ件も含めて done をカウントする
    onProgress?.(++doneCount);
  }

  await flushBatch();
}
