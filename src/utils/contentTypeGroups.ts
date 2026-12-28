/** contentTypeId → 互換グループ名 のマッピング。同グループ内でのみ contentTypeId 変更を許可する */
export const CONTENT_TYPE_GROUPS: Record<string, string> = {
  manga: 'image',
  cg: 'image',
  image: 'image',
  voice: 'audio',
  audio: 'audio',
  video: 'video',
  novel: 'text',
  files: 'files',
  // ファイルを持たない作品（本文は article.md）。他形式とは相互に変更できない
  article: 'article'
};

/**
 * アップロード済み（Content.path が非 null）用の厳格グループ。
 * image だけを manga/cg から切り離す — cbz(container) ↔ 個別画像(loose) で
 * ビューアーの解釈が変わり、既存の進捗・しおり・注釈が壊れるため。
 * サーバー側の正は server/helpers/contentTypeChange.ts。
 */
export const UPLOADED_CONTENT_TYPE_GROUPS: Record<string, string> = {
  ...CONTENT_TYPE_GROUPS,
  image: 'loose-image'
};

/**
 * currentTypeId と同じ互換グループの作品形式だけに絞り込む。
 * isUploaded のときは厳格グループを使う。グループ表に無い id は絞り込まない。
 */
export function filterContentTypesByGroup<T extends { id: string }>(
  types: T[],
  currentTypeId: string,
  isUploaded: boolean
): T[] {
  const groups = isUploaded ? UPLOADED_CONTENT_TYPE_GROUPS : CONTENT_TYPE_GROUPS;
  const group = groups[currentTypeId];
  if (!group) return types;
  return types.filter((t) => groups[t.id] === group);
}

/**
 * 「アップロード済みであるがゆえに」選べなくなる作品形式だけを候補から除く。
 * 元から互換グループ跨ぎで選べない組み合わせ（manga → video 等）には手を出さない —
 * そちらはサーバーの既存ルールが別途拒否する領分で、候補が空になるのを避けるため。
 * 拡張子から候補を算出したあとに重ねて使う（既存バリアント用）。
 */
export function excludeUploadLockedTypes<T extends { id: string }>(
  types: T[],
  currentTypeId: string
): T[] {
  const looseGroup = CONTENT_TYPE_GROUPS[currentTypeId];
  if (!looseGroup) return types;
  const strictGroup = UPLOADED_CONTENT_TYPE_GROUPS[currentTypeId];
  return types.filter(
    (t) =>
      CONTENT_TYPE_GROUPS[t.id] !== looseGroup || UPLOADED_CONTENT_TYPE_GROUPS[t.id] === strictGroup
  );
}

export function isImageContentType(typeId: string | undefined): boolean {
  return typeId !== undefined && CONTENT_TYPE_GROUPS[typeId] === 'image';
}

export function isVideoContentType(typeId: string | undefined): boolean {
  return typeId !== undefined && CONTENT_TYPE_GROUPS[typeId] === 'video';
}

export function isAudioContentType(typeId: string | undefined): boolean {
  return typeId !== undefined && CONTENT_TYPE_GROUPS[typeId] === 'audio';
}

/**
 * 再生装置（`<audio>` / `<video>`）を持つ種別か。
 *
 * **再生キューとプレイリストの入口はこの1つで判定する**。同じ条件を呼び出し側ごとに
 * 書くと、装置を1つ足したときに片方だけ増えて食い違う（実際「キューには入るのに
 * プレイリストには入れられない」状態を作った）。サーバ側の対応物は
 * `server/helpers/playableContent.ts` の `PLAYABLE_QUEUE_TYPES`。
 */
export function isPlayableContentType(typeId: string | undefined): boolean {
  return isAudioContentType(typeId) || isVideoContentType(typeId);
}

export function isTextContentType(typeId: string | undefined): boolean {
  return typeId !== undefined && CONTENT_TYPE_GROUPS[typeId] === 'text';
}

/** ファイルを持たない「記事」作品か。ファイル無しで保存できるかの判定に使う */
export function isArticleContentType(typeId: string | undefined): boolean {
  return typeId !== undefined && CONTENT_TYPE_GROUPS[typeId] === 'article';
}
