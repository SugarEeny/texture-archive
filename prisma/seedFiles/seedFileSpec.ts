/**
 * seed の作品定義から「どんなファイルを作るか」の仕様を導く純関数。
 *
 * materialize と各生成器の間の契約。作品 id は含めない（再 seed で変わるため、
 * 絵にもキャッシュキーにも入れない）。乱数は題名から作り、実行のたびに同じ値になる。
 */
import { createHash } from 'node:crypto';
import { createRandom, randomInt } from './seedRandom';
import type { HiresHeight } from './avArgs';

/** 生成器の出力が変わったら上げる（キャッシュキーに混ぜて古い生成物を捨てる） */
export const GENERATOR_VERSION = 4;

export type ImageFileType = 'png' | 'psd' | 'clip' | 'bmp';

export type SeedFileSpec =
  | {
      kind: 'pages';
      title: string;
      format: 'manga' | 'cg';
      pages: number;
      /**
       * 親の先頭ページに印を重ねた派生。parentKey は親の cacheKey。
       * 絵は親の題名・総ページ数で描くので、親の値も持つ（生成器が親を引かずに済む）
       */
      variantOf?: { parentKey: string; parentTitle: string; parentPages: number; mark: string };
    }
  | { kind: 'images'; title: string; files: Array<{ name: string; type: ImageFileType }> }
  | {
      kind: 'audio';
      title: string;
      format: 'voice' | 'audio';
      tracks: Array<{ name: string; durationMs: number; track: number }>;
    }
  | {
      kind: 'video';
      title: string;
      /** hevc / height は持つ時だけ書く（無い値を書くと既存の動画のキャッシュキーが変わる） */
      files: Array<{
        name: string;
        durationMs: number;
        dualAudio: boolean;
        hevc?: true;
        height?: HiresHeight;
      }>;
    }
  | { kind: 'document'; title: string; type: 'txt' | 'epub' }
  /** 画像以外を詰めた zip（ゲーム風の「その他ファイル」）。zips は書庫 1 つ以上 */
  | { kind: 'rawZip'; title: string; zips: Array<{ name: string; sizeBytes: number }> };

export interface SeedWorkInput {
  title: string;
  contentTypeId: string;
  fileCount?: number;
}

/** SEED_FILES=0 のときに入れる、DB だけの ContentFile 行 */
export interface DbOnlyRow {
  fileIndex: number;
  fileName: string;
  length: number | null;
}

const MIN = 60_000;
/** 例外の長尺（しおり位置 45000〜90000ms より長くする必要がある） */
const LONG_TRACK: Record<string, { track: number; durationMs: number }> = {
  癒しのASMR音声パック: { track: 1, durationMs: 60 * MIN }
};
const LONG_VIDEO: Record<string, number> = { サイバーパンク短編映画: 10 * MIN };
/** 2 音声トラックにする動画（題名 + ファイル番号 0 始まり） */
const DUAL_AUDIO = { title: '魔法少女アニメ OVA Vol.1', index: 0 };
/** 変換（HLS）を必ず通す HEVC / mkv の動画（動作確認用） */
const HEVC_VIDEO_TITLE = 'HEVC変換確認用 動画';
/** 高解像度の確認用の動画（iPhone の quota・メモリ、区間ループの重さを見る）。尺は 2 分 */
const HIRES_VIDEO: Record<string, HiresHeight> = {
  '1080p確認用 動画': 1080,
  '4K確認用 動画': 2160
};
const HIRES_VIDEO_MS = 2 * MIN;
/** 拡張子の混ぜ方（題名 → 0 始まりの位置） */
const MIXED_IMAGES: Record<string, { type: ImageFileType; indexes: number[] }> = {
  ゲームUI素材パック: { type: 'psd', indexes: [1, 11, 21] },
  '開発日誌まとめ Vol.1': { type: 'clip', indexes: [5] },
  // 動作確認用。BMP のページ（画面表示・変換の確認）
  'BMP形式ページ確認用 画像集': { type: 'bmp', indexes: [1, 3] }
};

const pad = (n: number, width = 2) => String(n).padStart(width, '0');

/** cbz の中のページ名。999 ページまでは ja の localeCompare と numeric の並びが一致する */
export function pageName(index: number): string {
  return `p${pad(index + 1, 3)}.jpg`;
}

function trackDuration(title: string, format: 'voice' | 'audio', track: number): number {
  const long = LONG_TRACK[title];
  if (long && long.track === track) return long.durationMs;
  const random = createRandom(`${title}#track${track}`);
  // 秒単位で決める（ミリ秒の端数は持たせない）
  return format === 'voice' ? randomInt(random, 60, 240) * 1000 : randomInt(random, 40, 150) * 1000;
}

function videoDuration(title: string, index: number): number {
  const long = LONG_VIDEO[title];
  if (long) return long;
  if (HIRES_VIDEO[title]) return HIRES_VIDEO_MS;
  return randomInt(createRandom(`${title}#video${index + 1}`), 15, 60) * 1000;
}

