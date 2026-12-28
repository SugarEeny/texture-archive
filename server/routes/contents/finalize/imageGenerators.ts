import * as fs from 'fs';
import path from 'path';
import { iterateCbzImageBuffers } from '../../../helpers/cbzReader';
import { isArchiveFile } from '../../../helpers/archiveEntries';
import { isPageImageFileName } from '../../../helpers/renderedImage/renderedImageKinds';
import { readImageFileForSharp } from '../../../helpers/renderedImage/readImageSource';
import { RenderedImageError } from '../../../helpers/renderedImage/renderedImageError';
import { logger } from '../../../helpers/logger';

const MODULE = 'imageGenerators';

export interface ImageBufferEntry {
  fileIndex: number;
  entryIndex: number | null;
  buffer: Buffer;
  filePath: string | null;
  fileName: string | null;
}

/** cbz 内の画像を順に yield する（fileIndex は常に 0、entryIndex 連番） */
export async function* genFromCbz(cbzPath: string): AsyncGenerator<ImageBufferEntry> {
  const cbzName = path.basename(cbzPath);
  let ei = 0;
  for await (const entry of iterateCbzImageBuffers(cbzPath)) {
    yield {
      fileIndex: 0,
      entryIndex: ei++,
      buffer: entry.buffer,
      filePath: cbzName,
      fileName: entry.name
    };
  }
}

/**
 * 保存済みディレクトリ内のアーカイブ / loose 画像を fileIndex 順に yield する。
 * loose 画像は `isPageImageFileName`（sharp で直接読める画像 ∪ psd/clip）を 1 ファイル=1 ページとして
 * 扱い、`readImageFileForSharp` 経由で読む（psd/clip は描画マスタ、それ以外はファイルそのまま）。
 * psd/clip の描画に失敗した場合（{@link RenderedImageError}）は warn ログを出してそのページだけ
 * スキップし、登録処理自体は止めない。
 */
export async function* genSavedImages(dir: string): AsyncGenerator<ImageBufferEntry> {
  const savedFiles = fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isFile() && !e.name.startsWith('.'))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  for (let fi = 0; fi < savedFiles.length; fi++) {
    const fileName = savedFiles[fi].name;
    const absPath = path.join(dir, fileName);
    if (isArchiveFile(fileName)) {
      let ei = 0;
      for await (const entry of iterateCbzImageBuffers(absPath)) {
        yield {
          fileIndex: fi,
          entryIndex: ei++,
          buffer: entry.buffer,
          filePath: fileName,
          fileName: entry.name
        };
      }
    } else if (isPageImageFileName(fileName)) {
      try {
        const { buffer } = await readImageFileForSharp(absPath);
        yield { fileIndex: fi, entryIndex: null, buffer, filePath: fileName, fileName: null };
      } catch (err) {
        if (!(err instanceof RenderedImageError)) throw err;
        logger.warn(MODULE, 'Failed to render a PSD/CLIP page, skipped', {
          fileName,
          reason: err.reason,
          err
        });
      }
    }
  }
}

/** 画像を1件も yield しない空ジェネレータ（非画像コンテンツタイプ用） */
export async function* genEmpty(): AsyncGenerator<ImageBufferEntry> {}
