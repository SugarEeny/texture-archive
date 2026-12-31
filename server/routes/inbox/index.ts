import { Router } from 'express';
import type { PrismaClient } from '../../helpers/prismaClient';
import { createRequireAdmin } from '../../helpers/auth';
import {
  backgroundTasks,
  type BackgroundTaskRegistry
} from '../../helpers/backgroundTasks/taskRegistry';
import { registerCollectedRoutes } from './collected';
import type { DeclareFileSetDeps } from '../../helpers/inbox/files/declareFileSet';
import { registerCollectedDeleteRoutes } from './collectedDelete';
import { registerCollectedThumbnailRoute } from './thumbnail';
import { registerCollectedFilesRoutes } from './files';
import { registerCollectedResolvedRoute } from './resolved';
import { registerPurchaseRoutes } from './purchases';
import { registerPaymentRoutes } from './payments';
import { registerPlanRoutes } from './plans';
import { registerCollectedPlanImageRoute } from './planImage';
import { registerPlanCreatorRoutes } from './planCreators';
import { registerInboxCountsRoute } from './counts';
import { registerCreatorProfileRoutes } from './creatorProfiles';
import { registerPublisherProfileRoutes } from './publisherProfiles';
import { registerPublisherProfilesDeleteRoutes } from './publisherProfilesDelete';
import { registerPublisherInboxRoutes } from './publishers';
import { registerSitePublisherRememberRoutes } from './sitePublishersRemember';
import { registerPaymentProposalRoutes } from './paymentProposals';
import { registerCreatorProfileDetailRoutes } from './creatorProfileDetail';
import { registerCreatorInboxRoutes } from './creators';
import { registerSameCreatorRoutes } from './sameCreators';
import { registerCreatorsDeleteRoutes } from './creatorsDelete';
import { registerPaymentsKeepOpenRoutes } from './paymentsKeepOpen';
import { registerPaymentsImportRoutes } from './paymentsImport';
import { registerPayeeCreatorRememberRoutes } from './payeeCreatorsRemember';
import { registerPaymentsSkipRoutes } from './paymentsSkip';
import { registerTagInboxRoutes } from './tags';
import { registerAttachRoutes } from './attach';
import { registerApplyRoutes } from './apply';
import { registerCandidatesRoute } from './candidates';
import { registerOwnedElsewhereRoute } from './ownedElsewhere';
import { registerOwnedElsewhereThumbnailRoute } from './ownedElsewhereThumbnail';
import { invalidateOwnedCollectedIndex } from '../../helpers/inbox/ownedElsewhere/ownedCollectedIndex';
import { serverEventFor } from '../../helpers/serverEvents/serverEventRules';

export { COLLECTED_LIST_LIMITS } from './paging';

/**
 * 採録の受け皿。ブラウザ拡張が各サイトから集めたものを受け取る。
 *
 * **`/contents/` の下に置かない**。`server/index.ts` が `/api/contents/:id` に単品ガードを
 * 貼っており、`:id='inbox'` として捕まる（`carryoverCandidates.ts` と同じ理由）。
 *
 * このルーターは作品を1件も作らない。溜めるだけで、作品として実体化するのは別の段。
 * **ただし権限は分けない — 投函・閲覧・実体化のすべてが admin の作業**なので、
 * ルータ全体を admin に寄せている（下の `router.use` を参照）。採録は「これから作品にする材料」で
 * あって、閲覧専用ユーザーが送るものでも見るものでもない（`helpers/writeGuard.ts` も参照）。
 *
 * **サムネイルは 100KB を超えるので、`server/index.ts` で `/api/inbox` にだけ
 * 大きめの `express.json` を先置きしている**。グローバルの既定（100kb）のままだと
 * ここへ届く前に body-parser が 413 を投げる。
 *
 * **1本のルータに束ねている**のは、`server/test/apiScopeCoverage.test.ts` の
 * `buildAllRouters()` がルータ一覧を手写ししており、登録漏れを誰も検出できないため
 * （実際に `createSettingsDuplicatesRouter` が長く漏れていた）。口を足すときは
 * このファイルの中で register* を呼ぶだけにして、あの手写しには触らない。
 */
