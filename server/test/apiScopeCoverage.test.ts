// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { type Router } from 'express';
import os from 'os';
import path from 'path';
import fs from 'fs';
import { createDb } from '../helpers/prismaClient';
import { requiredScopeFor } from '../helpers/apiScopeRules';

import { createMasterDataRouter } from '../routes/masterData';
import { createCreatorRolesRouter } from '../routes/creatorRoles';
import { createSiteTermsRouter } from '../routes/siteTerms';
import { createTagsRouter } from '../routes/tags';
import { createDashboardsRouter } from '../routes/dashboards';
import { createMediaRouter } from '../routes/media';
import { createUploadRouter } from '../routes/upload';
import { createUploadPlainRouter } from '../routes/uploadPlain';
import { createContentsRouter } from '../routes/contents';
import { createSubscriptionPlansRouter } from '../routes/subscriptionPlans';
import { createSubscriptionContractsRouter } from '../routes/subscriptionContracts';
import { createPriceRecordsRouter } from '../routes/priceRecords';
import { createPlatformsRouter } from '../routes/platforms';
import { createUsersRouter } from '../routes/users';
import { createSeriesRouter } from '../routes/series';
import { createPublishersRouter } from '../routes/publishers';
import { createCreatorsRouter } from '../routes/creators';
import { createEntityMergeRouter } from '../routes/entityMerge';
import { createPeopleSuggestionsRouter } from '../routes/peopleSuggestions';
import { createCarryoverCandidatesRouter } from '../routes/carryoverCandidates';
import { createRelationUrlMatchesRouter } from '../routes/relationUrlMatches';
import { createDuplicatesRouter } from '../routes/duplicates';
import { createComicInfoBulkWriteRouter } from '../routes/comicInfoBulkWrite';
import { createFavoritesRouter } from '../routes/favorites';
import { createContentListsRouter } from '../routes/contentLists';
import { createPlaylistsRouter } from '../routes/playlists';
import { createBookmarkListsRouter } from '../routes/bookmarkLists';
import { createBookmarkListItemsRouter } from '../routes/bookmarkListItems';
import { createTagCategoriesRouter } from '../routes/tagCategories';
import { createSettingsViewerRouter } from '../routes/settings/viewer';
import { createSettingsVideoRouter } from '../routes/settings/video';
import { createSettingsCompletionListsRouter } from '../routes/settings/completionLists';
import { createSettingsContentsViewRouter } from '../routes/settings/contentsView';
import { createSettingsViewsRouter } from '../routes/settings/views';
import { createSettingsStatsRouter } from '../routes/settings/stats';
import { createSettingsHomeRouter } from '../routes/settings/home';
import { createSettingsNewBadgeRouter } from '../routes/settings/newBadge';
import { createSettingsTagOrderRouter } from '../routes/settings/tagOrder';
import { createSettingsBookmarkListPlaybackRouter } from '../routes/settings/bookmarkListPlayback';
import { createSettingsSharedVisibilityRouter } from '../routes/settings/sharedVisibility';
import { createVideoRouter } from '../routes/video';
import { createVideoClipRouter } from '../routes/videoClip';
import { createVideoFrameExactRouter } from '../routes/videoFrameExact';
import { createLoopSeamRouter } from '../routes/loopSeam';
import { createVideoClipCache } from '../helpers/video/clipCache';
import { createMediaPeaksRouter } from '../routes/mediaPeaks';
import { createPeaksCache } from '../helpers/audio/peaks/peaksCache';
import { createStorageRouter } from '../routes/storage';
import { createStatsRouter } from '../routes/stats';
import { createAudioRouter } from '../routes/audio';
import { createDocumentRouter } from '../routes/document';
import { createExportRouter } from '../routes/export';
import { createFolderImportRouter } from '../routes/folderImport';
import { createBackupsRouter } from '../routes/backups';
import { RestoreGate } from '../helpers/backup/restoreGate';
import { createMasterCsvRouter } from '../routes/masterCsv';
import { createServerInfoRouter } from '../routes/serverInfo';
import { createBackgroundTasksRouter } from '../routes/backgroundTasks';
import { createUploadTasksRouter } from '../routes/uploadTasks';
import { createServerEventsRouter } from '../routes/serverEvents';
import { createServerEventHub } from '../helpers/serverEvents/serverEventHub';
import { createInboxRouter } from '../routes/inbox';
import { createInboxUploadsRouter } from '../routes/inbox/uploads';
import { createSettingsDuplicatesRouter } from '../routes/settings/duplicates';
import { createSettingsUploadsRouter } from '../routes/settings/uploads';
import { BackgroundTaskRegistry } from '../helpers/backgroundTasks/taskRegistry';
import { TranscodeSessionManager } from '../helpers/video/transcodeSession';

