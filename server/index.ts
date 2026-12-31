import express from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import path from 'path';
import { createDb } from './helpers/prismaClient';
import { applySqlitePragmas } from './helpers/sqlitePragma';
import * as fs from 'fs';
import sharp from 'sharp';

sharp.concurrency(1);
sharp.cache({ memory: 64, items: 50, files: 0 });
import { getConfig } from './config/appConfig';
import { createMasterDataRouter } from './routes/masterData';
import { createCreatorRolesRouter } from './routes/creatorRoles';
import { createSiteTermsRouter } from './routes/siteTerms';
import { createTagsRouter } from './routes/tags';
import { createDashboardsRouter } from './routes/dashboards';
import { createMediaRouter } from './routes/media';
import { createUploadRouter } from './routes/upload';
import { createTusdHookRouter } from './routes/tusdHooks';
import { createUploadPlainRouter } from './routes/uploadPlain';
import { loadTusdHookSecret } from './helpers/tusdHookSecret';
import { createContentsRouter } from './routes/contents';
import { createSubscriptionPlansRouter } from './routes/subscriptionPlans';
import { createSubscriptionContractsRouter } from './routes/subscriptionContracts';
import { createPriceRecordsRouter } from './routes/priceRecords';
import { createPlatformsRouter } from './routes/platforms';
import { createUsersRouter } from './routes/users';