export function createInboxRouter(
  db: PrismaClient,
  dataDir: string,
  // 実運用は既定でアプリ全体のシングルトンを使う。テストは隔離した
  // `new BackgroundTaskRegistry()` を渡す（`routes/duplicates.ts` と同じ流儀）
  registry: BackgroundTaskRegistry = backgroundTasks,
  // テストで declareFileSet のディスク空き判定（getFreeBytes）を固定値へ差し替えるための注入口
  declareFileSetDeps: Partial<DeclareFileSetDeps> = {}
) {
  const router = Router();

  /**
   * **このルータは丸ごと admin 限定**。採録も購入も、投函・閲覧・実体化のすべてが
   * admin の作業なので、ハンドラごとに貼らずここでまとめて塞ぐ
   * （GET は writeGuard を素通りするため、読み出しを塞げるのはここだけ）。
   *
   * パスを '/inbox' に限定する。`router.use(createRequireAdmin())` とパス無しで書くと、
   * 本ルータを素通りする他の /api リクエストまで 403 になる（backgroundTasks.ts / users.ts と同じ）。
   * 逆にプレフィックスへ寄せてあるので、`/inbox/*` に後から足す口は既定で admin 側へ倒れる。
   *
   * 投函（POST）は writeGuard 側でも admin 限定なので二重になるが、それは意図的
   * — ルータ自身が自分のポリシーを明示している方が読める（background-tasks と同じ形）。
   */
  router.use('/inbox', createRequireAdmin());

  /**
   * 採録の索引（購入のある採録のメモリ内の写し）を、inbox の状態が変わる書き込みの成功後に捨てる。
   * 「inbox の状態が変わる書き込み」の定義を SSE の合図の規則表（serverEventRules.ts）1 か所に
   * そろえるため、独自の判定は持たず `serverEventFor` が 'inbox' を返すかで決める
   * （照会のような何も書かない POST は規則表が null にするので、ここでも対象外になる）。
   * ここでの `req.path` は '/inbox' を除いた残りなので、規則表が見る形（'/inbox/...'）に戻して渡す。
   */
  router.use('/inbox', (req, res, next) => {
    if (serverEventFor(req.method, `/inbox${req.path}`) === 'inbox') {
      res.once('finish', () => {
        if (res.statusCode >= 200 && res.statusCode < 300) invalidateOwnedCollectedIndex();
      });
    }
    next();
  });

  registerCollectedRoutes(router, db, dataDir, declareFileSetDeps);
  registerCollectedDeleteRoutes(router, db, dataDir);
  // `/inbox/collected/:id` は末尾ワイルドカード無しなので `/:id/thumbnail` を食わない（順序は問わない）
  registerCollectedThumbnailRoute(router, db, dataDir);
  registerCollectedFilesRoutes(router, db, dataDir);
  registerCollectedResolvedRoute(router, db);
  registerCandidatesRoute(router, db);
  registerOwnedElsewhereRoute(router, db);
  registerOwnedElsewhereThumbnailRoute(router, db, dataDir);
  registerPurchaseRoutes(router, db);
  registerPaymentRoutes(router, db);
  registerPlanRoutes(router, db, dataDir);
  registerCollectedPlanImageRoute(router, db, dataDir);
  registerPlanCreatorRoutes(router, db, dataDir);
  registerInboxCountsRoute(router, db);
  registerCreatorProfileRoutes(router, db, dataDir);
  registerPublisherProfileRoutes(router, db, dataDir);
  registerPublisherProfilesDeleteRoutes(router, db, dataDir);
  registerPublisherInboxRoutes(router, db, dataDir);
  registerCreatorProfileDetailRoutes(router, db, dataDir);
  registerCreatorInboxRoutes(router, db, dataDir);
  registerSameCreatorRoutes(router, db);
  registerCreatorsDeleteRoutes(router, db, dataDir);
  registerPaymentProposalRoutes(router, db, dataDir);
  registerPaymentsImportRoutes(router, db, { dataDir });
  registerPayeeCreatorRememberRoutes(router, db, dataDir);
  registerSitePublisherRememberRoutes(router, db, dataDir);
  registerPaymentsSkipRoutes(router, db);
  registerPaymentsKeepOpenRoutes(router, db, { dataDir });
  registerTagInboxRoutes(router, db);
  registerAttachRoutes(router, db);
  registerApplyRoutes(router, db, dataDir, registry);

  return router;
}
