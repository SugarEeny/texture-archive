/**
 * 作品形式（contentTypeId）の変更可否を判定する。
 *
 * 保存レイアウト（cbz というコンテナか / 個別ファイルか）は DB に記録されておらず、
 * finalize 時の shouldAutoArchive が contentTypeId から決めた結果を、読み出し側が
 * contentTypeId から逆算している（viewerPaging / progressUtils）。そのため
 * アップロード後に contentTypeId を変えると宣言と実体がズレて壊れる。
 */

/** 同グループ内でのみ contentTypeId 変更を許可する。アップロード前に適用する。 */
export const COMPAT_GROUPS: Record<string, string> = {
  manga: 'image',
  cg: 'image',
  image: 'image',
  voice: 'audio',
  audio: 'audio',
  video: 'video',
  novel: 'text',
  files: 'files',
  article: 'article'
};

/**
 * アップロード済み（Content.path が非 null）用の厳格グループ。
 * image だけを manga/cg から切り離す — cbz(container) ↔ 個別画像(loose) で
 * ビューアーの解釈が変わり、既存の進捗・しおり・注釈・pHash のキー体系ごと壊れるため。
 * manga↔cg と voice↔audio はレイアウトが変わらないので従来どおり許可する。
 */
export const UPLOADED_COMPAT_GROUPS: Record<string, string> = {
  ...COMPAT_GROUPS,
  image: 'loose-image'
};

/**
 * 変更不可なら日本語のエラーメッセージ、可なら null を返す。
 * HTTP status の決定は呼び出し側の責務（finalizeValidation と同じ規約）。
 */
export function validateContentTypeChange(
  current: string | null,
  next: string | null,
  isUploaded: boolean,
  target: 'main' | 'variant'
): string | null {
  if (!current || !next || current === next) return null;

  // 未知の作品形式は判定材料が無いので拒否しない（従来の挙動を踏襲）
  if (!COMPAT_GROUPS[current] || !COMPAT_GROUPS[next]) return null;

  if (COMPAT_GROUPS[current] !== COMPAT_GROUPS[next]) {
    return target === 'variant'
      ? 'バリアントの作品形式が親作品と互換性がありません'
      : '互換性のない作品形式への変更はできません';
  }

  if (isUploaded && UPLOADED_COMPAT_GROUPS[current] !== UPLOADED_COMPAT_GROUPS[next]) {
    return target === 'variant'
      ? 'アップロード済みのため、バリアントの作品形式は変更できません'
      : 'アップロード済みのため、この作品形式には変更できません';
  }

  return null;
}
