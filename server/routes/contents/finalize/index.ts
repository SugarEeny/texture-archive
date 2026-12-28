import { Router } from 'express';
import type { PrismaClient } from '../../../helpers/prismaClient';
import * as fs from 'fs';
import path from 'path';
import { buildContentPath, ensureDir, isImageFileName } from '../../../helpers/storage';
import { resolveSlotContentTypeId, shouldAutoArchive } from '../../../helpers/finalizeUtils';
import { validateSlotFiles } from '../../../helpers/finalizeValidation';
import { rebuildContentInPlace } from '../../../helpers/rebuildContentInPlace';
import { asyncHandler } from '../../../helpers/asyncHandler';
import { HttpError } from '../../../helpers/HttpError';
import { computeFingerprints } from './computeFingerprints';
import { computeDiffGroupsAfterFinalize } from './computeDiffGroups';
import { logger } from '../../../helpers/logger';
import { createFinalizeRecorder } from '../../../helpers/uploadTasks/finalizeRecorder';
import { clearPageCache } from '../../../helpers/pageCache';
import { writeFinalizeEvent } from '../../../helpers/finalizeStream';
import type { StepCode } from '../../../helpers/finalizeStream';
import { countActiveSlots } from './slotCounters';
import { validateKeepSlot } from './validateKeepSlot';
import { processMainSlot } from './processMainSlot';
import {
  snapshotBookmarkCarry,
  type BookmarkCarrySnapshot
} from '../../../helpers/bookmarkCarry/snapshotBookmarkCarry';
import type { BookmarkCarryResult } from '../../../helpers/bookmarkCarry/bookmarkCarryTypes';
import { mergeBookmarkCarryResults } from '../../../helpers/bookmarkCarry/mergeBookmarkCarryResults';
import { processVariantSlot } from './processVariantSlot';
import { readMarker, markerFilePath } from '../../../helpers/inbox/files/stageFileSet';
import { serverEvents } from '../../../helpers/serverEvents/serverEventHub';
import { markCollectedFileSetsImported, type StagedSlotOwner } from './importCollectedFileSets';
import {
  followRebuiltRefsSafely,
  snapshotBeforeRebuild
} from '../../../helpers/contentArticle/followRebuiltRefs';
import {
  renamesFromLayout,
  rewritePendingArticleRefs,
  type FinalizedSlot
} from '../../../helpers/contentArticle/pendingArticleRefs';