import { createSeriesRouter } from './routes/series';
import { createPublishersRouter } from './routes/publishers';
import { createCreatorsRouter } from './routes/creators';
import { createEntityMergeRouter } from './routes/entityMerge';
import { createPeopleSuggestionsRouter } from './routes/peopleSuggestions';
import { createCarryoverCandidatesRouter } from './routes/carryoverCandidates';
import { createRelationUrlMatchesRouter } from './routes/relationUrlMatches';
import { createDuplicatesRouter } from './routes/duplicates';
import { createDiffGroupsRouter } from './routes/diffGroups';
import { createComicInfoBulkWriteRouter } from './routes/comicInfoBulkWrite';
import { createInboxRouter } from './routes/inbox';
import { createServerEventsRouter } from './routes/serverEvents';
import { createServerEventSignal } from './middleware/serverEventSignal';
import { serverEvents } from './helpers/serverEvents/serverEventHub';
import { createInboxUploadsRouter } from './routes/inbox/uploads';
import { createBackgroundTasksRouter } from './routes/backgroundTasks';
import { createUploadTasksRouter } from './routes/uploadTasks';
import { closeFinalizingOnStartup } from './helpers/uploadTasks/uploadTaskWrites';
import { backgroundTasks } from './helpers/backgroundTasks/taskRegistry';
import { closeInterruptedFolderImports } from './helpers/folderImport/runImportScan';
import { createFavoritesRouter } from './routes/favorites';
import { createContentListsRouter } from './routes/contentLists';
import { createPlaylistsRouter } from './routes/playlists';
import { createBookmarkListsRouter } from './routes/bookmarkLists';
import { createBookmarkListItemsRouter } from './routes/bookmarkListItems';
import { createTagCategoriesRouter } from './routes/tagCategories';
import { createMasterCsvRouter } from './routes/masterCsv';
import { MASTER_CSV_LIMITS } from './helpers/masterCsv/dto';
import { createSettingsViewerRouter } from './routes/settings/viewer';
import { createSettingsVideoRouter } from './routes/settings/video';
import { createSettingsCompletionListsRouter } from './routes/settings/completionLists';
import { createSettingsContentsViewRouter } from './routes/settings/contentsView';
import { createSettingsViewsRouter } from './routes/settings/views';
import { createSettingsStatsRouter } from './routes/settings/stats';
import { createSettingsDuplicatesRouter } from './routes/settings/duplicates';
import { createSettingsUploadsRouter } from './routes/settings/uploads';
import { createSettingsImageImportRouter } from './routes/settings/imageImport';
import { createSettingsHomeRouter } from './routes/settings/home';
import { createSettingsNewBadgeRouter } from './routes/settings/newBadge';
import { createSettingsTagOrderRouter } from './routes/settings/tagOrder';
import { createSettingsBookmarkListPlaybackRouter } from './routes/settings/bookmarkListPlayback';
import { createSettingsSharedVisibilityRouter } from './routes/settings/sharedVisibility';
import { readAppSettings, writeAppSettings } from './helpers/appSettings';
import { createAuthRouter } from './routes/auth';
import { createSetupRouter } from './routes/setup';
import { errorHandler } from './middleware/errorHandler';
import {
  createRequireAuth,
  createOriginCheck,
  getCookieSecureMode,
  parseAllowedOrigins
} from './helpers/auth';
import { createWriteGuard } from './helpers/writeGuard';
import { createApiKeyAuth } from './middleware/apiKeyAuth';
import { createApiScopeGuard } from './middleware/apiScopeGuard';
import { createAccessScope, createContentAccessGuard } from './middleware/accessScope';
import { createContentBusyGuard } from './middleware/contentBusyGuard';
import { runAuthBootstrap } from './helpers/authBootstrap';
import { runMasterDataBootstrap } from './helpers/masterDataBootstrap';
import { reconcileMatchKeys } from './helpers/reconcileMatchKeys';
import { runUserSettingsBootstrap } from './helpers/userSettingsBootstrap';
import { logger } from './helpers/logger';
import { checkPopplerAvailable } from './helpers/pdf/popplerBin';
import { createVideoRouter } from './routes/video';
import { TranscodeSessionManager } from './helpers/video/transcodeSession';
import { createVideoClipRouter } from './routes/videoClip';
import { createVideoFrameExactRouter } from './routes/videoFrameExact';
import { createLoopSeamRouter } from './routes/loopSeam';
import { createVideoClipCache } from './helpers/video/clipCache';
import { createMediaPeaksRouter } from './routes/mediaPeaks';
import { createPeaksCache } from './helpers/audio/peaks/peaksCache';
import { createStorageRouter } from './routes/storage';
import { createStatsRouter } from './routes/stats';
import { createTransferMeter } from './middleware/transferMeter';
import { createAudioRouter } from './routes/audio';
import { createDocumentRouter } from './routes/document';
import { createServerInfoRouter } from './routes/serverInfo';
import { createExportRouter } from './routes/export';
import { createFolderImportRouter } from './routes/folderImport';
import { createBackupsRouter } from './routes/backups';
import { probeVideoCapabilities } from './helpers/video/videoCapabilities';
import { createHealthRouter } from './routes/health';
import { RestoreGate, isRestoreRequest } from './helpers/backup/restoreGate';
import { mountJsonParsers } from './helpers/jsonBodyParsers';

const app = express();
const PORT = process.env.PORT ? parseInt(process.env.PORT, 10) : 7842;

// レートリミッタのキー（req.ip）とセッションに保存する IP の情報源を揃える。
// 未設定だとリバースプロキシ配下で req.ip が全員プロキシの1IPになり、
// ログイン試行制限が全ユーザー共通のグローバルロックになってしまう。
// TRUST_PROXY 未設定＝プロキシ無しの直接公開とみなし、X-Forwarded-For を信用しない
if (process.env.TRUST_PROXY) {
  const raw = process.env.TRUST_PROXY;
  app.set('trust proxy', /^\d+$/.test(raw) ? Number(raw) : raw);
  logger.info('server', 'trust proxy enabled', { value: raw });
}

// COOKIE_SECURE=false（never）で本番の Secure を外している場合は起動時に知らせる。
// セッション Cookie が平文で流れる状態なので、設定したことを忘れたまま
// 公開ネットワークへ出す事故に気づけるようにする。既定の auto は HTTPS の要求にだけ付ける
const cookieSecureMode = getCookieSecureMode();
if (process.env.NODE_ENV === 'production' && cookieSecureMode === 'never') {
  logger.warn('server', 'session_cookie_secure_disabled', {
    hint: 'COOKIE_SECURE=false: session cookies are sent without the Secure attribute. Use only on a trusted network'
  });
}

