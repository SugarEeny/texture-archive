import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { sniffImageFormat } from '../../entityIcon';
import { logger } from '../../logger';
import type { PrismaClient } from '../../prismaClient';
import type { CollectedFileKind } from './collectedFilesSchema';
import {
  AFTER_ID3_BYTES,
  HEAD_BYTES,
  id3TagEnd,
  sniffAudioFormat,
  sniffLayeredImageFormat,
  sniffVideoFormat
} from './sniffMediaFormat';
import { fileSetDir, storedFileName, storedFilePrefix } from './fileSetPaths';
import { computeRemaining, removeFileSetDir } from './fileSetDisk';

const LOG_MOD = 'inbox/acceptCollectedFile';

/**
 * tusd が1ファイルの受信を終えた時点（post-finish フック。まだ未実装の A5 が呼ぶ）で、
 * そのファイルを束（`CollectedFileSet`）へ組み込む。
 *
 * フックが渡すのは `data/.tusd_uploads/<uploadId>` に置かれた実ファイルのパス
 * （`srcPath`）と、アップロード作成時にサーバーが付け直したメタデータ
 * （`inboxSetId` / `inboxIndex` を数値化したもの）だけ。拡張が名乗るファイル名・
 * Content-Type は一切信用せず、ここが唯一の検証点になる
 * （`collectedThumbnail.ts` と同じ考え方）。
 *
 * ## 検証の順序
 * 軽い確認から重い確認へ（無駄な I/O を早く切り上げるため）:
 * サイズ（stat） → 内容（sha256、ストリーム） → 形式（先頭バイト or 全体デコード）。
 * どこかで弾かれたら `srcPath` を削除して終わる。`.info` サイドカーはフック側の持ち物
 * なのでここでは触らない。
 *
 * ## 形式判定は kind ごとの表
 * 動画を足す時は `FORMAT_CHECKERS` に1行足せばよい形にしてある。
 */

export type AcceptRejectReason =
  /** 束が存在しない、または受信中（pending）でない（complete 済み・別内容に差し替え済み等） */
  | 'no-pending-set'
  /** index が 0..fileCount-1 の範囲外 */
  | 'bad-index'
  /** manifest の bytes とファイル実サイズが不一致 */
  | 'size-mismatch'
  /** manifest の sha256 と実際のハッシュが不一致 */
  | 'hash-mismatch'
  /** kind に対して不正な形式（画像なら png/jpeg/webp/gif 以外、text なら不正 UTF-8 / NUL 混入） */
  | 'bad-format';

export type AcceptResult =
  | { outcome: 'rejected'; reason: AcceptRejectReason }
  | { outcome: 'accepted'; completed: boolean };

export interface AcceptCollectedFileInput {
  setId: number;
  /** 0 始まりの位置（manifest の配列添字） */
  index: number;
  /** tusd が置いた実ファイルの絶対パス */
  srcPath: string;
}

/** manifest 文字列の1件分の形（declareFileSet.ts の buildManifest と対になる） */
interface ManifestItem {
  bytes: number;
  sha256: string;
  /** 元のファイル名。manifest には入らず、`names` 列から呼び出し側が差し込む */
  name?: string;
}

/** ファイル全体の SHA-256（16進数）。ハッシュだけ持てば十分なのでストリームで読み捨てる */
function sha256File(filePath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(filePath);
    stream.on('error', reject);
    stream.on('data', (chunk: string | Buffer) => hash.update(chunk));
    stream.on('end', () => resolve(hash.digest('hex')));
  });
}

/** 先頭だけ読む。画像のマジックバイト判定に使う（WebP の RIFF ヘッダでも12バイトで足りる） */
async function readHead(filePath: string, length: number): Promise<Buffer> {
  const handle = await fs.promises.open(filePath, 'r');
  try {
    const buf = Buffer.alloc(length);
    const { bytesRead } = await handle.read(buf, 0, length, 0);
    return buf.subarray(0, bytesRead);
  } finally {
    await handle.close();
  }
}

/**
 * images: 先頭バイトから形式判定。`sniffImageFormat` の判定表を再利用し
 * （マジックバイト表を二重に持たない）、svg / 不明は拒否する。
 * ラスターで判定できなければ psd / clip（PSB は不可）を見る
 */