/**
 * **ルール表の網羅性を機械強制する**。
 *
 * `/api` 配下の全エンドポイントを Express のルータスタックから列挙し、
 * `requiredScopeFor` が必ずスコープを返すことを確かめる。
 *
 * 新しいエンドポイントを足して `server/helpers/apiScopeRules.ts` への追記を
 * 忘れると、本番では黙って 403（fail-closed）になるだけで気付けない。
 * ここで落ちれば実装時に気付ける。
 *
 * `/api/auth` は**意図的に対象外**。あちらは requireAuth より前にマウントされ
 * 各サブルータが Cookie 専用の認証を自前適用しているため、API キーでは
 * そもそも到達できない（「キーでキーを発行する」経路を構造的に作らないため）。
 * `/api/setup` も同じ理由で対象外（createApiKeyAuth より前にマウントされる公開
 * ルートで、認可はスコープではなくセットアップトークンの照合が担う）。
 * `/internal/tusd-hooks` は `/api` の外にマウントされ、共有シークレットで認証するため対象外。
 * `/api/health`（死活確認）も認証より前にマウントされる公開ルートで、何も返さないため対象外。
 *
 * **ここは index.ts のルータ一覧を手で写している。登録漏れは誰にも検出されない**
 * （漏れたルータのルール書き忘れがテスト green のまま本番だけ 403 になる）。
 * 実際 createSettingsDuplicatesRouter が長く漏れていた。差分はこれで取れる:
 *
 * ```sh
 * comm -23 \
 *   <(grep -oE 'create[A-Za-z]+Router' server/index.ts | sort -u) \
 *   <(grep -oE 'create[A-Za-z]+Router' server/test/apiScopeCoverage.test.ts | sort -u)
 * ```
 *
 * 出てよいのは上記3つ（auth / setup / tusd-hooks）だけ。それ以外が出たら足す。
 */

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-scope-coverage-'));
const db = createDb(`file:${path.resolve(__dirname, '../../prisma/test.db')}`);
const transcoder = new TranscodeSessionManager(path.join(dataDir, '.transcode'));
const videoClipCache = createVideoClipCache({ dataDir });

