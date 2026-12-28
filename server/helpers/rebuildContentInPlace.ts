/**
 * keep マニフェストに基づいて既存 Content を in-place 再構築する共通ヘルパー。
 *
 * finalize.ts の slot_0 keep 経路と全く同じ手順を切り出したもの。
 * メインスロット（finalize.ts で呼ばれる）と既存バリアントの両方で再利用する。
 *
 * 手順:
 *   1. applyKeepRebuild — cbz / 独立ファイルを再構築し RebuildLayout を返す
 *   2. content.path を新しい savedPath に更新
 *   3. createContentFiles — ContentFile レコードを作り直す
 *   4. applyMetaRemap — imageMeta / ContentProgress 等を remap
 *   5. ブックマークを付け替え（名前 → ハッシュ → 1 ファイル同士 → 削除）
 */
import { toDataRelativePath } from './storage';
import { applyKeepRebuild, type KeepRebuildResult } from './applyKeepRebuild';
import { createContentFiles } from './contentFiles';
import { applyMetaRemap } from './applyMetaRemap';
import * as fs from 'fs';
import { clearFrameThumbCache } from './video/frameThumbnail';
import { pruneRenderedImages } from './renderedImage/renderedImageStore';
import { isImageContentType } from './finalizeValidation';
import { snapshotBookmarkCarry } from './bookmarkCarry/snapshotBookmarkCarry';
import { carryBookmarksAfterReupload } from './bookmarkCarry/carryAfterReupload';
import type { BookmarkCarryResult } from './bookmarkCarry/bookmarkCarryTypes';
import type { PrismaClient } from './prismaClient';
import type { KeepEntry } from './slotRebuild';

export interface RebuildContentInPlaceParams {
  contentId: number;
  keep: KeepEntry[];
  stagingDir: string;
  basePath: string;
  slotContentTypeId: string | null | undefined;
  db: PrismaClient;
  dataDir: string;
  oldContentRelPath: string | null;
  /** ブックマークの付け替え結果で「自分の分」を数えるユーザー */
  selfUserId: string;
}

export type RebuildContentInPlaceResult = KeepRebuildResult & {
  bookmarkCarry: BookmarkCarryResult | null;
};

/**
 * 既存 Content を keep マニフェストに基づいて in-place 再構築する。
 * content.path / ContentFile / imageMeta / Bookmark / Progress が更新される。
 */
export async function rebuildContentInPlace(
  params: RebuildContentInPlaceParams
): Promise<RebuildContentInPlaceResult> {
  const {
    contentId,
    keep,
    stagingDir,
    basePath,
    slotContentTypeId,
    db,
    dataDir,
    oldContentRelPath,
    selfUserId
  } = params;

  // ファイル・ImageMeta を作り直す前の状態を退避する（ブックマークの付け替えの元）
  const snapshot = await snapshotBookmarkCarry(db, contentId);

  const keepResult: KeepRebuildResult = await applyKeepRebuild({
    contentId,
    keep,
    stagingDir,
    basePath,
    slotContentTypeId,
    db,
    dataDir,
    oldContentRelPath
  });

  await db.content.update({
    where: { id: contentId },
    data: { path: toDataRelativePath(dataDir, keepResult.savedPath) }
  });

  await createContentFiles(contentId, keepResult.savedPath, slotContentTypeId, db);

  await applyMetaRemap(
    contentId,
    keepResult.layout,
    keepResult.savedPath,
    db,
    slotContentTypeId ?? undefined
  );

  // fileIndex が再採番されるため位置依存の .frame-thumbs キャッシュを全削除
  await clearFrameThumbCache(db, dataDir, contentId);

  // 消えたファイルの描画マスタ（psd / clip）を消す。残ったファイルの分はスタンプで有効性を判定済み
  await pruneRenderedImagesInDir(keepResult.savedPath);

  // ブックマークは ImageMeta（新しいページのハッシュ）が揃ってから付け替える
  const isPdf = keepResult.layout.some((p) => p.newFilePath.toLowerCase().endsWith('.pdf'));
  const bookmarkCarry = await carryBookmarksAfterReupload({
    db,
    contentId,
    snapshot,
    target:
      isImageContentType(slotContentTypeId ?? undefined) && !isPdf
        ? { kind: 'layout', layout: keepResult.layout }
        : { kind: 'file' },
    selfUserId,
    dataDir,
    layout: keepResult.layout
  });

  return { ...keepResult, bookmarkCarry };
}

async function pruneRenderedImagesInDir(dir: string): Promise<void> {
  const entries = await fs.promises.readdir(dir, { withFileTypes: true }).catch(() => []);
  const liveFileNames = entries.filter((e) => e.isFile()).map((e) => e.name);
  await pruneRenderedImages(dir, liveFileNames);
}
