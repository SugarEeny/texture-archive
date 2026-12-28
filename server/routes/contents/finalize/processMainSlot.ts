import path from 'path';
import type { Response } from 'express';
import type { PrismaClient } from '../../../helpers/prismaClient';
import {
  buildMetaDir,
  ensureDir,
  saveContentFiles,
  archiveImagesToCbz,
  toDataRelativePath
} from '../../../helpers/storage';
import { createContentFiles } from '../../../helpers/contentFiles';
import { isImageContentType } from '../../../helpers/finalizeValidation';
import { persistImageMetas } from '../../../helpers/imageMetaCompute';
import {
  carryBookmarksAfterReupload,
  type CarryTarget
} from '../../../helpers/bookmarkCarry/carryAfterReupload';
import type { BookmarkCarryResult } from '../../../helpers/bookmarkCarry/bookmarkCarryTypes';
import type { BookmarkCarrySnapshot } from '../../../helpers/bookmarkCarry/snapshotBookmarkCarry';
import { finalizePdfContent } from '../../../helpers/pdf/finalizePdfContent';
import { generateVideoThumbnailIfMissing } from '../../../helpers/video/finalizeVideoThumbnail';
import { generateRenderedThumbnailIfMissing } from '../../../helpers/renderedImage/finalizeRenderedThumbnail';
import { writeFinalizeEvent, makeHashProgress } from '../../../helpers/finalizeStream';
import type { StepCode } from '../../../helpers/finalizeStream';
import { genFromCbz, genSavedImages, genEmpty } from './imageGenerators';
import { countHashTargets } from './slotCounters';

export interface MainSlotParams {
  db: PrismaClient;
  dataDir: string;
  res: Response;
  contentId: number;
  content: { thumbnailPath: string | null };
  basePath: string;
  tempFiles: { path: string; originalName: string }[];
  slotContentTypeId: string | undefined;
  isPdfSlot: boolean;
  allImages: boolean;
  /** 付け替え前のブックマーク・ファイル・ImageMeta（上げ直しでなければ null） */
  carrySnapshot: BookmarkCarrySnapshot | null;
  selfUserId: string;
  slotOrdinal: number;
  slotCount: number;
  writeProgress: (step: StepCode, extras?: { done?: number; total?: number }) => void;
}

/** メインスロット（slot_0）の通常経路: 保存 → メタ永続化 → ブックマークの付け替え */
export async function processMainSlot(params: MainSlotParams): Promise<BookmarkCarryResult | null> {
  const {
    db,
    dataDir,
    res,
    contentId,
    content,
    basePath,
    tempFiles,
    slotContentTypeId,
    isPdfSlot,
    allImages,
    carrySnapshot,
    selfUserId,
    slotOrdinal,
    slotCount,
    writeProgress
  } = params;

  let savedPath: string;
  if (isPdfSlot) {
    writeProgress('pdf_saving');
    savedPath = await saveContentFiles(basePath, tempFiles);
  } else if (allImages && tempFiles.length > 0) {
    writeProgress('archiving');
    savedPath = await archiveImagesToCbz(basePath, tempFiles);
  } else {
    writeProgress('saving');
    savedPath = await saveContentFiles(basePath, tempFiles);
  }

  const emitHash = (done: number, total: number, ord: number, cnt: number) =>
    writeFinalizeEvent(res, {
      type: 'progress',
      step: 'hashing',
      done,
      total,
      slotOrdinal: ord,
      slotCount: cnt
    });

  const hashTotal =
    !isPdfSlot && isImageContentType(slotContentTypeId) ? await countHashTargets(savedPath) : 0;
  const onHashProgress =
    hashTotal > 0 ? makeHashProgress(emitHash, hashTotal, slotOrdinal, slotCount) : undefined;

  await db.content.update({
    where: { id: contentId },
    data: { path: toDataRelativePath(dataDir, savedPath) }
  });
  await createContentFiles(contentId, savedPath, slotContentTypeId, db);

  if (isPdfSlot) {
    const pdfFilePath = path.join(savedPath, tempFiles[0].originalName);
    const metaDir = buildMetaDir(basePath);
    ensureDir(metaDir);
    await finalizePdfContent({
      db,
      contentId,
      pdfFilePath,
      thumbDir: metaDir,
      dataDir,
      existingThumbnailPath: content.thumbnailPath,
      onAnalyzing: () => writeProgress('pdf_analyzing'),
      onThumbnail: () => writeProgress('thumbnail'),
      buildHashProgress: (total) => makeHashProgress(emitHash, total, slotOrdinal, slotCount)
    });
  } else if (allImages) {
    const cbzPath = path.join(savedPath, 'content.cbz');
    // 上げ直しでは旧ページの行が残ると一意制約で新しい行が捨てられる（ファイル並びは重複する）ので先に消す
    await db.imageMeta.deleteMany({ where: { contentId } });
    await persistImageMetas(db, contentId, genFromCbz(cbzPath), onHashProgress);
  } else {
    await db.imageMeta.deleteMany({ where: { contentId } });
    const imageGen = isImageContentType(slotContentTypeId) ? genSavedImages(savedPath) : genEmpty();
    await persistImageMetas(db, contentId, imageGen, onHashProgress);
    if (isImageContentType(slotContentTypeId)) {
      await generateRenderedThumbnailIfMissing({
        db,
        dataDir,
        contentId,
        savedPath,
        existingThumbnailPath: content.thumbnailPath,
        onThumbnail: () => writeProgress('thumbnail')
      });
    }
  }

  if (slotContentTypeId === 'video') {
    await generateVideoThumbnailIfMissing({
      db,
      dataDir,
      contentId,
      existingThumbnailPath: content.thumbnailPath,
      onThumbnail: () => writeProgress('thumbnail')
    });
  }

  if (!carrySnapshot) return null;
  const target: CarryTarget = isPdfSlot
    ? { kind: 'file' }
    : allImages
      ? { kind: 'cbz', cbzPath: path.join(savedPath, 'content.cbz') }
      : isImageContentType(slotContentTypeId)
        ? { kind: 'loose', dir: savedPath }
        : { kind: 'file' };
  return carryBookmarksAfterReupload({
    db,
    contentId,
    snapshot: carrySnapshot,
    target,
    selfUserId,
    dataDir
  });
}
