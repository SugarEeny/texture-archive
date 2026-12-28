// psd / clip の描画マスタ（統合/プレビュー画像を webp か png へ変換したもの）を
// `<contentDir>/.meta/rendered/` 配下に保存し、再利用する。
//
// 置き場: `<contentDir>/.meta/rendered/<sha1(ファイル名)先頭16桁>/<mtimeMs>-<size>-v{RENDERER_VERSION}/`
//   - composite.(webp|png) … 描画済みマスタ本体
//   - meta.json             … { format, width, height }（読み出し時に sharp へ問い合わせずに済む）
//   - failed.json           … 形式起因の失敗を記録（{ reason, message, failedAt }）
//
// contentDir は呼び出し側が持っているファイル自身の絶対パスから
// `path.dirname(sourceAbsPath)` で求める。`writeContentThumbnailFile`（helpers/thumbnail.ts）
// のように contentId + Prisma から buildContentPath する経路は使わない — こちらの主な
// 呼び出し元（readImageSource.ts）は最初からファイルの絶対パスを持っており、それを
// 経由して DB を引き直すのは無駄なため
import fs from 'fs/promises';
import path from 'path';
import { createHash, randomBytes } from 'crypto';
import { renderImageFile, type RenderedImageFormat } from './renderImageFile';
import { RenderedImageError, type RenderedImageFailureReason } from './renderedImageError';
import { logger } from '../logger';
import { RENDERED_DIR_NAME } from './renderedImageKinds';
import { withRenderSemaphore, resetRenderSemaphoreForTest } from './renderSemaphore';

const MODULE = 'renderedImageStore';

/** キャッシュの形式・描画アルゴリズムを変えたら上げる（既存キャッシュを無効化する） */
export const RENDERER_VERSION = 1;

const RENDERED_DIR_SEGMENTS = ['.meta', RENDERED_DIR_NAME] as const;
const COMPOSITE_BASENAME = 'composite';
const META_FILE_NAME = 'meta.json';
const FAILED_FILE_NAME = 'failed.json';

export interface RenderedImageMaster {
  /** 描画済みマスタファイルの絶対パス */
  absPath: string;
  format: RenderedImageFormat;
  width: number;
  height: number;
}

interface MetaJson {
  format: RenderedImageFormat;
  width: number;
  height: number;
}

interface FailedJson {
  reason: RenderedImageFailureReason;
  message: string;
  failedAt: string;
}

function hashPrefixOf(fileName: string): string {
  return createHash('sha1').update(fileName).digest('hex').slice(0, 16);
}

function renderedRootDir(contentDir: string): string {
  return path.join(contentDir, ...RENDERED_DIR_SEGMENTS);
}

// ── 同時実行制御 ───────────────────────────────────────────────
// 描画（psd/clip の decode + sharp encode）は CPU/メモリ負荷が高いため同時 1 本に絞る
// （セマフォ本体は ./renderSemaphore.ts、popplerBin.ts の withPopplerSemaphore と同型）。
// 同じスタンプ（同じファイル・同じ内容・同じ RENDERER_VERSION）への同時要求は、
// 新たに描画を始めず進行中の Promise を共有する（inFlight）。
// get→set の間に await を挟まないことで、同一スタンプへの後続呼び出しが必ず
// 先行呼び出しの Promise を拾えるようにしている（video/clipCache.ts と同型）。
// ただし getRenderedImageMaster 側の「readExistingMaster（null）を待っている間に
// 先行呼び出しが完了して inFlight から消える」窓は塞げない（両方 await を挟むため）。
// この窓は renderAndStore 側の二重チェック（readExistingMaster を描画前にもう一度）で拾う
const inFlight = new Map<string, Promise<RenderedImageMaster>>();

async function readExistingMaster(stampDir: string): Promise<RenderedImageMaster | null> {
  let meta: MetaJson;
  try {
    meta = JSON.parse(await fs.readFile(path.join(stampDir, META_FILE_NAME), 'utf8')) as MetaJson;
  } catch {
    return null;
  }
  const absPath = path.join(stampDir, `${COMPOSITE_BASENAME}.${meta.format}`);
  try {
    await fs.access(absPath);
  } catch {
    return null;
  }
  return { absPath, format: meta.format, width: meta.width, height: meta.height };
}

async function readFailure(stampDir: string): Promise<FailedJson | null> {
  try {
    return JSON.parse(
      await fs.readFile(path.join(stampDir, FAILED_FILE_NAME), 'utf8')
    ) as FailedJson;
  } catch {
    return null;
  }
}

