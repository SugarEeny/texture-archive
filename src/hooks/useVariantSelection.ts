import { useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { ContentDetail, ContentDetailFile, ContentDetailProgress } from '../types/ui';

interface UseVariantSelection {
  /** 選択中の Content の id。本体なら content.id */
  selectedId: number;
  hasVariants: boolean;
  /** 選択中の実体のファイル一覧 */
  activeFiles: ContentDetailFile[];
  activeContentTypeId: string;
  /** 選択中の実体の進捗。バリアントは進捗を持たないので空 */
  activeProgress: ContentDetailProgress[];
  select: (id: number) => void;
}

/**
 * 詳細ページのバリアント切替。
 *
 * 切り替えるのは「実体」に関わる部分だけ（ファイル一覧・ビューアーの遷移先・
 * ダウンロード対象）で、タイトルや価格などのメタ情報は親のまま出す。
 * バリアント行は販売情報を持たないため、差し替えると空欄だらけになるからである。
 *
 * 選択は `?variant=<id>` に持たせる。リロードや戻るで復元でき、
 * バリアント id で開かれた詳細ページのリダイレクト先とも形が揃う。
 */
export function useVariantSelection(content: ContentDetail): UseVariantSelection {
  const [searchParams, setSearchParams] = useSearchParams();
  const requested = Number(searchParams.get('variant'));

  const variant = useMemo(
    () => content.childVariants.find((v) => v.id === requested),
    [content.childVariants, requested]
  );

  const select = useCallback(
    (id: number) => {
      const next = new URLSearchParams(searchParams);
      // 本体はクエリ無しを正とする（余計な ?variant= を URL に残さない）
      if (id === content.id) next.delete('variant');
      else next.set('variant', String(id));
      setSearchParams(next, { replace: true });
    },
    [content.id, searchParams, setSearchParams]
  );

  return {
    selectedId: variant?.id ?? content.id,
    hasVariants: content.childVariants.length > 0,
    activeFiles: variant?.files ?? content.files,
    activeContentTypeId: variant?.contentTypeId ?? content.contentTypeId,
    activeProgress: variant ? [] : content.progress,
    select
  };
}
