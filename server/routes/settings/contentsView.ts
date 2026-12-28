import { Router } from 'express';
import { asyncHandler } from '../../helpers/asyncHandler';
import { HttpError } from '../../helpers/HttpError';
import { readAppSettings, writeAppSettings, contentsViewSchema } from '../../helpers/appSettings';

/**
 * 注意: 2026-08 の設計変更で作品一覧（/contents）は表示設定を端末ローカル（localStorage）へ
 * 即時保存する方式へ移行し、この GET/PUT はもう呼ばれない（src/utils/contentsViewStore.ts 参照）。
 * 削除はせず温存している。将来「フィルター・ソート・表示設定をまとめたカスタム一覧ページの
 * プリセット」を別ページとして実装する際の土台に使う想定。
 */
export function createSettingsContentsViewRouter(dataDir: string) {
  const router = Router();

  router.get(
    '/settings/contents-view',
    asyncHandler(async (_req, res) => {
      const settings = await readAppSettings(dataDir);
      res.json(settings.contentsView);
    })
  );

  router.put(
    '/settings/contents-view',
    asyncHandler(async (req, res) => {
      const parsed = contentsViewSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new HttpError(400, 'Invalid contents view settings', { issues: parsed.error.issues });
      }
      // read → merge → write は依存関係があるため直列
      const current = await readAppSettings(dataDir);
      await writeAppSettings(dataDir, { ...current, contentsView: parsed.data });
      res.json(parsed.data);
    })
  );

  return router;
}