function buildImages(title: string, count: number): SeedFileSpec {
  const mixed = MIXED_IMAGES[title];
  const files = Array.from({ length: count }, (_, i) => {
    const type: ImageFileType = mixed?.indexes.includes(i) ? mixed.type : 'png';
    return { name: `${pad(i + 1, 3)}.${type}`, type };
  });
  return { kind: 'images', title, files };
}

/** 作品定義から仕様を作る。ファイルを持たない種別・件数なしは null */
export function buildSeedFileSpec(input: SeedWorkInput): SeedFileSpec | null {
  const { title, contentTypeId, fileCount } = input;
  switch (contentTypeId) {
    case 'manga':
    case 'cg':
      return fileCount ? { kind: 'pages', title, format: contentTypeId, pages: fileCount } : null;
    case 'image':
      return fileCount ? buildImages(title, fileCount) : null;
    case 'voice':
    case 'audio':
      return fileCount
        ? {
            kind: 'audio',
            title,
            format: contentTypeId,
            tracks: Array.from({ length: fileCount }, (_, i) => ({
              name: `track${pad(i + 1)}.mp3`,
              durationMs: trackDuration(title, contentTypeId, i + 1),
              track: i + 1
            }))
          }
        : null;
    case 'video':
      return fileCount
        ? {
            kind: 'video',
            title,
            files: Array.from({ length: fileCount }, (_, i) => ({
              name: `video${pad(i + 1)}.${title === HEVC_VIDEO_TITLE ? 'mkv' : 'mp4'}`,
              durationMs: videoDuration(title, i),
              dualAudio: title === DUAL_AUDIO.title && i === DUAL_AUDIO.index,
              ...(title === HEVC_VIDEO_TITLE ? { hevc: true as const } : {}),
              ...(HIRES_VIDEO[title] ? { height: HIRES_VIDEO[title] } : {})
            }))
          }
        : null;
    case 'files': {
      // fileCount 個の zip（既定 1）。複数あるなら連番で名前を分ける
      const count = fileCount ?? 1;
      const base = safeFileName(title);
      return {
        kind: 'rawZip',
        title,
        zips: Array.from({ length: count }, (_, i) => ({
          name: count === 1 ? `${base}.zip` : `${base}_${pad(i + 1)}.zip`,
          sizeBytes: randomInt(createRandom(`${title}#zip${i + 1}`), 512 * 1024, 3 * 1024 * 1024)
        }))
      };
    }
    default:
      return null;
  }
}

/** 親の先頭 pages ページに印を重ねた差分の仕様 */
export function buildVariantSpec(
  parent: SeedFileSpec,
  variant: { title: string; pages: number; mark?: string }
): SeedFileSpec {
  if (parent.kind !== 'pages') throw new Error('差分の親は pages 仕様でなければならない');
  return {
    kind: 'pages',
    title: variant.title,
    format: parent.format,
    pages: variant.pages,
    variantOf: {
      parentKey: cacheKey(parent),
      parentTitle: parent.title,
      parentPages: parent.pages,
      mark: variant.mark ?? '差分'
    }
  };
}

/** txt / epub の作品。呼ぶのは seed 側 */
export function buildDocumentSpec(title: string, type: 'txt' | 'epub'): SeedFileSpec {
  return { kind: 'document', title, type };
}

function stableStringify(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableStringify(v)}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

/** 仕様の安定 JSON + GENERATOR_VERSION の sha1 */
export function cacheKey(spec: SeedFileSpec): string {
  return createHash('sha1')
    .update(`${GENERATOR_VERSION}:${stableStringify(spec)}`)
    .digest('hex');
}

/** ファイル名に使えない文字を _ にする */
export function safeFileName(title: string): string {
  return title.replace(/[\\/:*?"<>|]/g, '_').trim() || 'untitled';
}

/** SEED_FILES=0 のときの ContentFile 行 */
export function buildDbOnlyRows(spec: SeedFileSpec): DbOnlyRow[] {
  switch (spec.kind) {
    case 'pages':
      return [{ fileIndex: 0, fileName: 'content.cbz', length: spec.pages }];
    case 'images':
      return spec.files.map((f, i) => ({ fileIndex: i, fileName: f.name, length: null }));
    case 'audio':
      return spec.tracks.map((t, i) => ({ fileIndex: i, fileName: t.name, length: t.durationMs }));
    case 'video':
      return spec.files.map((f, i) => ({ fileIndex: i, fileName: f.name, length: f.durationMs }));
    case 'document':
      return [{ fileIndex: 0, fileName: `${safeFileName(spec.title)}.${spec.type}`, length: null }];
    case 'rawZip':
      return spec.zips.map((z, i) => ({ fileIndex: i, fileName: z.name, length: null }));
  }
}