async function detectImageExt(filePath: string): Promise<string | null> {
  const head = await readHead(filePath, 64);
  const format = sniffImageFormat(head);
  if (format === 'svg') return null;
  if (format === null) return sniffLayeredImageFormat(head);
  return format; // 'png' | 'webp' | 'jpeg' | 'gif' は拡張子とそのまま一致する
}

/**
 * text: ファイル全体を厳密な UTF-8 としてデコードできるか（BOM は正当な UTF-8 の一部
 * なので特別扱いしなくても通る）、かつ NUL を含まないか。上限が8MiBなので全体を読んでよい
 */
async function detectTextExt(filePath: string): Promise<string | null> {
  const buf = await fs.promises.readFile(filePath);
  if (buf.includes(0)) return null;
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(buf);
  } catch {
    return null;
  }
  return 'txt';
}

/** audio: コンテナ形式をマジックバイトで判定。ID3 タグが head を超える時はその終端から追加で読む */
async function detectAudioExt(filePath: string): Promise<string | null> {
  const head = await readHead(filePath, HEAD_BYTES);
  const id3End = id3TagEnd(head);
  if (id3End === null || id3End + AFTER_ID3_BYTES <= head.length) return sniffAudioFormat(head);
  const handle = await fs.promises.open(filePath, 'r');
  try {
    const buf = Buffer.alloc(AFTER_ID3_BYTES);
    const { bytesRead } = await handle.read(buf, 0, AFTER_ID3_BYTES, id3End);
    return sniffAudioFormat(head, buf.subarray(0, bytesRead));
  } finally {
    await handle.close();
  }
}

/** video: コンテナ形式をマジックバイトで判定 */
async function detectVideoExt(filePath: string): Promise<string | null> {
  return sniffVideoFormat(await readHead(filePath, HEAD_BYTES));
}

/**
 * other: 中身は見ない（大きさと SHA-256 の照合は済んでいる）。拡張子は宣言の `name` から取り、
 * 取れなければ `bin`。`name` は manifest ではなく `names` 列から差し込まれる
 */
async function detectOtherExt(_filePath: string, item: ManifestItem): Promise<string | null> {
  const match = /\.([A-Za-z0-9]{1,10})$/.exec(item.name ?? '');
  return match ? match[1].toLowerCase() : 'bin';
}

/**
 * kind ごとの形式判定表。kind を足す時はここに1行足す
 * （`declareFileSet.ts` の `COLLECTED_FILE_KIND_LIMITS` と対になる想定）
 */
const FORMAT_CHECKERS: Record<
  CollectedFileKind,
  (filePath: string, item: ManifestItem) => Promise<string | null>
> = {
  images: detectImageExt,
  text: detectTextExt,
  audio: detectAudioExt,
  video: detectVideoExt,
  other: detectOtherExt
};

async function removeSrcBestEffort(srcPath: string): Promise<void> {
  try {
    await fs.promises.unlink(srcPath);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return;
    logger.warn(LOG_MOD, 'Failed to delete srcPath', { srcPath, err });
  }
}

async function rejectFile(
  srcPath: string,
  setId: number,
  index: number,
  reason: AcceptRejectReason
): Promise<AcceptResult> {
  await removeSrcBestEffort(srcPath);
  logger.warn(LOG_MOD, 'Rejected a collected file', { setId, index, reason });
  return { outcome: 'rejected', reason };
}

/** 同じ位置の既存ファイル（拡張子が変わって再送された場合の古い方）を消す */
async function removeExistingAt(dir: string, index: number): Promise<void> {
  const prefix = storedFilePrefix(index);
  let names: string[];
  try {
    names = await fs.promises.readdir(dir);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return;
    throw err;
  }
  await Promise.all(
    names
      .filter((name) => name.startsWith(prefix))
      .map((name) => fs.promises.unlink(path.join(dir, name)))
  );
}

/** 同一ファイルシステム前提の rename。またぐ場合（EXDEV）だけコピー + unlink に落とす */
async function renameOrCopy(srcPath: string, destPath: string): Promise<void> {
  try {
    await fs.promises.rename(srcPath, destPath);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'EXDEV') throw err;
    await fs.promises.copyFile(srcPath, destPath);
    await fs.promises.unlink(srcPath);
  }
}

