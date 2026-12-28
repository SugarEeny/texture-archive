import { z } from 'zod';
import type { Router } from 'express';
import type { PrismaClient } from '../../helpers/prismaClient';
import { asyncHandler } from '../../helpers/asyncHandler';
import { HttpError } from '../../helpers/HttpError';
import { parseCollectedId } from './collectedDto';
import { stageFileSet } from '../../helpers/inbox/files/stageFileSet';
import type { CollectedFilesStageResult } from '../../helpers/inbox/collectedDtoTypes';

/**
 * `POST /inbox/collected/:id/files/stage` — 完了済みの束を作品の staging スロットへ置く
 * （実体は `stageFileSet.ts`。ここは body の検証と HTTP の形だけ）。**リロード後の再開**:
 * 同じ作品へ既に取り込み済みなら 409 にせず 200 `{ staged: 0, alreadyImported: true }` を返す
 * （キューが再開した時、サーバー側では既に finalize まで終わっていることがある。呼び出し側は
 * これを見て finalize を飛ばせる）。別の作品へ取り込み済みなら従来どおり 409。
 *
 * 認可はルータ先頭の requireAdmin（`index.ts`）に乗るが、`apiScopeRules.ts` には
 * 総称規則に黙って乗らず明示の行を足す（`resolved.ts` と同じ流儀）。この口は総称
 * すら無い（既存の `DELETE ^/inbox/collected/\d+$` は末尾 `$` でこの URL に一致しない）ので、
 * 明示しないと fail-closed で 403 のまま。**stage だけ upload:write**（finalize /
 * abort-upload と同じ枠。ユーザー承認済み D3。役割は requireAdmin のまま人限定）
 */

/**
 * body。**`.strict()`**（封筒本体と同じ流儀 — 未知キーは黙って
 * 捨てず 400 で弾く）。`setId` / `contentId` は正の整数、`slotIndex` は 0 以上の整数
 * （スロット番号は 0 始まり）
 */
const stageBodySchema = z
  .object({
    setId: z.number().int().positive(),
    contentId: z.number().int().positive(),
    slotIndex: z.number().int().min(0),
    // 差分スロット（slotIndex > 0）では必須（stageFileSet が 400 にする）。本体では使わない
    contentTypeId: z.string().min(1).optional()
  })
  .strict();

export function registerCollectedFilesStageRoute(
  router: Router,
  db: PrismaClient,
  dataDir: string
) {
  router.post(
    '/inbox/collected/:id/files/stage',
    asyncHandler(async (req, res) => {
      const id = parseCollectedId(req.params.id);
      if (id === null) throw new HttpError(404, '採録が見つかりません');

      const parsed = stageBodySchema.safeParse(req.body);
      if (!parsed.success) {
        throw new HttpError(400, 'body の形式が正しくありません', { issues: parsed.error.issues });
      }
      const { setId, contentId, slotIndex, contentTypeId } = parsed.data;

      // 検証（採録・束・作品の存在、setId 一致、kind と作品形式の整合）と実体操作は
      // stageFileSet 側の責務。ここは body の形と HTTP の形だけを見る
      // 画面が import する応答型（collectedDtoTypes.ts）とヘルパーの戻り値の一致を型検査させる
      const result: CollectedFilesStageResult = await stageFileSet(db, dataDir, {
        collectedId: id,
        setId,
        contentId,
        slotIndex,
        contentTypeId
      });

      res.json(result);
    })
  );
}
