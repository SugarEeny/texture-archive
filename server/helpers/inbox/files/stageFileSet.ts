import fs from 'fs';
import path from 'path';
import type { PrismaClient } from '../../prismaClient';
import { HttpError } from '../../HttpError';
import { isImageContentType } from '../../finalizeValidation';
import { fileSetDir } from './fileSetPaths';

/**
 * 採録の作品ファイル（束 = `CollectedFileSet`）を、作品の staging スロットへ置く。
 *
 * **投函口（口の配線は C6）から呼ばれる想定の純粋寄りヘルパー**。ここでは束を「取り込んだ」
 * ことにしない（`importedAt` は書かない — それは finalize が成功した後の話で、C6 側の責務）。
 * ここは「staging に並べる」ところまで。
 *
 * ## 置き先は既存の staging と同じ場所・同じ規則
 * `data/.staging/<contentId>/slot_<slotIndex>/` は tusd の post-finish フック
 * （`routes/tusdHooks.ts` の `resolveTusdStagingMove`）と直接アップロード（`routes/uploadPlain.ts`）が
 * 既に使っている置き場。専用のパス組み立て関数は無く両方とも同じリテラルを直書きしているため、
 * ここでも同じ規則をそのまま使う（新しい規則を増やさない）。
 *
 * ## 印ファイル（`collected-file-sets.json`）
 * どのスロットを束からステージしたかを `data/.staging/<contentId>/collected-file-sets.json` に
 * `[{ setId, collectedId, slotIndex }, …]` として残す。tusd はスロットディレクトリの**中**にしか
 * 書かない（`resolveTusdStagingMove` の `destPath` はスロット配下）ので、この印ファイル名と衝突しない。
 *
 * ## 冪等性
 * 同じ入力で2回呼んでも同じ結果になるようにする:
 * - スロットが空、または印に同じ `slotIndex` のエントリがある（＝前回も自分が置いた）→
 *   中身を消してから置き直す
 * - 印は無いのにスロットに中身がある（手元から直接アップロードされた分）→ 409（黙って消さない）
 * - ハードリンク中に ENOENT（採録側の束が入れ替わって消えた）→ 409
 */

export interface StageFileSetInput {
  collectedId: number;
  setId: number;
  contentId: number;
  slotIndex: number;
  /**
   * 置き先スロットの作品形式。**差分スロット（slotIndex > 0）では必須**: 差分は本体と作品形式が
   * 違いうる（本体が画像・差分が音声など）ので、束の kind はこの値と照合する。
   * 本体スロット（slotIndex 0）では使わない（DB の作品の作品形式と照合する。来ても無視）
   */
  contentTypeId?: string;
}

/** `fs.promises.link` と同じ形。テストで EXDEV 等のフォールバックを注入するために差し替え可能にする */
export interface StageFileSetDeps {
  link: (existingPath: string, newPath: string) => Promise<void>;
}

/** コピーへ倒すエラーコード。ハードリンクが張れない代表的な状況（別ファイルシステム・権限・非対応・リンク数上限） */
const COPY_FALLBACK_CODES = new Set(['EXDEV', 'EPERM', 'ENOTSUP', 'EMLINK']);

/** finalize（C7）が取り込み済み印付けのために読み直すので export する */
export interface StagedFileSetEntry {
  setId: number;
  collectedId: number;
  slotIndex: number;
}

function isStagedFileSetEntry(value: unknown): value is StagedFileSetEntry {
  if (typeof value !== 'object' || value === null) return false;
  const r = value as Record<string, unknown>;
  return (
    typeof r.setId === 'number' &&
    typeof r.collectedId === 'number' &&
    typeof r.slotIndex === 'number'
  );
}

/** tusdHooks.ts / uploadPlain.ts と同じ組み立て（専用ヘルパーが無いためリテラルを合わせる） */
function stagingContentDir(dataDir: string, contentId: number): string {
  return path.join(dataDir, '.staging', String(contentId));
}

/** テストが印ファイル・スロットの実体を直接検証できるよう export する */
export function stagingSlotDir(dataDir: string, contentId: number, slotIndex: number): string {
  return path.join(stagingContentDir(dataDir, contentId), `slot_${slotIndex}`);
}

export function markerFilePath(dataDir: string, contentId: number): string {
  return path.join(stagingContentDir(dataDir, contentId), 'collected-file-sets.json');
}

/**
 * 印ファイルを読む。**finalize（C7。`routes/contents/finalize/index.ts`）も staging が
 * 消される前にこれを呼んで再利用する** — 読み書きの形を1箇所にまとめておく
 */
export async function readMarker(markerFile: string): Promise<StagedFileSetEntry[]> {
  let raw: string;
  try {
    raw = await fs.promises.readFile(markerFile, 'utf8');
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw err;
  }
  const parsed: unknown = JSON.parse(raw);
  return Array.isArray(parsed) ? parsed.filter(isStagedFileSetEntry) : [];
}

/** 一時ファイル書き込み → rename のアトミック書き込み（`appSettings/store.ts` と同じ流儀） */
async function writeMarker(markerFile: string, entries: StagedFileSetEntry[]): Promise<void> {
  const tmp = `${markerFile}.tmp`;
  await fs.promises.writeFile(tmp, JSON.stringify(entries), 'utf8');
  await fs.promises.rename(tmp, markerFile);
}