async function writeFailure(stampDir: string, error: RenderedImageError): Promise<void> {
  const payload: FailedJson = {
    reason: error.reason,
    message: error.message,
    failedAt: new Date().toISOString()
  };
  await fs.mkdir(stampDir, { recursive: true });
  const tmp = path.join(stampDir, `${FAILED_FILE_NAME}.tmp`);
  await fs.writeFile(tmp, JSON.stringify(payload));
  await fs.rename(tmp, path.join(stampDir, FAILED_FILE_NAME));
}

/** 一時ディレクトリに書いてから丸ごと rename する（composite.* と meta.json を同時に見せる） */
async function writeMaster(
  stampDir: string,
  rendered: { buffer: Buffer; format: RenderedImageFormat; width: number; height: number }
): Promise<RenderedImageMaster> {
  // 呼び出し側（renderAndStore の二重チェック）が通常ここへ来る前に readExistingMaster を
  // 確認済みだが、防御的にもう一度だけ確認する。stampDir が既に完全なマスタとして
  // 残っている場合は rm+rename で壊さずそのまま返す（二重チェックがあれば通常は
  // 来ない経路だが、rm(stampDir)→rename の間は他の読み手が ENOENT を見る可能性があり、
  // 「すでに完全なものがあるのに壊して作り直す」動機が無いため安全側に倒す）
  const existing = await readExistingMaster(stampDir);
  if (existing) return existing;

  const parentDir = path.dirname(stampDir);
  await fs.mkdir(parentDir, { recursive: true });
  const tmpDir = path.join(
    parentDir,
    `.tmp-${path.basename(stampDir)}-${randomBytes(4).toString('hex')}`
  );
  await fs.mkdir(tmpDir, { recursive: true });
  try {
    const compositeName = `${COMPOSITE_BASENAME}.${rendered.format}`;
    await fs.writeFile(path.join(tmpDir, compositeName), rendered.buffer);
    const meta: MetaJson = {
      format: rendered.format,
      width: rendered.width,
      height: rendered.height
    };
    await fs.writeFile(path.join(tmpDir, META_FILE_NAME), JSON.stringify(meta));
    // 既存の同名スタンプ dir（半端な残骸等）があれば rename 前に消す
    await fs.rm(stampDir, { recursive: true, force: true });
    await fs.rename(tmpDir, stampDir);
    return {
      absPath: path.join(stampDir, compositeName),
      format: rendered.format,
      width: rendered.width,
      height: rendered.height
    };
  } catch (err) {
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
    throw err;
  }
}

/** 同じ hashPrefix 配下にある、今回のスタンプ以外のディレクトリ（古いスタンプ）を消す */
async function pruneStaleStamps(hashDir: string, currentStampName: string): Promise<void> {
  const entries = await fs.readdir(hashDir).catch(() => [] as string[]);
  await Promise.all(
    entries
      .filter((name) => name !== currentStampName)
      .map((name) => {
        const dir = path.join(hashDir, name);
        return fs.rm(dir, { recursive: true, force: true }).catch((err) => {
          logger.warn(MODULE, 'Failed to delete an old rendered master', { dir, err });
        });
      })
  );
}

async function renderAndStore(
  sourceAbsPath: string,
  stampDir: string,
  hashDir: string,
  stampName: string
): Promise<RenderedImageMaster> {
  try {
    const { master, rendered } = await withRenderSemaphore(async () => {
      // 二重チェック: getRenderedImageMaster の readExistingMaster（null）→ inFlight.get
      // の間に、先行呼び出し（同じスタンプ）が描画を完了して inFlight から自分を消す
      // ことがある。その窓で来た後続呼び出しは inFlight に何も拾えず、ここまで来て
      // しまうため、実際に描画する前にもう一度だけ確認する
      const existing = await readExistingMaster(stampDir);
      if (existing) return { master: existing, rendered: false as const };
      const image = await renderImageFile(sourceAbsPath);
      const master = await writeMaster(stampDir, image);
      return { master, rendered: true as const };
    });
    if (rendered) {
      // セマフォの外（描画そのものではないので、次の描画待ちを塞がない）
      await pruneStaleStamps(hashDir, stampName);
    }
    return master;
  } catch (error) {
    if (error instanceof RenderedImageError) {
      await writeFailure(stampDir, error);
    }
    throw error;
  }
}

export interface RenderedStamp {
  /** ソースファイルの親ディレクトリ（作品 dir） */
  contentDir: string;
  /** `.meta/rendered/<sha1(ファイル名) 先頭16桁>/` */
  hashDir: string;
  /** `hashDir` 配下の `<mtimeMs>-<size>-v<RENDERER_VERSION>/` */
  stampDir: string;
  /** `stampDir` のディレクトリ名（`path.basename(stampDir)`） */
  stampName: string;
}

