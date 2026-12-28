import fs from 'fs';
import type { PrismaClient } from '../../prismaClient';
import type { SaveCollectedOutcome } from '../saveCollected';
import type { CollectedFiles } from './collectedFilesSchema';
import { fileSetDir } from './fileSetPaths';
import { allPositions, computeRemaining, removeFileSetDir } from './fileSetDisk';
import { readAppSettings } from '../../appSettings';
import { diskFreeBytes } from '../../uploads/uploadLimits';

/**
 * 採録の封筒に添えられた `files`（実体ファイルの宣言）から、束（`CollectedFileSet`）の
 * 行とディレクトリを用意する。実ファイルそのものはここでは受け取らない — 後段（tusd 経由の
 * 別口。未実装）が1ファイルずつ届けるので、ここは「受け皿を作って、何が届けばよいかを返す」
 * ところまで。
 *
 * ## 束の同一性は kind + manifest（宣言の中身）で決める
 * setId ではなく「同じ内容をもう一度送ってきたか」で判断する。拡張はネットワーク切断で
 * 同じ投函をリトライしうるので、**同じ宣言の再送は同じ束を指す**（新しい束を作り直すと
 * 途中まで届いていたファイルの置き場が変わり、やり直しになる）。
 *
 * ## 完了済み（complete）は unchanged 以外では触らない
 * 束の入れ替え（pending → complete）は全ファイル到着時に行う後段の仕事。ここでは
 * 「今の完了済みと同じ内容が再送された」（＝送り直す必要が無い）ことだけを検出する。
 * **取り込み済み（`importedAt` あり）の完了済み行も同じ扱い** — `kind`/`manifest` の比較は
 * `importedAt` を見ないので、取り込み済みの行と同じ宣言が再投函されれば同じく `unchanged` になる
 * （行は実体を持たなくても、宣言の同一性の判定には使い続ける。finalize＝C7 参照）。
 */

/** 応答に載る束の状態。呼び出し元（ルート）は `saveCollected` の結果と合わせて返す */
export type FileSetDeclareResult =
  /** saveCollected の outcome が 'kept'（姿を採用しなかった）。束には一切触れていない */
  | { outcome: 'kept' }
  /** 完了済みの束と同じ内容。送り直し不要（残っていた受信途中の束は捨てた） */
  | { outcome: 'unchanged' }
  /** 受信すべき束がある。remaining は 0 始まりの位置のうち、まだ届いていないもの */
  | { outcome: 'pending'; setId: number; remaining: number[] }
  /**
   * 新しく束を作ると全束の合計が上限（`settings.json` の `uploads.inboxFilesTotalBytes`。既定 64 GiB）を超える。
   * 採録行そのものは保存済みのまま。束は行もディレクトリも作らない
   */
  | { outcome: 'over-quota' }
  /**
   * 新しく束を作ると `data` の実ディスクの空きが足りない
   * （空き − `settings.json` の `uploads.diskReserveBytes` < 宣言の合計）。
   * 採録行そのものは保存済みのまま。束は行もディレクトリも作らない。
   * 空き容量が読めない（`diskFreeBytes` が null）場合はこの判定自体を飛ばす
   */
  | { outcome: 'disk-full' };

/** ディスクの空き判定に使う外部依存。テストでは `getFreeBytes` を固定値へ差し替える
 * （`server/helpers/uploads/uploadGate.ts` の `UploadGateDeps` と同じ注入パターン） */
export interface DeclareFileSetDeps {
  getFreeBytes: (dataDir: string) => Promise<number | null>;
}

const defaultDeclareFileSetDeps: DeclareFileSetDeps = {
  getFreeBytes: diskFreeBytes
};

/**
 * 1 回の宣言（配列で複数 kind を送った場合）の中で、先に新しく作った束の合計。
 * 全体の上限とディスクの空きを「配列の順に累積で」判定するために、`declareFileSets` が
 * 同じ 1 つを使い回す。単独の宣言では渡さなくてよい（0 から始まる）
 */
export interface DeclareAccumulator {
  newBytes: bigint;
}

/** 宣言の `name` を `names` 列の JSON 配列へ（名前の無い要素は null。1 つも無ければ列ごと null） */
function buildNames(items: CollectedFiles['items']): string | null {
  if (items.every((item) => item.name === undefined)) return null;
  return JSON.stringify(items.map((item) => item.name ?? null));
}

export interface DeclareFileSetInput {
  /** 束の親になる CollectedMetadata.id（saveCollected の結果が指す行） */
  collectedId: number;
  /** saveCollected の outcome。'kept' なら以降の入力を見ずに何もしない */
  outcome: SaveCollectedOutcome;
  /** 封筒の collectedAt（ISO 文字列）。新しく束を作る時にそのまま写す */
  collectedAt: string;
  files: CollectedFiles;
}

/**
 * manifest 文字列。キー順を固定するため、受け取った item から明示的に組み直す。
 * `page` は付いている時だけ載せる —— 載せない宣言の文字列は page 導入前と同じになり、
 * 既存の束との同一性（unchanged / 使い回し）が崩れない。付いていれば文字列に入るので、
 * 同じ画像でも何ページ目として送ったかが違えば別の宣言になる。
 * `name`（元のファイル名）は載せない — 名前だけ直しても送り直しにならないようにする（ユーザー決定）
 */
function buildManifest(items: CollectedFiles['items']): string {
  return JSON.stringify(
    items.map((item) => ({
      bytes: item.bytes,
      sha256: item.sha256,
      ...(item.page === undefined ? {} : { page: item.page })
    }))
  );
}