// カンマ区切りで複数指定できる。ブラウザ拡張の `chrome-extension://<id>` を
// Web の出所と併記するために要る（単一指定のままだと拡張が CORS で落ちる）。
// CORS（ここ）と CSRF の originCheck（下）は**別の層**なので、両方に同じリストを渡す
const allowedOrigins = parseAllowedOrigins(process.env.ALLOWED_ORIGIN);
app.use(
  cors({
    // 未設定なら dev は全許可 / 本番は全拒否。この既定は従来どおり
    origin:
      allowedOrigins.length > 0
        ? allowedOrigins
        : process.env.NODE_ENV !== 'production'
          ? true
          : false,
    credentials: true
  })
);
app.use(cookieParser());
// 採録の投函・記事の本文は既定の 100kb では足りないので、パス限定で上限を上げる。
// **グローバルの express.json() より前に置くこと**（理由は jsonBodyParsers.ts）
mountJsonParsers(app);
// マスタ CSV は本文が CSV そのもの（JSON に包まない）。express.json() の既定 type は
// application/json なので順序には依存しないが、上限が別なのでここで宣言しておく
app.use(
  '/api/master-csv',
  express.raw({ type: ['text/csv', 'text/plain'], limit: MASTER_CSV_LIMITS.maxBodyBytes })
);
app.use(express.json());

const config = getConfig();
const dataDir = config.dataDir;
const dbPath = config.databasePath;
// 標準アップロードの中継先 tusd（dev はローカル/Docker の 127.0.0.1:1080、prod は compose の内部サービス）
const tusdUrl = process.env.TUSD_URL ?? 'http://127.0.0.1:1080';

const db = createDb(`file:${dbPath}`);

// DB 差し替え（復元）用のゲート。復元中だけ閉じ、平常時は常に開いている。
// 閉じる/開けるのは復元本体（`helpers/backup/restoreDatabase.ts`）だけ
const restoreGate = new RestoreGate();

if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}
// tusd（別プロセス）が書き込む共有アップロードディレクトリを先に用意する
// （tusd 起動前でも確実に存在させ、フックが参照する .tusd_uploads を保証する）
fs.mkdirSync(path.join(dataDir, '.tusd_uploads'), { recursive: true });

// PDF サポートのための poppler 存在チェック（起動時、非同期・非ブロッキング）
checkPopplerAvailable().catch(() => {});
// 動画トランスコード能力（ffmpeg エンコーダ）を起動時にプローブしキャッシュ（非ブロッキング）
probeVideoCapabilities().catch(() => {});

// 設定ファイルのマテリアライズは末尾の起動 IIFE 内で行う（下記参照）。
// ここで fire-and-forget すると、v15 マイグレーションが viewer/views を削除した状態で
// settings.json を上書きし、userSettingsBootstrap が移送前に読む値を失う

// ============ API ROUTES ============

// 公開エンドポイント（認証不要）。
// requireAuth は通さないが originCheck は通す: ログイン・ログアウト、および後段で追加する
// パスワード変更 / セッション失効は状態変更系のため CSRF オリジン検証の対象にする
// （各サブルータ側で必要に応じて createRequireAuth を自前適用している）
const originCheck = createOriginCheck(allowedOrigins);

// 死活確認（Docker の HEALTHCHECK）。Cookie を持たないので認証より前に置く。DB に触れないので
// 復元ゲートより前でよい（復元中もプロセスは生きている）
app.use('/api', createHealthRouter());

// 復元ゲート。ログインもセットアップも DB に書き込むため、両方より**前**に置く。
// ここより後ろだと、差し替えの隙間に auth/setup のクエリが漏れてしまう。
// 復元の口自体（isRestoreRequest）は数えずに素通しする（自分で自分を待つと drain が終わらない）
app.use('/api', restoreGate.middleware({ exempt: isRestoreRequest }));