/** images は画像系、text は小説、audio は voice / audio、video は video、other は files。それ以外は 400 */
function assertKindMatchesContentType(kind: string, contentTypeId: string): void {
  if (kind === 'images') {
    if (isImageContentType(contentTypeId)) return;
    throw new HttpError(400, `画像の作品ファイルはこの作品形式には置けません（${contentTypeId}）`);
  }
  if (kind === 'text') {
    if (contentTypeId === 'novel') return;
    throw new HttpError(400, 'テキストの作品ファイルは小説の作品にのみ置けます');
  }
  if (kind === 'audio') {
    if (contentTypeId === 'voice' || contentTypeId === 'audio') return;
    throw new HttpError(400, '音声の作品ファイルは音声系の作品にのみ置けます');
  }
  if (kind === 'video') {
    if (contentTypeId === 'video') return;
    throw new HttpError(400, '動画の作品ファイルは動画の作品にのみ置けます');
  }
  if (kind === 'other') {
    if (contentTypeId === 'files') return;
    throw new HttpError(400, 'その他の作品ファイルはその他ファイルの作品にのみ置けます');
  }
  // 将来 kind を増やして contentType 側の対応を書き忘れた場合だけここへ来る
  throw new HttpError(400, `未対応の作品ファイル種別です: ${kind}`);
}

/** 実体が見つからない（束が入れ替わって消えた）ときの共通メッセージ */
function raceLostError(): HttpError {
  return new HttpError(
    409,
    '作品ファイルの実体が見つかりません（束が入れ替わった可能性があります）'
  );
}

export interface StageFileSetResult {
  staged: number;
  /**
   * true なら「同じ作品へ既に取り込み済み」で、何もしていない（`staged` は常に 0）。
   * キューがページ再読み込みで再開した時、サーバー側では既に finalize まで終わっている
   * ことがある — その場合は 409 で止めず、呼び出し側（ルート）が finalize を飛ばせるよう
   * 成功として返す（別の作品へ取り込み済みなら、これに当たらず従来どおり 409）
   */
  alreadyImported: boolean;
}

export async function stageFileSet(
  db: PrismaClient,
  dataDir: string,
  input: StageFileSetInput,
  deps: Partial<StageFileSetDeps> = {}
): Promise<StageFileSetResult> {
  const { collectedId, setId, contentId, slotIndex } = input;
  if (slotIndex > 0 && !input.contentTypeId) {
    throw new HttpError(400, '差分スロットへ置くには contentTypeId を指定してください');
  }
  const link = deps.link ?? fs.promises.link;

  // 互いに独立なので並列に引き、判定の優先順位はフェッチ後にコードで決める
  const [collected, complete, content] = await Promise.all([
    db.collectedMetadata.findUnique({ where: { id: collectedId }, select: { id: true } }),
    // setId で引く（同じ採録に kind ごとの complete が複数ありうる）。無ければ入れ替わり扱いの 409
    db.collectedFileSet.findFirst({ where: { id: setId, collectedId, state: 'complete' } }),
    db.content.findUnique({
      where: { id: contentId },
      select: { id: true, deletedAt: true, contentTypeId: true }
    })
  ]);

  if (!collected) throw new HttpError(404, '採録が見つかりません');
  if (!complete) {
    throw new HttpError(
      409,
      '指定した作品ファイルが見つかりません（束が入れ替わった可能性があります）'
    );
  }
  if (!content || content.deletedAt !== null) {
    throw new HttpError(404, '作品が見つかりません');
  }
  if (complete.importedAt !== null) {
    // 同じ作品への再送（リロード後の再開）だけ成功として返す。別の作品なら従来どおり 409
    if (complete.importedContentId === contentId) {
      return { staged: 0, alreadyImported: true };
    }
    throw new HttpError(409, 'この作品ファイルは既に取り込み済みです');
  }
  // 本体は DB の作品形式、差分は送られたスロットの作品形式（実在するものだけ）と照合する
  let slotContentTypeId = content.contentTypeId;
  if (slotIndex > 0) {
    const typeId = input.contentTypeId as string;
    const exists = await db.contentType.findUnique({ where: { id: typeId }, select: { id: true } });
    if (!exists) throw new HttpError(400, `作品形式が存在しません: ${typeId}`);
    slotContentTypeId = typeId;
  }
  assertKindMatchesContentType(complete.kind, slotContentTypeId);

  // ── ここから実体操作 ──
  const slotDir = stagingSlotDir(dataDir, contentId, slotIndex);
  const markerFile = markerFilePath(dataDir, contentId);
  const entries = await readMarker(markerFile);
  const ownedByUs = entries.some((e) => e.slotIndex === slotIndex);

  let existingNames: string[];
  try {
    existingNames = await fs.promises.readdir(slotDir);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err;
    existingNames = [];
  }
  if (existingNames.length > 0 && !ownedByUs) {
    throw new HttpError(409, 'このスロットには手元から転送済みのファイルがあります');
  }

  // 空、または印つき（＝自分が置いたもの）なので、消してから置き直す（冪等）
  await fs.promises.rm(slotDir, { recursive: true, force: true });
  await fs.promises.mkdir(slotDir, { recursive: true });

  let sourceNames: string[];
  try {
    sourceNames = (await fs.promises.readdir(fileSetDir(dataDir, setId))).sort();
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') throw raceLostError();
    throw err;
  }

  let staged = 0;
  for (const name of sourceNames) {
    const src = path.join(fileSetDir(dataDir, setId), name);
    const dest = path.join(slotDir, name);
    try {
      await link(src, dest);
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      if (code !== undefined && COPY_FALLBACK_CODES.has(code)) {
        await fs.promises.copyFile(src, dest);
      } else if (code === 'ENOENT') {
        throw raceLostError();
      } else {
        throw err;
      }
    }
    staged++;
  }

  const nextEntries = [
    ...entries.filter((e) => e.slotIndex !== slotIndex),
    { setId, collectedId, slotIndex }
  ];
  await writeMarker(markerFile, nextEntries);

  return { staged, alreadyImported: false };
}
