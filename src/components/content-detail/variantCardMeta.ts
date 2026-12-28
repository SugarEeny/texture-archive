import type { ContentDetail, ContentDetailFile } from '../../types/ui';
import { MAIN_FALLBACK_LABEL, variantFallbackLabel } from '../../utils/variantDisplay';
import { formatSize } from '../../utils/fileUtils';
import type { PromoteFamilyItem } from '../../utils/promotePreview';

export interface VariantCard {
  id: number;
  /** 表示名。label → title → 自動採番（main / variantN）の順で落ちる */
  title: string;
  /** 「3ファイル · 312.0 MB」。サイズが分からなければファイル数だけ */
  subtitle: string | null;
  thumbnailUrl: string | null;
  contentTypeId: string;
  isMain: boolean;
}

/**
 * 本体 + 各バリアントを、同じ形のカードとして並べられるように直す。
 *
 * **本体もカードの1枚にする。** 「表示中」がどれなのかは、本体を別扱いにすると
 * 並びの外に置かれて分かりにくい（リファレンス DetailB も本体を先頭のカードにしている）。
 *
 * **自動採番はここで決めない。** 言葉は `utils/variantDisplay` だけが持つ（規約 §8.1）。
 * バリアント側は label → title → `variantN` の順に落ちる。title を挟むのは、
 * 「拡張パック：氷の神殿」のような固有タイトルが付く作品では連番より情報量が多いため。
 */
export function buildVariantCards(content: ContentDetail): VariantCard[] {
  const cards: VariantCard[] = [
    {
      id: content.id,
      title: content.label || MAIN_FALLBACK_LABEL,
      subtitle: describeFiles(content.files),
      thumbnailUrl: content.thumbnailUrl,
      contentTypeId: content.contentTypeId,
      isMain: true
    }
  ];

  content.childVariants.forEach((v, i) => {
    cards.push({
      id: v.id,
      title: v.label || v.title || variantFallbackLabel(i + 1),
      subtitle: describeFiles(v.files),
      thumbnailUrl: v.thumbnailUrl,
      contentTypeId: v.contentTypeId,
      isMain: false
    });
  });

  return cards;
}

/**
 * B は「128ページ · 312 MB」と書いているが、**ページ数は cbz を開かないと分からない**。
 * 一覧のためだけに全アーカイブを開く形は性能で捨てた経緯があるので、ファイル数で代える。
 */
function describeFiles(files: ContentDetailFile[]): string | null {
  const list = files ?? [];
  if (list.length === 0) return null;
  const bytes = list.reduce((sum, f) => sum + (f.fileSize ?? 0), 0);
  const count = `${list.length}ファイル`;
  return bytes > 0 ? `${count} · ${formatSize(bytes)}` : count;
}

/**
 * 「本体にする」の確認ダイアログに渡す家族の並び（本体 → バリアント。題名は DB の title、名前はラベル優先で表示側が決める）。
 * 形式名は作品形式のマスタの名前（「漫画」「CG集」）を呼び出し側が引く。グループ名（「画像」）では区別できないため
 */
export function buildPromoteItems(
  content: ContentDetail,
  typeNameOf: (contentTypeId: string) => string
): PromoteFamilyItem[] {
  const subtitleById = new Map(buildVariantCards(content).map((c) => [c.id, c.subtitle ?? '']));
  return [
    {
      id: content.id,
      isMain: true,
      title: content.title,
      label: content.label ?? null,
      typeName: typeNameOf(content.contentTypeId),
      summary: subtitleById.get(content.id) ?? ''
    },
    ...content.childVariants.map((v) => ({
      id: v.id,
      isMain: false,
      title: v.title,
      label: v.label ?? null,
      typeName: typeNameOf(v.contentTypeId),
      summary: subtitleById.get(v.id) ?? ''
    }))
  ];
}