app.use('/api/auth', originCheck, createAuthRouter(db));

// 初回セットアップ（users が0件のときだけ開く）。**必ずここ**にマウントする。
// 下の app.use('/api', createTransferMeter(db)) 以降に置くと requireAuth /
// apiScopeGuard / writeGuard に捕まり、まだ誰もログインできない状態では
// 401 で構造的に到達不能になる（＝セットアップが永久に完了しない）。
// 認証を通らない代わりに、トークン照合とレート制限をルータ内で自前に持つ
app.use('/api/setup', originCheck, createSetupRouter(db, dataDir));

// tusd → Express の post-finish フック（tusd は cookie を持たないため認証ガードの外に置く）。
// URL パスの共有シークレットで照合する。Express のポートは公開されているので、本番では
// 必ず照合する（環境変数が無ければ data/.tusd-hook-secret を作って tusd と共有する）。
const tusdHookSecret = loadTusdHookSecret(dataDir, process.env);
if (!tusdHookSecret.ok) {
  logger.error('server', tusdHookSecret.message);
  process.exit(1);
}
app.use('/internal/tusd-hooks', createTusdHookRouter(dataDir, db, tusdHookSecret.secret));

// 通信量の計測。認証より前に置いて 401 で弾かれた分も数える。
// userId は res.on('finish') で読むので、ここが requireAuth より前でも取りこぼさない
app.use('/api', createTransferMeter(db));

// API キー認証（Bearer / GET 限定のクエリ）。requireAuth より**前**に置く。
// 資格情報が無ければ素通しするので、Cookie セッションの経路は今までどおり
app.use('/api', createApiKeyAuth(db));

// グローバル auth ガード（以下全 API ルートを保護）
const requireAuth = createRequireAuth(db);
app.use('/api', requireAuth, originCheck);

// API キーのスコープ判定。Cookie セッションは素通し（既存 UI はフル権限のまま）。
// **writeGuard より前**に置くのが要点で、両方を通らないと先へ進めないため
// 実効権限が「持ち主の role で許されること ∩ キーのスコープ」の交差になる
app.use('/api', createApiScopeGuard());

// 書き込み認可（方式A: role='user' は閲覧専用）。GET/HEAD 以外は既定で admin 限定とし、
// user が書けるもの（自分の進捗・ブックマーク）だけを writeGuard 内で明示する fail-closed 設計。
// 新しい書き込みルートを足しても既定で admin 限定に落ちるため、付け忘れが穴にならない
app.use('/api', createWriteGuard());

// 視聴制限（MaturityRating）。req.scope を組み立ててから単品ガードを噛ませる。
// 集合を返す経路は各ルートで withMaturity(where, scope) を使う（単品ガードでは塞げない）
app.use('/api', createAccessScope(db));
app.use('/api/contents/:id', createContentAccessGuard(db));
app.use('/api/contents/:id', createContentBusyGuard(db));
app.use('/api/media/:id/thumbnail', createContentAccessGuard(db));

// 書き込みが成功（2xx）したら SSE で「変わった」合図を出す（対象は規則表 serverEventRules.ts）
app.use('/api', createServerEventSignal(serverEvents));