/**
 * ソースファイルの絶対パスから、描画マスタの置き場所（スタンプ）を解決する。
 * stat（mtimeMs・size）とファイル名だけで決まるため、ファイルの内容・実在の
 * マスタの有無は見ない（呼び出し側が readExistingMaster 等で別途確認する）。
 * レイヤー抽出（第2段、layers-v<N>/ を stampDir の下に置く予定）からも使う想定で公開する
 */
export async function resolveRenderedStamp(sourceAbsPath: string): Promise<RenderedStamp> {
  const stat = await fs.stat(sourceAbsPath);
  const contentDir = path.dirname(sourceAbsPath);
  const fileName = path.basename(sourceAbsPath);
  const stampName = `${stat.mtimeMs}-${stat.size}-v${RENDERER_VERSION}`;
  const hashDir = path.join(renderedRootDir(contentDir), hashPrefixOf(fileName));
  const stampDir = path.join(hashDir, stampName);
  return { contentDir, hashDir, stampDir, stampName };
}

/**
 * psd/clip の描画マスタを取得する。ファイル（mtimeMs・size）が変わらない限り
 * `.meta/rendered/` 配下のキャッシュを再利用し、変わっていれば描画し直して古いスタンプを消す。
 *
 * 形式起因の失敗（{@link RenderedImageError}）だけスタンプ内に `failed.json` として記録し、
 * 以後は再デコードせず同じ失敗を即座に返す。EIO 等の一時的な IO エラー・
 * ENOENT（ファイル自体が無い）は記録しない（次回また試せるようにする）
 */
export async function getRenderedImageMaster(sourceAbsPath: string): Promise<RenderedImageMaster> {
  const { hashDir, stampDir, stampName } = await resolveRenderedStamp(sourceAbsPath);

  const existing = await readExistingMaster(stampDir);
  if (existing) return existing;

  const failure = await readFailure(stampDir);
  if (failure) {
    throw new RenderedImageError(failure.reason, failure.message);
  }

  // ここから「描画が要る」確定。get→set の間に await を挟まず dedupe する（上のコメント参照）
  const pending = inFlight.get(stampDir);
  if (pending) return pending;
  const task = renderAndStore(sourceAbsPath, stampDir, hashDir, stampName).finally(() => {
    inFlight.delete(stampDir);
  });
  inFlight.set(stampDir, task);
  return task;
}

/**
 * `.meta/rendered/` 配下から、現存しないファイル由来のディレクトリ（孤児）を消す。
 * hashPrefix（sha1 の先頭16桁）はファイル名から復元できないため、`liveFileNames` から
 * 現在有効な hashPrefix の集合を作り、含まれないディレクトリをまとめて消す。
 * ファイル削除・リネーム後の掃除（手順9予定）で使う想定
 */
export async function pruneRenderedImages(
  contentDir: string,
  liveFileNames: readonly string[]
): Promise<void> {
  const rootDir = renderedRootDir(contentDir);
  const entries = await fs.readdir(rootDir).catch(() => [] as string[]);
  if (entries.length === 0) return;
  const liveHashes = new Set(liveFileNames.map(hashPrefixOf));
  await Promise.all(
    entries
      .filter((name) => !liveHashes.has(name))
      .map((name) => {
        const dir = path.join(rootDir, name);
        return fs.rm(dir, { recursive: true, force: true }).catch((err) => {
          logger.warn(MODULE, 'Failed to delete an orphaned rendered master', { dir, err });
        });
      })
  );
}

/** テスト専用: inFlight・セマフォの待ち行列をリセットする */
export function resetRenderedImageStoreForTest(): void {
  inFlight.clear();
  resetRenderSemaphoreForTest();
}

/**
 * テスト専用: `renderAndStore`（二重チェック含む）を直接呼ぶ入口。
 * `getRenderedImageMaster` の外側チェック→inFlight 登録の窓を実タイミングで再現する
 * 代わりに、「stampDir に既にマスタがある状態で renderAndStore だけを呼ぶ」ことで
 * 二重チェックの経路を直接検証できるようにする
 */
export function _renderAndStoreForTest(
  sourceAbsPath: string,
  stampDir: string,
  hashDir: string,
  stampName: string
): Promise<RenderedImageMaster> {
  return renderAndStore(sourceAbsPath, stampDir, hashDir, stampName);
}