/**
 * 指定した束を除いた、未取り込み（`importedAt` が null）の束の totalBytes 合計。
 * 取り込み済みの行は実体（ディスク）を持たない（finalize 成功時に `removeFileSetDir` される）ので、
 * 全体の上限の合計には数えない — 数えると、行が残っているだけの取り込み済み分で
 * 新規の束が作れなくなってしまう
 */
async function sumOtherFileSets(db: PrismaClient, excludeId: number | null): Promise<bigint> {
  const agg = await db.collectedFileSet.aggregate({
    _sum: { totalBytes: true },
    where: { importedAt: null, ...(excludeId === null ? {} : { id: { not: excludeId } }) }
  });
  return agg._sum.totalBytes ?? 0n;
}

export async function declareFileSet(
  db: PrismaClient,
  dataDir: string,
  input: DeclareFileSetInput,
  deps: Partial<DeclareFileSetDeps> = {},
  accumulator: DeclareAccumulator = { newBytes: 0n }
): Promise<FileSetDeclareResult> {
  const { getFreeBytes } = { ...defaultDeclareFileSetDeps, ...deps };
  // 'kept' は姿を採用しなかった投函。束は現状維持で、読みにすら行かない
  if (input.outcome === 'kept') return { outcome: 'kept' };

  const { collectedId, files } = input;
  const manifest = buildManifest(files.items);
  // 名前は manifest に入れない。同じ宣言の再投函（unchanged / 使い回し）でも最新の名前で上書きする
  const names = buildNames(files.items);
  const fileCount = files.items.length;
  const totalBytes = files.items.reduce((sum, item) => sum + BigInt(item.bytes), 0n);

  // @@unique([collectedId, kind, state]) なので、1採録・1 kind につき complete と pending は高々1行ずつ。
  // 比べるのは同じ kind の行だけ（別の kind の束は触らない — 消すのは人。§14）
  const sets = await db.collectedFileSet.findMany({ where: { collectedId, kind: files.kind } });
  const completeSet = sets.find((s) => s.state === 'complete') ?? null;
  const pendingSet = sets.find((s) => s.state === 'pending') ?? null;

  if (completeSet && completeSet.kind === files.kind && completeSet.manifest === manifest) {
    // 送り直す必要が無い。並走していた受信途中の束（別内容だった可能性がある）は捨てる
    if (completeSet.names !== names) {
      await db.collectedFileSet.update({ where: { id: completeSet.id }, data: { names } });
    }
    if (pendingSet) {
      await db.collectedFileSet.delete({ where: { id: pendingSet.id } });
      await removeFileSetDir(dataDir, pendingSet.id);
    }
    return { outcome: 'unchanged' };
  }

  if (pendingSet && pendingSet.kind === files.kind && pendingSet.manifest === manifest) {
    // 同じ宣言の再送 = 同じ束を使い回す。上限は初回作成時に既に計上済みなので判定しない
    if (pendingSet.names !== names) {
      await db.collectedFileSet.update({ where: { id: pendingSet.id }, data: { names } });
    }
    const remaining = await computeRemaining(fileSetDir(dataDir, pendingSet.id), fileCount);
    return { outcome: 'pending', setId: pendingSet.id, remaining };
  }

  // ここから新しい束を作る。合計は「今回捨てる pending 束」（あれば）を除いて判定する。
  // 上限判定（DB 集計）とディスク空き判定（設定読み取り + statfs）は互いに依存しないため並列に投げる
  const [existingSum, settings, freeBytes] = await Promise.all([
    sumOtherFileSets(db, pendingSet?.id ?? null),
    readAppSettings(dataDir),
    getFreeBytes(dataDir)
  ]);
  if (
    existingSum + accumulator.newBytes + totalBytes >
    BigInt(settings.uploads.inboxFilesTotalBytes)
  ) {
    return { outcome: 'over-quota' };
  }

  // 実ディスクの空きが足りない場合。1ファイルの上限（maxFileBytes）は宣言の上限
  // （画像 2 GiB 等）が通常はこれ以下のためここでは見ない（`uploadGate.ts` の評価は使わない）。
  // 空き容量が読めない（statfs 不可）環境では freeBytes が null になり、この判定を飛ばす
  if (freeBytes !== null) {
    const usable = BigInt(freeBytes) - BigInt(settings.uploads.diskReserveBytes);
    if (usable < accumulator.newBytes + totalBytes) {
      return { outcome: 'disk-full' };
    }
  }

  // 旧 pending の delete と新規 create は同じトランザクションで
  // （@@unique([collectedId, kind, state]) に当たらない順序にするため）
  const created = await db.$transaction(async (tx) => {
    if (pendingSet) await tx.collectedFileSet.delete({ where: { id: pendingSet.id } });
    return tx.collectedFileSet.create({
      data: {
        collectedId,
        state: 'pending',
        kind: files.kind,
        manifest,
        names,
        fileCount,
        totalBytes,
        collectedAt: new Date(input.collectedAt)
      }
    });
  });

  accumulator.newBytes += totalBytes;

  // ディレクトリ操作は DB 確定の後。旧ディレクトリの rm は失敗しても続行する
  await fs.promises.mkdir(fileSetDir(dataDir, created.id), { recursive: true });
  if (pendingSet) await removeFileSetDir(dataDir, pendingSet.id);

  return { outcome: 'pending', setId: created.id, remaining: allPositions(fileCount) };
}