app.use('/api', createMasterDataRouter(db));
app.use('/api', createCreatorRolesRouter(db));
app.use('/api', createSiteTermsRouter(db));
app.use('/api', createTagsRouter(db, dataDir));
app.use('/api', createDashboardsRouter(db));
app.use('/api', createMediaRouter(db, dataDir));
app.use('/api', createUploadRouter(tusdUrl, dataDir));
app.use('/api', createUploadPlainRouter(dataDir));
app.use('/api', createContentsRouter(db, dataDir));
app.use('/api', createSubscriptionPlansRouter(db, dataDir));
// 契約は金額を持つため GET も admin 限定。ガードはルータ内で '/subscription-contracts' にスコープしている
app.use('/api', createSubscriptionContractsRouter(db));
app.use('/api', createPriceRecordsRouter(db));
app.use('/api', createPlatformsRouter(db, dataDir));
// GET を含め全操作が admin 限定。ガードはルータ内で '/users' にスコープしている
// （ここで app.use('/api', requireAdmin, ...) と書くと /api 全体が admin 限定になる）
app.use('/api', createUsersRouter(db));
// creators/publishers/series/platforms より前に置く。".../merge" は数値 id ではないため
// 各ルータの PUT/DELETE ":id" と衝突する実害は無いが、apiScopeRules.ts の総称ルールが
// 数値 id までしか見ないのと同じ理由で、専用ルートは先に確定させておく（/tags/remap と同じ方針）
app.use('/api', createEntityMergeRouter(db, dataDir));
app.use('/api', createSeriesRouter(db));
app.use('/api', createPublishersRouter(db, dataDir));
app.use('/api', createCreatorsRouter(db, dataDir));
app.use('/api', createPeopleSuggestionsRouter(db));
// タイトル類似による引き継ぎ候補。/contents/:id の単品ガードに捕まらないよう
// トップレベルに置く（search-suggestions / people-suggestions と同じ扱い）
app.use('/api', createCarryoverCandidatesRouter(db));
app.use('/api', createRelationUrlMatchesRouter(db));
app.use('/api', createDuplicatesRouter(db, dataDir, backgroundTasks));
// 差分グループの一括走査。/contents/:id の単品ガードに捕まらないよう
// トップレベルに置く（duplicates と同じ理由）
app.use('/api', createDiffGroupsRouter(db, dataDir, backgroundTasks));
// ComicInfo.xml の一括書き込み。/contents/:id の単品ガードに捕まらないよう
// トップレベルに置く（duplicates と同じ理由）
app.use('/api', createComicInfoBulkWriteRouter(db, dataDir, backgroundTasks));
// 採録の受け皿（ブラウザ拡張）。作品は作らず溜めるだけなので contents 配下に置かない
// （/api/contents/:id の単品ガードに :id='inbox' として捕まるのを避ける意味もある）
app.use('/api', createInboxRouter(db, dataDir));
// 採録に添える実体ファイルを tusd へ送る中継口。createUploadRouter と同じ tusd を使うが、
// 拡張のキー（inbox:write）に作品側アップロードの権限まで渡さないよう口を分けてある
app.use('/api', createInboxUploadsRouter(db, dataDir, tusdUrl));
// バックグラウンドタスクの観測（一覧・中断・破棄）。開始は種類ごとの API 側にある
app.use('/api', createBackgroundTasksRouter(backgroundTasks));
// アップロードタスク（作品の追加・編集のアップロード履歴）。GET は自分の分 / admin は全員分
app.use('/api', createUploadTasksRouter(db, dataDir));
// SSE（GET /api/events）。管理者のブラウザへ「変わった」合図を流す
app.use('/api', createServerEventsRouter({ hub: serverEvents }));
app.use('/api', createFavoritesRouter(db));
app.use('/api', createContentListsRouter(db));
app.use('/api', createPlaylistsRouter(db));
app.use('/api', createBookmarkListsRouter(db));
app.use('/api', createBookmarkListItemsRouter(db));
app.use('/api', createTagCategoriesRouter(db));
app.use('/api', createMasterCsvRouter(db, dataDir));
app.use('/api', createSettingsViewerRouter(db));
app.use('/api', createSettingsVideoRouter(dataDir));
app.use('/api', createSettingsCompletionListsRouter(dataDir));
app.use('/api', createSettingsContentsViewRouter(dataDir));
app.use('/api', createSettingsViewsRouter(db));
// 統計設定は全体（settings.json・admin 限定）と個人（UserSetting）の2系統をパスで分けて持つ
app.use('/api', createSettingsStatsRouter(dataDir, db));
// 重複検出（取り込み時に指紋を計算するか）。サーバー全体の取り込み動作なので PUT は admin 限定
app.use('/api', createSettingsDuplicatesRouter(dataDir));
// アップロードの安全弁（1ファイルの上限・ディスク予約）。PUT は admin 限定
app.use('/api', createSettingsUploadsRouter(dataDir));
// 取り込む画像（アイコン・バナー）の縮小 / WebP 化。PUT は admin 限定
app.use('/api', createSettingsImageImportRouter(dataDir));
// `/` の行き先（個人設定）
app.use('/api', createSettingsHomeRouter(db));
// 新着バッジの個人設定
app.use('/api', createSettingsNewBadgeRouter(db));
// ブックマークリストの連続再生の個人設定
app.use('/api', createSettingsBookmarkListPlaybackRouter(db));
app.use('/api', createSettingsSharedVisibilityRouter(db));
// タグの候補の並び順の個人設定
app.use('/api', createSettingsTagOrderRouter(db));
// transcoder は video 配信とストレージ管理で共有する（孤立セッションの判定に
// 「今アクティブな dir」が要るため、両者が同じインスタンスを見る必要がある）
const transcoder = new TranscodeSessionManager(path.join(dataDir, '.transcode'));
app.use('/api', createVideoRouter(db, dataDir, transcoder));
// A-B 区間リピート用のクリップキャッシュ。HLS トランスコードとは別の資源枠（同時生成1本）
const videoClipCache = createVideoClipCache({ dataDir });
app.use('/api', createVideoClipRouter(db, dataDir, videoClipCache));
app.use('/api', createVideoFrameExactRouter(db, dataDir));
// 区間の継ぎ目の試聴音声（その場で生成・ディスクに残さない）
app.use('/api', createLoopSeamRouter(db, dataDir));
// 区間調整モーダルの波形 peaks（全体はキャッシュ・窓はその場で計算）
app.use('/api', createMediaPeaksRouter(db, dataDir, createPeaksCache({ dataDir })));
app.use('/api', createStorageRouter(db, dataDir, transcoder));
app.use('/api', createStatsRouter(db));
app.use('/api', createAudioRouter(db, dataDir));
app.use('/api', createDocumentRouter(db, dataDir));
// GET も含め admin 限定。ガードはルータ内で '/export' にスコープしている
app.use('/api', createExportRouter(db, dataDir));
// NAS などのフォルダから取り込む（管理者限定。移行元は IMPORT_DIR）
app.use(
  '/api',
  createFolderImportRouter({
    db,
    dataDir,
    importDir: getConfig().importDir,
    registry: backgroundTasks
  })
);
// 控えの一覧・ダウンロード・復元。復元は restoreGate を閉じて DB ファイルを差し替える
app.use(
  '/api',
  createBackupsRouter({ db, dataDir, dbPath, gate: restoreGate, registry: backgroundTasks })
);
app.use('/api', createServerInfoRouter());

