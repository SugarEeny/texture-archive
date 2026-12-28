import type { EntitySuggestionItem } from '../../../services/api';
import { entityIconUrl } from '../../../utils/entityIconUrl';

/** 確認画面で見た目（アイコン・サムネ）を引く対象 */
export interface ConfirmEntityRef {
  kind: 'publishers' | 'creators' | 'series' | 'platforms';
  id: number | null;
  name: string;
}

/** 見た目を引く元。useEntitySuggestions() と masterData.platforms をそのまま渡す */
export interface ConfirmEntitySources {
  publishers: readonly EntitySuggestionItem[];
  creators: readonly EntitySuggestionItem[];
  series: readonly EntitySuggestionItem[];
  platforms: readonly { id: string; name: string; iconPath?: string | null }[];
}

export interface ConfirmEntityVisual {
  imageUrl: string | null;
  /** 画像が無いときのアバター文字 */
  initial: string;
}

function findByIdOrName(
  list: readonly EntitySuggestionItem[],
  ref: ConfirmEntityRef,
  allowNameFallback: boolean
): EntitySuggestionItem | undefined {
  if (ref.id !== null) return list.find((e) => e.id === ref.id);
  return allowNameFallback ? list.find((e) => e.name === ref.name) : undefined;
}

function lookupImageUrl(ref: ConfirmEntityRef, src: ConfirmEntitySources): string | null {
  switch (ref.kind) {
    case 'publishers': {
      const e = findByIdOrName(src.publishers, ref, true);
      return e ? entityIconUrl('publishers', e.id, e.iconPath) : null;
    }
    case 'creators': {
      // 同名別人を取り違えないよう id が無ければ引かない
      const e = findByIdOrName(src.creators, ref, false);
      return e ? entityIconUrl('creators', e.id, e.iconPath) : null;
    }
    case 'series':
      return src.series.find((e) => e.name === ref.name)?.imageUrl ?? null;
    case 'platforms': {
      const p = src.platforms.find((e) =>
        ref.id !== null ? e.id === String(ref.id) : e.name === ref.name
      );
      return p ? entityIconUrl('platforms', Number(p.id), p.iconPath) : null;
    }
  }
}

/** 参照からアバター / アイコンの元を引く。当たらなければ頭文字だけ返す */
export function resolveConfirmEntityVisual(
  ref: ConfirmEntityRef,
  sources: ConfirmEntitySources
): ConfirmEntityVisual {
  return { imageUrl: lookupImageUrl(ref, sources), initial: Array.from(ref.name)[0] ?? '' };
}