export function createContentsFinalizeRouter(db: PrismaClient, dataDir: string) {
  const router = Router();

  router.post(
    '/contents/:id/finalize',
    asyncHandler(async (req, res, next) => {
      const contentId = Number(req.params.id);
      const { slots, contentTypeId: ctFromBody, mainContentTypeId } = req.body;
      const contentTypeId: string | undefined = ctFromBody || mainContentTypeId;

      if (!slots || !Array.isArray(slots)) {
        throw new HttpError(400, 'slots array is required');
      }

      const content = await db.content.findUnique({ where: { id: contentId } });
      if (!content) {
        throw new HttpError(404, 'Content not found');
      }

      const basePath = await buildContentPath(contentId, dataDir, db);
      ensureDir(basePath);

      const stagingBase = path.join(dataDir, '.staging', String(contentId));

      // C5 の印ファイル（束を staging へ置いた記録）。staging ごと消される（後述）前に
      // ここで読んでおく — 読むだけで、取り込み済みにする判断・書き込みは成功後まで行わない
      const collectedFileSetMarker = await readMarker(markerFilePath(dataDir, contentId));

      // content-bearing スロット数を事前にカウント（接頭辞表示に使用）
      const slotCount = countActiveSlots(slots, stagingBase);

      // NDJSON ストリーム開始
      res.setHeader('Content-Type', 'application/x-ndjson');
      res.flushHeaders();

      // アップロードタスクの記録（任意）。記録の失敗は finalize を止めない（中で握る）
      const recorder = createFinalizeRecorder(db, {
        uploadTaskId: req.body.uploadTaskId,
        contentId,
        userId: req.user?.id
      });
      await recorder.start();

      let slotOrdinal = 0;

      const writeProgress = (step: StepCode, extras?: { done?: number; total?: number }) =>
        writeFinalizeEvent(res, { type: 'progress', step, slotOrdinal, slotCount, ...extras });

      try {
        const variantIds: Array<{ slotIndex: number; id: number }> = [];
        // 「通常経路」で処理した slot と、それを引き取った作品（本体 or 新規バリアント）の対応。
        // C7: finalize 成功後、この対応を使って印（collectedFileSetMarker）を取り込み済みにする
        const stagedSlotOwners: StagedSlotOwner[] = [];
        // 記事の保存前の参照（ta:pending/<slotKey>/…）の書き換え用。keep の作り直しも含む全スロット。
        // slotKey を送らない古いクライアントのスロットは対象外
        const finalizedSlots: FinalizedSlot[] = [];
        const slotKeyOf = (i: number): string | null => {
          const key = slots[i]?.slotKey;
          return typeof key === 'string' && key !== '' ? key : null;
        };
        const recordSlot = (i: number, owner: number, renames?: Map<string, string>) => {
          const slotKey = slotKeyOf(i);
          if (slotKey !== null) finalizedSlots.push({ slotKey, contentId: owner, renames });
        };
        let slot0Rebuilt = false;
        // ブックマークの付け替え結果（スロットごと。成功時に合算してタスク履歴へ記録する）
        const bookmarkCarryResults: BookmarkCarryResult[] = [];

        for (let i = 0; i < slots.length; i++) {
          const slotDir = path.join(stagingBase, `slot_${i}`);
          const slotKeep = Array.isArray(slots[i]?.keep) ? slots[i].keep : null;
          const slot0Keep = i === 0 ? slotKeep : null;
          const existingContentId: number | undefined = slots[i]?.existingContentId;

          const stagingExists = fs.existsSync(slotDir);
          const fileNames = stagingExists ? fs.readdirSync(slotDir) : [];
          const hasKeep = slotKeep !== null;
          if (!hasKeep && (!stagingExists || fileNames.length === 0)) continue;

          slotOrdinal++;

          // 既存バリアント in-place リビルド経路
          if (i > 0 && existingContentId != null && slotKeep !== null) {
            const variantContent = await db.content.findUnique({
              where: { id: existingContentId }
            });
            if (!variantContent) {
              logger.warn('finalize', `existingContentId=${existingContentId} not found, skipping`);
              continue;
            }
            // variant-aware buildContentPath: バリアント自身の dir を解決（親の owner を継承）
            const variantBasePath = await buildContentPath(existingContentId, dataDir, db);

            const variantTypeId = resolveSlotContentTypeId(
              i,
              slots[i].contentTypeId,
              contentTypeId
            );
            // 残す既存ファイルの書庫も合算して検査する
            const variantKeepError = await validateKeepSlot({
              db,
              contentId: existingContentId,
              keep: slotKeep,
              slotDir,
              slotContentTypeId: variantTypeId
            });
            if (variantKeepError) throw new HttpError(400, variantKeepError, { slotIndex: i });

            writeProgress('rebuilding');
            // 記事の既存の参照の番号を追従させるため、作り直しの前の状態を読んでおく
            const variantBefore = await snapshotBeforeRebuild(
              db,
              dataDir,
              existingContentId,
              variantTypeId,
              variantContent.path
            );
            const variantRebuilt = await rebuildContentInPlace({
              contentId: existingContentId,
              keep: slotKeep,
              stagingDir: slotDir,
              basePath: variantBasePath,
              slotContentTypeId: resolveSlotContentTypeId(i, slots[i].contentTypeId, contentTypeId),
              db,
              dataDir,
              oldContentRelPath: variantContent.path,
              selfUserId: req.user?.id ?? ''
            });
            await followRebuiltRefsSafely(db, dataDir, variantBefore, variantRebuilt.layout);
            if (variantRebuilt.bookmarkCarry)
              bookmarkCarryResults.push(variantRebuilt.bookmarkCarry);
            recordSlot(i, existingContentId, renamesFromLayout(variantRebuilt.layout));
            await clearPageCache(dataDir, existingContentId).catch((err) =>
              logger.warn('finalize', 'clearPageCache failed for variant', {
                existingContentId,
                err
              })
            );
            continue;
          }

          // slot_0 keep 経路（ページ再構築）
          if (slot0Keep !== null) {
            const mainKeepError = await validateKeepSlot({
              db,
              contentId,
              keep: slot0Keep,
              slotDir,
              slotContentTypeId: resolveSlotContentTypeId(i, slots[i].contentTypeId, contentTypeId)
            });
            if (mainKeepError) throw new HttpError(400, mainKeepError, { slotIndex: i });

            writeProgress('rebuilding');
            const mainBefore = await snapshotBeforeRebuild(
              db,
              dataDir,
              contentId,
              resolveSlotContentTypeId(i, slots[i].contentTypeId, contentTypeId),
              content.path
            );
            const mainRebuilt = await rebuildContentInPlace({
              contentId,
              keep: slot0Keep,
              stagingDir: slotDir,
              basePath,
              slotContentTypeId: resolveSlotContentTypeId(i, slots[i].contentTypeId, contentTypeId),
              db,
              dataDir,
              oldContentRelPath: content.path,
              selfUserId: req.user?.id ?? ''
            });
            await followRebuiltRefsSafely(db, dataDir, mainBefore, mainRebuilt.layout);
            if (mainRebuilt.bookmarkCarry) bookmarkCarryResults.push(mainRebuilt.bookmarkCarry);
            recordSlot(i, contentId, renamesFromLayout(mainRebuilt.layout));
            slot0Rebuilt = true;
            continue;
          }

          // 通常経路
          let carrySnapshot: BookmarkCarrySnapshot | null = null;
          if (i === 0) {
            slot0Rebuilt = true;
            await db.contentProgress.deleteMany({ where: { contentId } });
            // ファイル・ImageMeta を作り直す前の状態を退避する（付け替えの元）
            carrySnapshot = await snapshotBookmarkCarry(db, contentId);
          }

          const tempFiles = fileNames.map((f) => ({
            path: path.join(slotDir, f),
            originalName: f
          }));

          const slotContentTypeId = resolveSlotContentTypeId(
            i,
            slots[i].contentTypeId,
            contentTypeId
          );

          const validationError = await validateSlotFiles(slotDir, fileNames, slotContentTypeId);
          if (validationError) {
            throw new HttpError(400, validationError, { slotIndex: i });
          }

          const allImages =
            shouldAutoArchive(slotContentTypeId) &&
            tempFiles.every((f) => isImageFileName(f.originalName));

          const isPdfSlot =
            tempFiles.length === 1 && tempFiles[0].originalName.toLowerCase().endsWith('.pdf');

          if (i === 0) {
            const carried = await processMainSlot({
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
              selfUserId: req.user?.id ?? '',
              slotOrdinal,
              slotCount,
              writeProgress
            });
            if (carried) bookmarkCarryResults.push(carried);
            stagedSlotOwners.push({ slotIndex: i, contentId });
            recordSlot(i, contentId);
          } else {
            const childId = await processVariantSlot({
              db,
              dataDir,
              res,
              contentId,
              parentTitle: content.title,
              slot: slots[i],
              contentTypeId,
              slotContentTypeId,
              tempFiles,
              isPdfSlot,
              allImages,
              slotOrdinal,
              slotCount,
              writeProgress
            });
            variantIds.push({ slotIndex: i, id: childId });
            stagedSlotOwners.push({ slotIndex: i, contentId: childId });
            recordSlot(i, childId);
          }
        }

        if (fs.existsSync(stagingBase)) {
          fs.rmSync(stagingBase, { recursive: true, force: true });
        }

        if (slot0Rebuilt) {
          await clearPageCache(dataDir, contentId).catch((err) =>
            logger.warn('finalize', 'clearPageCache failed', { contentId, err })
          );
        }

        await computeFingerprints(db, dataDir, contentId, content.contentTypeId, writeProgress);
        // 家族全体を 1 回。バリアント追加も keep リビルドもこの 1 本の finalize を通る
        await computeDiffGroupsAfterFinalize(db, dataDir, contentId, writeProgress);

        // C7: finalize が丸ごと成功したここでだけ、束を取り込み済みにする（失敗時は何もしない
        // — ジョブを閉じれば abort-upload が印ごと staging を消し、束は未取り込みのまま残る）
        const importedSets = await markCollectedFileSetsImported(
          db,
          dataDir,
          collectedFileSetMarker,
          stagedSlotOwners
        );
        // 取り込み済みの束が動いたときだけ採録の件数が変わる（普段のアップロードでは出さない）
        if (importedSets > 0) serverEvents.publish('inbox');

        // 記事の保存前の参照を作品の参照へ。束の取り込み（上）の後に直列で行う
        // （どちらも本文の条件付き更新なので、並列だと片方が負ける）。失敗しても finalize は成功させる
        try {
          await rewritePendingArticleRefs(db, dataDir, contentId, finalizedSlots);
        } catch (err) {
          logger.warn('finalize', 'Failed to rewrite pending article references', {
            contentId,
            err
          });
        }

        writeProgress('finalizing');
        logger.info('finalize', `Finalized content ${contentId} → ${basePath}`);
        // 結果をストリームへ書く前に DB へ（受け取った直後の再取得で古い状態を見せない）
        await recorder.succeed(mergeBookmarkCarryResults(bookmarkCarryResults));
        writeFinalizeEvent(res, { type: 'result', success: true, path: basePath, variantIds });
        res.end();
      } catch (err) {
        await recorder.fail(err instanceof Error ? err.message : String(err));
        if (!res.headersSent) {
          // ストリーム開始前のエラー（400 バリデーション等）は Express エラーミドルウェアへ
          return next(err);
        }
        const message = err instanceof Error ? err.message : String(err);
        writeFinalizeEvent(res, { type: 'result', success: false, error: message });
        res.end();
      }
    })
  );

  return router;
}
