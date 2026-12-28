import { Router } from 'express';
import { z } from 'zod';
import type { PrismaClient } from '../../helpers/prismaClient';
import { asyncHandler } from '../../helpers/asyncHandler';
import { HttpError } from '../../helpers/HttpError';
import type {
  BookmarkCarryCounts,
  BookmarkCarryPreviewResponse
} from '../../helpers/bookmarkCarry/bookmarkCarryTypes';
import { classifyPreview } from '../../helpers/bookmarkCarry/classifyPreview';
import { predictNewUnits } from '../../helpers/bookmarkCarry/predictNewUnits';
import { oldUnitsOf, type CarryInput } from '../../helpers/bookmarkCarry/planBookmarkCarry';
import { snapshotBookmarkCarry } from '../../helpers/bookmarkCarry/snapshotBookmarkCarry';

const bodySchema = z.object({
  slots: z
    .array(
      z.object({
        contentId: z.number().int().positive(),
        keep: z
          .array(z.object({ fileIndex: z.number().int(), entryName: z.string().nullable() }))
          .nullable(),
        newFiles: z.array(z.object({ name: z.string(), entries: z.array(z.string()).optional() }))
      })
    )
    .min(1)
});

const add = (a: BookmarkCarryCounts, b: BookmarkCarryCounts) => {
  a.keep += b.keep;
  a.match += b.match;
  a.delete += b.delete;
};

/**
 * 編集の確定の前に、ブックマークの行方（残る / 絵で照合 / 消える）を予測して返す（何も書かない）。
 * 認可は writeGuard 既定（POST は admin 限定）と apiScopeRules（contents:write）に任せる。
 * 実際の付け替え（finalize）と同じ planByName / hashMatchesFor を使うので、名前で当たるものは
 * 一致する。絵の照合は確定後にしか分からないので「絵で照合」までに留める
 */
export function createContentsBookmarkCarryPreviewRouter(db: PrismaClient) {
  const router = Router();

  router.post(
    '/contents/:id/bookmark-carry-preview',
    asyncHandler(async (req, res) => {
      const id = Number(req.params.id);
      if (!Number.isInteger(id)) throw new HttpError(400, '不正な作品 ID です');
      const parsed = bodySchema.safeParse(req.body);
      if (!parsed.success) {
        throw new HttpError(400, parsed.error.issues[0]?.message ?? '入力内容に不備があります');
      }
      const main = await db.content.findUnique({ where: { id }, select: { id: true } });
      if (!main) throw new HttpError(404, '作品が見つかりません');
      const selfUserId = req.user?.id ?? '';

      const out: BookmarkCarryPreviewResponse = { items: [], counts: zero(), others: zero() };
      for (const [index, slot] of parsed.data.slots.entries()) {
        const newFileNames = slot.newFiles.map((f) => f.name);
        // finalize は keep も新ファイルも無いスロットを飛ばす。通常経路が付け替えるのはメインだけ
        if (slot.keep === null && (newFileNames.length === 0 || index !== 0)) continue;
        if (index === 0 && slot.contentId !== id) throw new HttpError(400, '不正なスロットです');
        const content = await db.content.findUnique({
          where: { id: slot.contentId },
          select: { id: true, contentTypeId: true, parentContentId: true }
        });
        if (!content || (content.id !== id && content.parentContentId !== id)) {
          throw new HttpError(400, '不正なスロットです');
        }
        const snapshot = await snapshotBookmarkCarry(db, content.id);
        if (snapshot.bookmarks.length === 0) continue;
        const predicted = predictNewUnits({
          contentTypeId: content.contentTypeId,
          keep: slot.keep,
          newFileNames,
          snapshot
        });
        const input: CarryInput = {
          mode: predicted.mode,
          contentId: content.id,
          bookmarks: snapshot.bookmarks,
          oldUnits: oldUnitsOf(snapshot, predicted.mode),
          newUnits: predicted.newUnits,
          oldFileCount: snapshot.files.length,
          newFileCount: predicted.newFileCount,
          keptMap: predicted.keptMap
        };
        const video = predicted.mode === 'file' && content.contentTypeId === 'video';
        const withPoints = new Set(snapshot.videoPoints.map((p) => p.fileName));
        const part = classifyPreview({
          input,
          selfUserId,
          canMatchByHash: predicted.mode === 'page' || video,
          hasHash:
            predicted.mode === 'file' ? (old) => withPoints.has(old.filePath ?? '') : undefined
        });
        out.items.push(...part.items);
        add(out.counts, part.counts);
        add(out.others, part.others);
      }
      // 複数スロットでも 消える → 絵で照合 の順を保つ
      out.items.sort((a, b) => Number(b.outcome === 'delete') - Number(a.outcome === 'delete'));
      res.json(out);
    })
  );

  return router;
}

function zero(): BookmarkCarryCounts {
  return { keep: 0, match: 0, delete: 0 };
}
