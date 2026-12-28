import path from 'path';
import type { Response } from 'express';
import type { PrismaClient } from '../../../helpers/prismaClient';
import {
  buildContentPath,
  buildMetaDir,
  ensureDir,
  saveContentFiles,
  archiveImagesToCbz,
  toDataRelativePath
} from '../../../helpers/storage';
import { createContentFiles } from '../../../helpers/contentFiles';
import { isImageContentType } from '../../../helpers/finalizeValidation';
import { persistImageMetas } from '../../../helpers/imageMetaCompute';
import { syncCreators, syncTags } from '../../../helpers/syncAssignments';
import { finalizePdfContent } from '../../../helpers/pdf/finalizePdfContent';
import { generateVideoThumbnailIfMissing } from '../../../helpers/video/finalizeVideoThumbnail';
import { generateRenderedThumbnailIfMissing } from '../../../helpers/renderedImage/finalizeRenderedThumbnail';
import { writeFinalizeEvent, makeHashProgress } from '../../../helpers/finalizeStream';
import type { StepCode } from '../../../helpers/finalizeStream';
import { genFromCbz, genSavedImages, genEmpty } from './imageGenerators';
import { countHashTargets } from './slotCounters';

export interface VariantSlotInput {
  label?: string;
  contentTypeId?: string;
  maturityRatingId?: string | null;
  score?: number | null;
  creators?: { id?: number | null; name?: string; roleId?: string }[];
  tags?: { id?: number | null; name?: string }[];
}

export interface VariantSlotParams {
  db: PrismaClient;
  dataDir: string;
  res: Response;
  /** 親コンテンツ ID */
  contentId: number;
  parentTitle: string;
  slot: VariantSlotInput;
  contentTypeId: string | undefined;
  slotContentTypeId: string | undefined;
  tempFiles: { path: string; originalName: string }[];
  isPdfSlot: boolean;
  allImages: boolean;
  slotOrdinal: number;
  slotCount: number;
  writeProgress: (step: StepCode, extras?: { done?: number; total?: number }) => void;
}

/**
 * バリアントスロットの通常経路: Content 行を先に作成し、自身の ID で basePath を解決して保存する。
 * （順序制約: buildContentPath(variantId) は parentContentId が設定された行が必要）
 * @returns 作成したバリアント Content の ID
 */
export async function processVariantSlot(params: VariantSlotParams): Promise<number> {
  const {
    db,
    dataDir,
    res,
    contentId,
    parentTitle,
    slot,
    contentTypeId,
    slotContentTypeId,
    tempFiles,
    isPdfSlot,
    allImages,
    slotOrdinal,
    slotCount,
    writeProgress
  } = params;

  // 1. Content 行を先に作成（path は後で更新）
  const childContent = await db.content.create({
    data: {
      title: parentTitle,
      parentContentId: contentId,
      // 名前未設定は null。リテラルを入れると表示側の自動採番（main / variantN。
      // docs/design_system.md §8.1）が効かず、無名バリアントが全部同じ 'variant' になる
      label: slot.label || null,
      contentTypeId: slotContentTypeId || contentTypeId || 'other',
      maturityRatingId: slot.maturityRatingId || null,
      score: slot.score ?? null
    }
  });

  // 2. variant-aware buildContentPath でバリアント自身の dir を解決
  const variantBasePath = await buildContentPath(childContent.id, dataDir, db);
  ensureDir(variantBasePath);

  // 3. ファイルを variantBasePath に保存
  let savedPath: string;
  if (isPdfSlot) {
    writeProgress('pdf_saving');
    savedPath = await saveContentFiles(variantBasePath, tempFiles);
  } else if (allImages && tempFiles.length > 0) {
    writeProgress('archiving');
    savedPath = await archiveImagesToCbz(variantBasePath, tempFiles);
  } else {
    writeProgress('saving');
    savedPath = await saveContentFiles(variantBasePath, tempFiles);
  }

  // 4. Content.path を更新
  await db.content.update({
    where: { id: childContent.id },
    data: { path: toDataRelativePath(dataDir, savedPath) }
  });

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

  await createContentFiles(childContent.id, savedPath, slotContentTypeId, db);
  if (isPdfSlot) {
    const pdfFilePath = path.join(savedPath, tempFiles[0].originalName);
    const metaDir = buildMetaDir(variantBasePath);
    ensureDir(metaDir);
    await finalizePdfContent({
      db,
      contentId: childContent.id,
      pdfFilePath,
      thumbDir: metaDir,
      dataDir,
      existingThumbnailPath: null,
      onAnalyzing: () => writeProgress('pdf_analyzing'),
      onThumbnail: () => writeProgress('thumbnail'),
      buildHashProgress: (total) => makeHashProgress(emitHash, total, slotOrdinal, slotCount)
    });
  } else if (allImages) {
    const cbzPath = path.join(savedPath, 'content.cbz');
    await persistImageMetas(db, childContent.id, genFromCbz(cbzPath), onHashProgress);
  } else {
    const imageGen = isImageContentType(slotContentTypeId) ? genSavedImages(savedPath) : genEmpty();
    await persistImageMetas(db, childContent.id, imageGen, onHashProgress);
    if (isImageContentType(slotContentTypeId)) {
      await generateRenderedThumbnailIfMissing({
        db,
        dataDir,
        contentId: childContent.id,
        savedPath,
        existingThumbnailPath: null,
        onThumbnail: () => writeProgress('thumbnail')
      });
    }
  }
  // バリアントのサムネはクライアントが finalize の後に送る。選ばれていればそちらで上書きされる
  if (slotContentTypeId === 'video') {
    await generateVideoThumbnailIfMissing({
      db,
      dataDir,
      contentId: childContent.id,
      existingThumbnailPath: null,
      onThumbnail: () => writeProgress('thumbnail')
    });
  }
  if (slot.creators?.length) {
    await syncCreators(childContent.id, slot.creators, db);
  }
  if (slot.tags?.length) {
    await syncTags(childContent.id, slot.tags, db);
  }

  return childContent.id;
}