/** server/index.ts のスコープ層（createApiScopeGuard）より後のルータ群と同じ並び */
function buildAllRouters(): Router[] {
  return [
    createMasterDataRouter(db),
    createCreatorRolesRouter(db),
    createSiteTermsRouter(db),
    createTagsRouter(db, dataDir),
    createDashboardsRouter(db),
    createMediaRouter(db, dataDir),
    createUploadRouter('http://127.0.0.1:1080', dataDir),
    createUploadPlainRouter(dataDir),
    createContentsRouter(db, dataDir),
    createSubscriptionPlansRouter(db, dataDir),
    createSubscriptionContractsRouter(db),
    createPriceRecordsRouter(db),
    createPlatformsRouter(db, dataDir),
    createUsersRouter(db),
    createEntityMergeRouter(db, dataDir),
    createSeriesRouter(db),
    createPublishersRouter(db, dataDir),
    createCreatorsRouter(db, dataDir),
    createPeopleSuggestionsRouter(db),
    createCarryoverCandidatesRouter(db),
    createRelationUrlMatchesRouter(db),
    createDuplicatesRouter(db, dataDir, new BackgroundTaskRegistry()),
    createComicInfoBulkWriteRouter(db, dataDir, new BackgroundTaskRegistry()),
    createFavoritesRouter(db),
    createContentListsRouter(db),
    createPlaylistsRouter(db),
    createBookmarkListsRouter(db),
    createBookmarkListItemsRouter(db),
    createTagCategoriesRouter(db),
    createSettingsViewerRouter(db),
    createSettingsVideoRouter(dataDir),
    createSettingsCompletionListsRouter(dataDir),
    createSettingsContentsViewRouter(dataDir),
    createSettingsViewsRouter(db),
    createSettingsStatsRouter(dataDir, db),
    createSettingsHomeRouter(db),
    createSettingsNewBadgeRouter(db),
    createSettingsTagOrderRouter(db),
    createSettingsBookmarkListPlaybackRouter(db),
    createSettingsSharedVisibilityRouter(db),
    createVideoRouter(db, dataDir, transcoder),
    createVideoClipRouter(db, dataDir, videoClipCache),
    createVideoFrameExactRouter(db, dataDir),
    createLoopSeamRouter(db, dataDir),
    createMediaPeaksRouter(db, dataDir, createPeaksCache({ dataDir })),
    createStorageRouter(db, dataDir, transcoder),
    createStatsRouter(db),
    createAudioRouter(db, dataDir),
    createDocumentRouter(db, dataDir),
    createExportRouter(db, dataDir),
    createFolderImportRouter({
      db,
      dataDir,
      importDir: '/nonexistent',
      registry: new BackgroundTaskRegistry()
    }),
    createBackupsRouter({
      db,
      dataDir,
      dbPath: '/nonexistent.db',
      gate: new RestoreGate(),
      registry: new BackgroundTaskRegistry()
    }),
    createMasterCsvRouter(db, dataDir),
    createServerInfoRouter(),
    createBackgroundTasksRouter(new BackgroundTaskRegistry()),
    createUploadTasksRouter(db, dataDir),
    createServerEventsRouter({ hub: createServerEventHub() }),
    createInboxRouter(db, dataDir),
    createInboxUploadsRouter(db, dataDir, 'http://127.0.0.1:1080'),
    createSettingsDuplicatesRouter(dataDir),
    createSettingsUploadsRouter(dataDir)
  ];
}

interface Endpoint {
  methods: string[];
  pattern: string;
}

/** ルータスタックを再帰的に歩いて (methods, path) を集める。router.use(subRouter) も辿る */
function collectEndpoints(stack: unknown[], out: Endpoint[]): void {
  for (const layer of stack as {
    route?: { path: unknown; methods: Record<string, boolean> };
    handle?: { stack?: unknown[] };
  }[]) {
    if (layer.route) {
      const paths = Array.isArray(layer.route.path) ? layer.route.path : [layer.route.path];
      for (const p of paths) {
        if (typeof p === 'string') {
          out.push({ methods: Object.keys(layer.route.methods), pattern: p });
        }
      }
    } else if (layer.handle?.stack) {
      collectEndpoints(layer.handle.stack, out);
    }
  }
}

/**
 * ルートパターンを実際に飛んでくる形の URL へ。
 * `:param` は数値 id が大半なので `1`、`{*splat}` は任意の1セグメントに落とす。
 */
function samplePath(pattern: string): string {
  return pattern.replace(/\{\*[^}]+\}/g, 'x').replace(/:[A-Za-z0-9_]+/g, '1');
}

/** Express は `router.all()` の methods を `_all` で報告する */
const ALL_METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'];

function methodsToCheck(methods: string[]): string[] {
  if (methods.includes('_all')) return ALL_METHODS;
  return methods.map((m) => m.toUpperCase());
}

describe('API スコープのルール表の網羅性', () => {
  const endpoints: Endpoint[] = [];
  for (const r of buildAllRouters()) {
    collectEndpoints((r as unknown as { stack: unknown[] }).stack, endpoints);
  }

  it('ルータを列挙できている（走査自体が壊れていないことの前提確認）', () => {
    // Express の内部構造が変わって0件になると、以下の検査が全部素通りしてしまう
    expect(endpoints.length).toBeGreaterThan(100);
  });

  it('全エンドポイントがスコープにマッピングされている', () => {
    const unmapped: string[] = [];
    for (const ep of endpoints) {
      const sample = samplePath(ep.pattern);
      for (const method of methodsToCheck(ep.methods)) {
        if (requiredScopeFor(method, sample) === null) {
          unmapped.push(`${method} ${ep.pattern}`);
        }
      }
    }
    // 落ちたら server/helpers/apiScopeRules.ts にルールを足す
    expect(unmapped).toEqual([]);
  });
});
