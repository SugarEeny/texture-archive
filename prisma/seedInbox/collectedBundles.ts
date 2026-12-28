/**
 * 採録に添える作品ファイルの束（`files`）の表と、その生成・宣言。
 *
 * 生成は `prisma/seedFiles/` の生成器（`generateSpecFiles`）をそのまま使い、一時ディレクトリへ
 * 作ってからメモリへ読み込む（音声・動画は数秒、画像は数枚で小さい）。宣言（bytes / sha256 / 元の名前）は
 * 実ファイルから作るので、受け入れ（`acceptCollectedFile`）の検証と必ず一致する。
 * 束を持たない採録も残す（表に無い鍵は何も付けない）。
 */
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { CollectedFileKind } from '../../server/helpers/inbox/files/collectedFilesSchema';
import { generateSpecFiles } from '../seedFiles/seedFileGenerate';
import { safeFileName, type SeedFileSpec } from '../seedFiles/seedFileSpec';
import { collectedKey, type SeedCollectedItem } from './collectedEnvelopes';
import { SEED_STORES } from './seedInboxNames';

const [A, B, C, D] = SEED_STORES;

type ImageType = 'png' | 'psd' | 'clip';

/** 束の表 1 行。`acceptCount` があれば先頭のそのファイル数だけ受け入れる（残りは受信待ち） */
interface BundlePlanRow {
  key: string;
  kind: CollectedFileKind;
  /** 種類ごとの中身。images は形式の並び */
  images?: ImageType[];
  audioTracks?: number;
  videoFiles?: number;
  acceptCount?: number;
}

const pngs = (n: number): ImageType[] => Array.from({ length: n }, () => 'png');

/** どの採録にどの束を付けるか。表に無い採録は束なし */
export const BUNDLE_PLAN: BundlePlanRow[] = [
  { key: collectedKey(A, 'SI-0001'), kind: 'images', images: pngs(5) },
  // CG: png に psd と clip を混ぜる（§19）
  { key: collectedKey(A, 'SI-0002'), kind: 'images', images: ['png', 'png', 'psd', 'clip', 'png'] },
  { key: collectedKey(B, 'SI-0003'), kind: 'audio', audioTracks: 3 },
  { key: collectedKey(B, 'SI-0004'), kind: 'video', videoFiles: 1 },
  { key: collectedKey(D, 'SI-0005'), kind: 'text' },
  { key: collectedKey(C, 'SI-0006'), kind: 'other' },
  // 記事本文の `ta:images/1`・`ta:images/2` が指す束
  { key: collectedKey(A, 'SI-0015'), kind: 'images', images: pngs(2) },
  // 受信待ち: 6 枚宣言して 3 枚だけ受け入れる
  { key: collectedKey(D, 'SI-0016'), kind: 'images', images: pngs(6), acceptCount: 3 }
];

/** ffmpeg が要る束か（無ければ飛ばす） */
export const needsFfmpeg = (row: BundlePlanRow): boolean =>
  row.kind === 'audio' || row.kind === 'video';

export interface SeedBundleFile {
  data: Buffer;
  /** 宣言の `name`（audio / video / other だけ） */
  name?: string;
}

export interface SeedBundle {
  key: string;
  kind: CollectedFileKind;
  files: SeedBundleFile[];
  /** 受け入れる 0 始まりの index。全部でなければ受信待ちのまま残る */
  acceptIndices: number[];
}

function specFor(row: BundlePlanRow, title: string): SeedFileSpec | null {
  const pad = (n: number): string => String(n).padStart(2, '0');
  switch (row.kind) {
    case 'images':
      return {
        kind: 'images',
        title,
        files: (row.images ?? []).map((type, i) => ({ name: `${pad(i + 1)}.${type}`, type }))
      };
    case 'text':
      return { kind: 'document', title, type: 'txt' };
    case 'audio':
      return {
        kind: 'audio',
        title,
        format: 'voice',
        tracks: Array.from({ length: row.audioTracks ?? 1 }, (_, i) => ({
          name: `track${pad(i + 1)}.mp3`,
          durationMs: 3000,
          track: i + 1
        }))
      };
    case 'video':
      return {
        kind: 'video',
        title,
        files: Array.from({ length: row.videoFiles ?? 1 }, (_, i) => ({
          name: `video${pad(i + 1)}.mp4`,
          durationMs: 3000,
          dualAudio: false
        }))
      };
    case 'other':
      return {
        kind: 'rawZip',
        title,
        zips: [{ name: `${safeFileName(title)}.zip`, sizeBytes: 100 * 1024 }]
      };
  }
}

async function readBundle(
  row: BundlePlanRow,
  spec: SeedFileSpec,
  dir: string
): Promise<SeedBundle> {
  // 並びは spec の順（ディレクトリの列挙順に頼らない）
  const names =
    spec.kind === 'images'
      ? spec.files.map((f) => f.name)
      : spec.kind === 'audio'
        ? spec.tracks.map((t) => t.name)
        : spec.kind === 'video'
          ? spec.files.map((f) => f.name)
          : (await fs.readdir(dir)).sort();
  const files: SeedBundleFile[] = [];
  for (const name of names) {
    const data = await fs.readFile(path.join(dir, name));
    const named = row.kind === 'audio' || row.kind === 'video' || row.kind === 'other';
    files.push({
      data,
      ...(named ? { name } : {})
    });
  }
  const accept = row.acceptCount ?? files.length;
  return {
    key: row.key,
    kind: row.kind,
    files,
    acceptIndices: files.map((_, i) => i).slice(0, accept)
  };
}

/**
 * 表の全行の束を作る。タイトルは採録から引く（表の鍵が採録に無ければ例外）。
 * `ffmpeg` が null なら音声・動画の行は飛ばす（seedFiles と同じ縮退）
 */
export async function buildBundles(
  items: SeedCollectedItem[],
  ffmpeg: string | null
): Promise<SeedBundle[]> {
  const titles = new Map(
    items.map((i) => [i.key, i.envelope.payload.title ?? i.envelope.externalId])
  );
  const bundles: SeedBundle[] = [];
  for (const row of BUNDLE_PLAN) {
    if (needsFfmpeg(row) && !ffmpeg) continue;
    const title = titles.get(row.key);
    if (title === undefined) throw new Error(`束の表の鍵が採録に無い: ${row.key}`);
    const spec = specFor(row, title);
    if (!spec) continue;
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'ta-seed-inbox-bundle-'));
    try {
      await generateSpecFiles(spec, dir, ffmpeg);
      bundles.push(await readBundle(row, spec, dir));
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }
  }
  return bundles;
}

/** 束の宣言（封筒の `files` の 1 要素）。bytes / sha256 は実ファイルから計算する */
export function declarationOf(bundle: SeedBundle) {
  return {
    kind: bundle.kind,
    items: bundle.files.map((f) => ({
      bytes: f.data.length,
      sha256: createHash('sha256').update(f.data).digest('hex'),
      ...(f.name !== undefined ? { name: f.name } : {})
    }))
  };
}

/** 採録に宣言（`files`）を足す。同じ採録に束が 2 つ以上なら配列、1 つならオブジェクト */
export function withBundleDeclarations(
  items: SeedCollectedItem[],
  bundles: SeedBundle[]
): SeedCollectedItem[] {
  return items.map((item) => {
    const mine = bundles.filter((b) => b.key === item.key).map(declarationOf);
    if (mine.length === 0) return item;
    const files = mine.length === 1 ? mine[0] : mine;
    return { ...item, envelope: { ...item.envelope, files } };
  });
}
