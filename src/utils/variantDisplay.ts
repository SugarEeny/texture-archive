import {
  isArticleContentType,
  isAudioContentType,
  isImageContentType,
  isTextContentType,
  isVideoContentType
} from './contentTypeGroups';
import type { VariantGroupMember } from '../types/ui';

export interface ResolvedVariantMember extends VariantGroupMember {
  displayLabel: string;
  isActive: boolean;
  isViewerSupported: boolean;
}

export interface ResolvedViewerTitle {
  mainTitle: string;
  suffix: string | null;
  hasSwitcher: boolean;
}

/** 画像系（manga/cg/image）・動画・音声（audio/voice）・文章（novel）・記事（article）をビューアー対応とする */
export function isViewerSupported(contentTypeId: string): boolean {
  return (
    isImageContentType(contentTypeId) ||
    isVideoContentType(contentTypeId) ||
    isAudioContentType(contentTypeId) ||
    isTextContentType(contentTypeId) ||
    isArticleContentType(contentTypeId)
  );
}

/**
 * 名前を付けていないスロット / メンバーに自動で付く表示名。**言葉はここだけが決める。**
 *
 * ビューアー・一覧カード・作品追加/編集のタブ・ラベル入力の placeholder・ダウンロード・
 * ストレージ内訳の6箇所が、それぞれ別のリテラルで同じものを名付けていた
 * （`main`/`variant1` と `本体`/`バリアント1` の2系統）。結果として **同じ
 * `ViewerVariantModal` が、ビューアーから開くと `variant1`、カードから開くと
 * `バリアント1` を表示していた**。
 *
 * 番号の数え方は文脈ごとに正しく異なる（メンバー配列 / スロット配列 / 既存+新規の通し番号）
 * ので共通化しない。共有するのは**言葉だけ**。
 */
export const MAIN_FALLBACK_LABEL = 'main';

/** 名前未設定バリアントの表示名（n は本体を除いた 1 始まりの並び順）。 */
export function variantFallbackLabel(n: number): string {
  return `variant${n}`;
}

/**
 * variantGroup メンバー一覧に displayLabel / isActive / isViewerSupported を付与して返す。
 * @param members   ContentDetail.variantGroup
 * @param activeId  現在開いている content の id
 */
export function resolveVariantMembers(
  members: VariantGroupMember[],
  activeId: number
): ResolvedVariantMember[] {
  if (members.length === 0) return [];

  let variantCounter = 0;
  return members.map((m) => {
    let displayLabel: string;
    if (m.label) {
      displayLabel = m.label;
      if (!m.isMain) variantCounter++;
    } else if (m.isMain) {
      displayLabel = MAIN_FALLBACK_LABEL;
    } else {
      variantCounter++;
      displayLabel = variantFallbackLabel(variantCounter);
    }
    return {
      ...m,
      displayLabel,
      isActive: m.id === activeId,
      isViewerSupported: isViewerSupported(m.contentTypeId)
    };
  });
}

/**
 * 一覧カードのバリアントプレースホルダー用ラベル（本体+バリアントの並び順、members と同じ順序で返す）。
 * 名前未設定なら `main` / `variantN`（N は本体を除いた並び順。resolveVariantMembers と同じ数え方
 * — ラベル有無に関わらず非本体メンバーでカウンタを進めるため、同一バリアントがビューアーとカードで
 * 一貫した番号になる）。
 *
 * resolveVariantMembers と同じ言葉・同じ番号を返す。返す形（string[] か ResolvedVariantMember[] か）
 * だけが違う。
 */
export function resolveCardVariantLabels(members: VariantGroupMember[]): string[] {
  let variantCounter = 0;
  return members.map((m) => {
    if (m.label) {
      if (!m.isMain) variantCounter++;
      return m.label;
    }
    if (m.isMain) return MAIN_FALLBACK_LABEL;
    variantCounter++;
    return variantFallbackLabel(variantCounter);
  });
}

/**
 * 一覧カードのバリアント一覧モーダル用にメンバーを解決する。
 * ビューアーの resolveVariantMembers との違い:
 * - 一覧には「今開いている作品」が無いため isActive は常に false
 * - isViewerSupported は常に true。一覧からの遷移はビューアー非対応タイプ（files /
 *   ファイル無しの Web小説）を詳細ページへフォールバックする（resolveCardItemUrl）ため、
 *   モーダル上で選択不可にする必要がない。記事は常にビューアーへ行く
 */
export function resolveCardVariantModalMembers(
  members: VariantGroupMember[]
): ResolvedVariantMember[] {
  const labels = resolveCardVariantLabels(members);
  return members.map((m, i) => ({
    ...m,
    displayLabel: labels[i],
    isActive: false,
    isViewerSupported: true
  }));
}

/**
 * ビューア上部バーに表示するタイトル情報を返す。
 * @param contentTitle  現在開いている content の title
 * @param variantGroup  ContentDetail.variantGroup
 * @param activeId      現在開いている content の id
 * @param parentContent ContentDetail.parentContent（バリアント閲覧時に本体タイトルを取得）
 */
export function resolveViewerTitle(
  contentTitle: string,
  variantGroup: VariantGroupMember[],
  activeId: number,
  parentContent: { id: number; title: string } | null
): ResolvedViewerTitle {
  // 常に本体タイトルを表示（バリアント閲覧中は parentContent.title を使う）
  const mainTitle = parentContent ? parentContent.title : contentTitle;

  if (variantGroup.length === 0) {
    return { mainTitle, suffix: null, hasSwitcher: false };
  }

  const resolved = resolveVariantMembers(variantGroup, activeId);
  const active = resolved.find((m) => m.isActive);
  const suffix = active ? active.displayLabel : null;

  return { mainTitle, suffix, hasSwitcher: true };
}
