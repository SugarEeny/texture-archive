// 作品ファイル（束）の kind ↔ 作品形式（contentTypeId）の対応。
//
// `Record<CollectedFileKind, ...>` にしておくことで、kind が増えたとき
// （動画等）この表に対応を書き忘れると型検査で落ちる（ユーザー承認済み D6）。
// サーバ側の同じ判定は `server/helpers/inbox/files/stageFileSet.ts` の
// `assertKindMatchesContentType`（あちらは HttpError を投げる版。ここは純粋な真偽値だけ）

import {
  isAudioContentType,
  isImageContentType,
  isTextContentType,
  isVideoContentType
} from '../contentTypeGroups';
import type { CollectedFileKind } from '../../../server/helpers/inbox/files/collectedFilesSchema';
// サーバー描画が要る拡張子の表は Node 非依存のファイルに置いてあるので写さず import する
import { RENDERED_IMAGE_EXTENSIONS } from '../../../server/helpers/renderedImage/renderedImageExtensions';

/** kind に対応する作品形式を判定する関数の表。images は画像系、text は小説、audio は voice / audio、video は動画、other は files */
export const COLLECTED_FILE_KIND_MATCHERS: Record<
  CollectedFileKind,
  (contentTypeId: string) => boolean
> = {
  images: isImageContentType,
  text: isTextContentType,
  audio: isAudioContentType,
  video: isVideoContentType,
  other: (contentTypeId) => contentTypeId === 'files'
};

/** この kind の作品ファイルを、その作品形式のスロットへ置けるか */
export function collectedFileKindMatchesContentType(
  kind: CollectedFileKind,
  contentTypeId: string
): boolean {
  return COLLECTED_FILE_KIND_MATCHERS[kind](contentTypeId);
}

/**
 * 束を差分スロットへ載せるときの、kind ごとの既定の作品形式。差分の作品形式は空にできない
 * （`validateVariantSlots` が保存を止める）ので必ず埋める。images は CG集（取り込んだ後も漫画と
 * 行き来できる。「画像」はアップロード後に形式を変えられない — ユーザー決定）。人は追加ページの
 * 差分のタブで変えられる
 */
export const COLLECTED_FILE_KIND_DEFAULT_CONTENT_TYPE: Record<CollectedFileKind, string> = {
  images: 'cg',
  text: 'novel',
  audio: 'voice',
  video: 'video',
  other: 'files'
};

/** 設定で持てる、kind ごとの差分の既定の作品形式（持てない kind は固定） */
export type VariantContentTypeDefaults = Partial<Record<CollectedFileKind, string>>;

/**
 * 差分スロットの作品形式: 本体の作品形式が束の kind に合えば本体を写し、合わなければ kind の既定。
 * kind の既定は `defaults`（設定の値）で差し替えられる。差し替え値が kind に合わなければ無視する
 */
export function variantContentTypeFor(
  kind: CollectedFileKind,
  mainContentTypeId: string,
  defaults?: VariantContentTypeDefaults
): string {
  if (mainContentTypeId && collectedFileKindMatchesContentType(kind, mainContentTypeId)) {
    return mainContentTypeId;
  }
  const custom = defaults?.[kind];
  return custom && collectedFileKindMatchesContentType(kind, custom)
    ? custom
    : COLLECTED_FILE_KIND_DEFAULT_CONTENT_TYPE[kind];
}

/**
 * 束のファイル（拡張子）に合わせた差分の作品形式。images の束に psd / clip が含まれるとき、
 * 漫画・CG集は受けられない（取り込みが途中で 400 になる）ので「画像」にする。それ以外は渡された値のまま
 */
export function variantContentTypeForExts(
  kind: CollectedFileKind,
  contentTypeId: string,
  exts: readonly string[]
): string {
  const hasRendered = exts.some((e) =>
    (RENDERED_IMAGE_EXTENSIONS as readonly string[]).includes(e.toLowerCase())
  );
  if (kind === 'images' && hasRendered && (contentTypeId === 'manga' || contentTypeId === 'cg')) {
    return 'image';
  }
  return contentTypeId;
}

/** 差分の作品形式として選べる候補（その kind に合う作品形式だけ）。1 つなら画面はセレクトを出さない */
export const COLLECTED_FILE_KIND_VARIANT_OPTIONS: Record<CollectedFileKind, readonly string[]> = {
  images: ['manga', 'cg', 'image'],
  text: ['novel'],
  audio: ['voice', 'audio'],
  video: ['video'],
  other: ['files']
};