async function placeFile(dir: string, index: number, ext: string, srcPath: string): Promise<void> {
  // 束ディレクトリは declareFileSet が作成済みのはずだが、念のため（冪等・低コスト）
  await fs.promises.mkdir(dir, { recursive: true });
  await removeExistingAt(dir, index);
  await renameOrCopy(srcPath, path.join(dir, storedFileName(index, ext)));
}

/** `completeFileSet` の内部でだけ使う、競争に負けたことを示す印（DB エラーと区別するため） */
class FileSetRaceLostError extends Error {}

/**
 * 束を pending → complete へ確定する。**呼び出し側が「全ファイルが揃っている」ことを
 * 確認した上で呼ぶこと**（ここでは確認しない）。
 *
 * 最後の1ファイルはほぼ同時に複数届きうる（並列アップロード）ため、複数の呼び出しが
 * 同時にここへ来る前提で書く。`updateMany({ where: { id, state: 'pending' } })` の
 * 更新件数で勝者を1人に決め、負けた側（0件）は何もせず false を返す。
 *
 * 旧 complete 束の delete と、この束を complete にする update は**同じトランザクション**
 * （`@@unique([collectedId, state])` に一時的にも当たらない順序で、delete が先）。
 * 負けた場合は例外でトランザクション全体をロールバックし、何も変えない。
 * 旧 complete のディレクトリの rm は DB 確定の後（失敗しても warn で続行）
 */
export async function completeFileSet(
  db: PrismaClient,
  dataDir: string,
  set: { id: number; collectedId: number; kind: string }
): Promise<boolean> {
  try {
    const oldComplete = await db.$transaction(async (tx) => {
      const existing = await tx.collectedFileSet.findUnique({
        where: {
          collectedId_kind_state: {
            collectedId: set.collectedId,
            kind: set.kind,
            state: 'complete'
          }
        }
      });
      if (existing) await tx.collectedFileSet.delete({ where: { id: existing.id } });

      const updated = await tx.collectedFileSet.updateMany({
        where: { id: set.id, state: 'pending' },
        data: { state: 'complete', completedAt: new Date() }
      });
      if (updated.count === 0) throw new FileSetRaceLostError();

      return existing;
    });

    if (oldComplete) await removeFileSetDir(dataDir, oldComplete.id);
    return true;
  } catch (err) {
    if (err instanceof FileSetRaceLostError) return false;
    throw err;
  }
}

export async function acceptCollectedFile(
  db: PrismaClient,
  dataDir: string,
  input: AcceptCollectedFileInput
): Promise<AcceptResult> {
  const { setId, index, srcPath } = input;

  const set = await db.collectedFileSet.findUnique({ where: { id: setId } });
  if (!set || set.state !== 'pending') {
    return rejectFile(srcPath, setId, index, 'no-pending-set');
  }
  if (!Number.isInteger(index) || index < 0 || index >= set.fileCount) {
    return rejectFile(srcPath, setId, index, 'bad-index');
  }

  const manifest = JSON.parse(set.manifest) as ManifestItem[];
  // 元のファイル名は manifest ではなく names 列（宣言のたびに最新へ上書きされる）から取る
  const names = set.names === null ? null : (JSON.parse(set.names) as (string | null)[]);
  const expected = {
    ...(manifest[index] as ManifestItem),
    name: names?.[index] ?? undefined
  };

  const stat = await fs.promises.stat(srcPath);
  if (stat.size !== expected.bytes) {
    return rejectFile(srcPath, setId, index, 'size-mismatch');
  }

  const actualHash = await sha256File(srcPath);
  if (actualHash !== expected.sha256) {
    return rejectFile(srcPath, setId, index, 'hash-mismatch');
  }

  const checker = FORMAT_CHECKERS[set.kind as CollectedFileKind];
  if (!checker) throw new Error(`inbox: 不明な束の kind です: ${set.kind}`);
  const ext = await checker(srcPath, expected);
  if (ext === null) {
    return rejectFile(srcPath, setId, index, 'bad-format');
  }

  const dir = fileSetDir(dataDir, setId);
  await placeFile(dir, index, ext, srcPath);

  const completed =
    (await computeRemaining(dir, set.fileCount)).length === 0
      ? await completeFileSet(db, dataDir, set)
      : false;

  return { outcome: 'accepted', completed };
}
