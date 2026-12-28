// 取り込みダイアログの作品ファイル欄の先頭に置く「記事本文」の行（承認済みキャンバス案 A）。
// 本体の RadioGroup の選択肢の 1 つ。チェックは記事本文カードのチェックを映すだけ（checked + disabled）。
// 状態は持たず、選択の可否は `ArticleMainState`（collectedFilesChoice.ts）をそのまま描く。

import { FileText } from 'lucide-react';
import { RadioGroupItem } from '@/components/ui/radio-group';
import { Checkbox } from '@/components/ui/checkbox';
import type { ArticleMainState } from '../../../utils/collected/collectedFilesChoice';
import type { ArticleRefCounts } from '../../../utils/collected/countArticleRefs';
import { COLLECTED_REF_KINDS } from '../../../../server/helpers/contentArticle/collectedRefs';

export const ARTICLE_MAIN_VALUE = 'article';

export interface ArticleMainInfo {
  /** 本文の文字数 */
  charCount: number;
  /** 本文が参照する束の件数（種類ごと。0 の種類は出さない） */
  refCounts: ArticleRefCounts;
  state: ArticleMainState;
}

const DISABLED_NOTES: Record<NonNullable<ArticleMainState['disabledReason']>, string> = {
  unchecked: '記事本文を取り込むと選べます',
  localFiles: 'メインに手元のファイルがあるため、記事本文は本体にできません'
};

const REF_KIND_LABELS = { images: '画像', audio: '音声', video: '動画', other: 'その他' } as const;

function refSummary({ refCounts }: ArticleMainInfo): string {
  const parts = COLLECTED_REF_KINDS.filter((k) => (refCounts[k] ?? 0) > 0).map(
    (k) => `${REF_KIND_LABELS[k]} ${refCounts[k]} 件`
  );
  return parts.length > 0 ? `${parts.join('・')}を参照 · 作品自身の本文` : '作品自身の本文';
}

export function CollectedArticleMainRow({
  info,
  selected
}: {
  info: ArticleMainInfo;
  /** 記事本文が本体として選ばれている */
  selected: boolean;
}) {
  const { state } = info;
  const note = selected
    ? '作品形式は「記事」になり、チェックした束はすべて差分へ載ります'
    : state.disabledReason
      ? DISABLED_NOTES[state.disabledReason]
      : null;
  return (
    <li
      data-testid='collected-article-main-row'
      data-checked={selected ? '' : undefined}
      className='grid grid-cols-[auto_auto_minmax(0,1fr)_auto] items-center rounded-lg border border-border px-3 py-2 data-checked:bg-primary-soft'
    >
      <Checkbox checked={state.checked} disabled aria-label='記事本文を取り込む' />
      <span className='ml-3 flex size-10 shrink-0 items-center justify-center rounded-sm border border-border bg-muted text-muted-foreground'>
        <FileText size={16} strokeWidth={1.5} aria-hidden='true' />
      </span>
      <span className='ml-3 flex min-w-0 flex-col'>
        <span className='truncate text-xs font-semibold'>
          {`記事本文 ${info.charCount.toLocaleString('ja-JP')} 文字`}
        </span>
        <span className='truncate text-[11px] font-medium text-muted-foreground'>
          {refSummary(info)}
        </span>
      </span>
      <label className='ml-3 flex items-center gap-1.5 text-[11px] text-muted-foreground'>
        <RadioGroupItem
          value={ARTICLE_MAIN_VALUE}
          disabled={!state.selectable}
          aria-label='記事本文を本体にする'
          className='enabled:data-[state=unchecked]:border-muted-foreground'
        />
        本体
      </label>
      {note && (
        <p
          data-testid='collected-article-main-note'
          className='col-span-4 mt-1.5 text-xs font-medium text-muted-foreground'
        >
          {note}
        </p>
      )}
    </li>
  );
}
