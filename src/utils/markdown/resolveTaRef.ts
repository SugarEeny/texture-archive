import type { TaRef, TaInnerRef } from './taRef';
import { fileDisplayName } from '../fileDisplayName';

/**
 * `ta:` 参照を実際の配信 URL へ解決する。作品の種別と実在するファイルに
 * 突き合わせてから URL を作るので、存在しないページ / ファイルの参照は
 * ここで落ちて呼び出し側のプレースホルダになる。
 */
export interface TaResolveContext {
  /** 短い形（`ta:page/N` / `ta:file/N`）が指す作品 = 家族の本体。記事が子でも本体を指す */
  mainContentId: number;
  /**
   * 解決できる作品（本体 + バリアント）。`ta:content/<ID>/…` はここに居る ID だけ解決し、
   * ページ・ファイルは範囲も確かめる。**サーバーが視聴制限を当てた後の一覧だけを渡すこと**
   * （作品詳細の variantGroup がそれ。居る ID だけ解決するので、見えない作品は指せない）
   */
  members: {
    id: number;
    contentTypeId: string;
    /** 0 = 非ビューア対応 or 未確定 */
    totalPages: number;
    /** originalName は採録から取り込んだ元の名前。ダウンロード名にだけ使う（鍵は fileIndex） */
    files: { fileIndex: number; fileName: string | null; originalName?: string | null }[];
  }[];
  /**
   * ページ画像 URL のビルダー。**必ず api.getContentPageUrl を渡すこと**。
   * ここで文字列を組み立てると ?v= のキャッシュバストが落ち、
   * ページ差し替え後も古い画像が出る
   */
  pageUrl: (contentId: number, page: number, q: 'thumb' | 'light' | 'original') => string;
}

export type TaMedia =
  | { kind: 'image'; src: string }
  | { kind: 'video'; src: string }
  | { kind: 'audio'; src: string }
  | { kind: 'download'; href: string; fileName: string | null };

/** ページ画像で参照できる作品形式（cbz / 個別画像のいずれもページ番号で引ける） */
const PAGE_TYPES = new Set(['manga', 'cg', 'image']);

/**
 * ファイル参照の解決先。作品形式ごとに配信エンドポイントが違うため、
 * ここが唯一の対応表になる（未知の種別は表に無い＝解決しない）。
 */
const FILE_ENDPOINTS: Record<string, 'video' | 'audio' | 'document'> = {
  video: 'video',
  voice: 'audio',
  audio: 'audio',
  novel: 'document',
  files: 'document'
};

/**
 * その作品で使える参照の種類。**挿入ピッカーもこの関数から出す**。
 * ピッカー側に別の対応表を置くと、ズレた瞬間に「ピッカーが挿入させた参照を
 * 本文が解決できない」（＝プレースホルダになる）状態になり、型でもテストでも捕まらない。
 */
export function taRefModeFor(contentTypeId: string): 'pages' | 'files' | 'none' {
  if (PAGE_TYPES.has(contentTypeId)) return 'pages';
  if (FILE_ENDPOINTS[contentTypeId]) return 'files';
  return 'none';
}

/** 配信 URL の組み立て。src/utils/audioQueue.ts の buildAudioFileUrl と同じ形に揃えている */
function buildFileUrl(contentId: number, endpoint: string, fileIndex: number): string {
  return `/api/contents/${contentId}/${endpoint}/file?fileIndex=${fileIndex}`;
}

type Member = TaResolveContext['members'][number];

function resolvePage(member: Member, page: number, ctx: TaResolveContext): TaMedia | null {
  if (!PAGE_TYPES.has(member.contentTypeId)) return null;
  // totalPages === 0（非ビューア対応 or 未確定）はこの比較で必ず false になる
  if (page < 1 || page > member.totalPages) return null;
  // 記事は本文中に並ぶので原寸ではなく light を使う
  return { kind: 'image', src: ctx.pageUrl(member.id, page, 'light') };
}

function resolveFile(member: Member, fileIndex: number): TaMedia | null {
  const endpoint = FILE_ENDPOINTS[member.contentTypeId];
  if (!endpoint) return null;
  const file = member.files.find((f) => f.fileIndex === fileIndex);
  if (!file) return null;

  const url = buildFileUrl(member.id, endpoint, fileIndex);
  if (endpoint === 'video') return { kind: 'video', src: url };
  if (endpoint === 'audio') return { kind: 'audio', src: url };
  // 文書系はブラウザ内で再生できないため、リンクとして落とす（表示名 = 元の名前 ?? 保存名 を添える）
  return { kind: 'download', href: url, fileName: fileDisplayName(file) };
}

/** 参照の持ち主の作品と、その中を指す部分を返す。家族外の ID は null（URL 側と判定を共有する） */
export function locateTaRef(
  ref: TaRef,
  ctx: TaResolveContext
): { member: TaResolveContext['members'][number]; inner: TaInnerRef } | null {
  const contentId = ref.kind === 'content' ? ref.contentId : ctx.mainContentId;
  const inner: TaInnerRef = ref.kind === 'content' ? ref.inner : ref;
  const member = ctx.members.find((m) => m.id === contentId);
  return member ? { member, inner } : null;
}

/** 解決できなければ null（呼び出し側が「未解決の参照」プレースホルダを出す） */
export function resolveTaRef(ref: TaRef, ctx: TaResolveContext): TaMedia | null {
  const hit = locateTaRef(ref, ctx);
  if (!hit) return null;
  return hit.inner.kind === 'page'
    ? resolvePage(hit.member, hit.inner.page, ctx)
    : resolveFile(hit.member, hit.inner.fileIndex);
}