app.use(errorHandler);

// ============ STATIC FILE SERVING (Production) ============
if (process.env.NODE_ENV === 'production') {
  const clientPath = path.join(__dirname, '../../client');
  app.use(express.static(clientPath));

  // ビルド成果物のパスに来た要求は index.html で受けない。
  // 拾ってしまうと、ブラウザには「モジュールのはずが text/html」という
  // 原因の分からないエラーだけが出て画面が真っ白になる（配置ミスやパス誤りを
  // 素直な 404 として見せるほうが辿り着ける）。
  // **階層のどこにあっても**弾く: base を相対に戻すと /dashboard/assets/... のような
  // 要求が発生するため、先頭一致では同じ罠を防げない。アプリ側のルートに
  // assets / fonts / icons というセグメントは無いので誤爆しない
  app.get(/\/(assets|fonts|icons)\//, (_req, res) => {
    res.status(404).end();
  });

  app.get('{*path}', (_req, res) => {
    res.sendFile(path.join(clientPath, 'index.html'));
  });
}

(async () => {
  // 既存の try の外に置く: pragma 適用に失敗する＝DB 接続自体が壊れている状況であり、
  // 設定の初期化失敗として握り潰さず起動時に落として気付けるようにする
  await applySqlitePragmas(db);

  // マスタデータ（作品種別 / 格納形式 / プラットフォーム等）の初回投入。
  // テーブルが空のときだけ入れるので、既存インストールのユーザー編集とは喧嘩しない。
  // 失敗を握り潰すと「起動はするが作品を1件も登録できない」状態になるため try の外に置く
  await runMasterDataBootstrap(db);

  // 照合キー（ひらがな/カタカナ非区別検索用の影の列）の埋め戻し。失敗しても検索が
  // 一部効かないだけなので、起動は続ける
  try {
    const fixed = await reconcileMatchKeys(db);
    if (fixed > 0) logger.info('startup', 'Backfilled match keys', { fixed });
  } catch (err) {
    logger.error('startup', 'Failed to backfill match keys', err);
  }

  // 前のプロセスで finalizing のまま途切れたアップロードタスクは二度と進まないので締める。
  // 履歴の補助情報なので、失敗しても起動は止めない
  try {
    const closed = await closeFinalizingOnStartup(db, new Date());
    if (closed > 0) logger.info('startup', 'Closed unfinished upload tasks', { closed });
  } catch (err) {
    logger.error('startup', 'Failed to close unfinished upload tasks', err);
  }

  // フォルダからの取り込みも、前のプロセスで途切れた分を締める（続きは画面から始める）
  try {
    const { scans, runs } = await closeInterruptedFolderImports(db);
    if (scans + runs > 0)
      logger.info('startup', 'Closed interrupted folder imports', { scans, runs });
  } catch (err) {
    logger.error('startup', 'Failed to close interrupted folder imports', err);
  }

  // 認証の初期化も try の外に置く（同じ理由）。ここで失敗するとセットアップトークンが
  // 発行されず「ログイン画面は出るが誰も入れない」サーバーが起動してしまう。しかも
  // 下の catch に入ると「設定の初期化失敗」として報告されるため原因に辿り着けない
  // （スキーマの古い DB のまま docker compose を起動して実際に踏んだ）。
  // 握り潰さずに落とし、コンテナの再起動ループとログで気付けるようにする
  await runAuthBootstrap(db, dataDir);

  try {
    // 順序が本質: ① settings.json から viewer/views を初代 admin の UserSetting へ移送
    // → ② その後にスキーマ既定値をファイルへマテリアライズする。
    // 逆順にすると v15 マイグレーションが viewer/views を消した後のファイルを書き戻し、
    // 移送元のデータが失われる
    const settingsMigration = await runUserSettingsBootstrap(db, dataDir);

    // Zod の .default() はメモリ補完のみでファイルを更新しないため、起動時に再書き込みする。
    // ただし移送が admin 不在で保留された場合（初回セットアップ前）は書き戻さない:
    // v15 マイグレーションが viewer/views を削ったファイルを書き戻すと、
    // .v14.bak も無いまま移送元が消えてセットアップ完了後に復旧できなくなる
    if (settingsMigration !== 'deferred') {
      await readAppSettings(dataDir).then((s) => writeAppSettings(dataDir, s));
    }
  } catch (err) {
    // この try が覆うのは設定の移送とマテリアライズの2つ。
    // どちらが欠けても閲覧はできるので握り潰すが、メッセージは実態に合わせておく
    // （以前は認証の初期化まで含めて「ImageMeta tree 構築失敗」と出していた）
    logger.error('server', 'Failed to initialize settings', err);
  }
  app.listen(PORT, () => {
    logger.info('server', 'Server started', {
      port: PORT,
      database: dbPath,
      env: process.env.NODE_ENV || 'development',
      cookieSecure: cookieSecureMode
    });
  });
})();
