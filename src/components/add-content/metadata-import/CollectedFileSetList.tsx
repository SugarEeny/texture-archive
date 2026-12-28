// 取り込みダイアログの「作品ファイル」欄（承認済みキャンバス 1-A）。見出し + 束ごとの行。
// 本体は RadioGroup（チェック済みの行から 1 つ + 「本体にしない」）。状態は持たず、
// `resolveFilesChoice` の結果を描いて操作をコールバックで返す。

import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { COLLECTED_FILE_KIND_LABELS } from '../../../utils/collected/collectedFileSetView';
import type { ResolvedFilesChoice } from '../../../utils/collected/collectedFilesChoice';
import { CollectedFileSetRow, type RowNote } from './CollectedFileSetRow';
import type { ArticleRowInfo } from './buildArticleDropView';
import {
  ARTICLE_MAIN_VALUE,
  CollectedArticleMainRow,
  type ArticleMainInfo
} from './CollectedArticleMainRow';

const NONE_VALUE = 'none';

export interface CollectedFileSetListProps {
  choice: ResolvedFilesChoice;
  /** images の 1 枚目の URL（setId → URL） */
  previewUrls?: Readonly<Record<number, string>>;
  /** 記事本文の参照の繋がり方（setId → 注記・警告枠）。渡さなければ今までどおり */
  articleRowInfo?: Readonly<Record<number, ArticleRowInfo>>;
  onCheckedChange: (setId: number, checked: boolean) => void;
  /** 記事本文の行（本体の選択肢の先頭）。記事本文が無ければ渡さない */
  articleMain?: ArticleMainInfo;
  /** 'none' = 本体にしない / 'article' = 記事本文を本体にする */
  onMainChange: (setId: number | 'none' | 'article') => void;
  onVariantContentTypeChange: (setId: number, contentTypeId: string) => void;
}

function mainNotes(choice: ResolvedFilesChoice, kindLabel: string): RowNote[] {
  const notes: RowNote[] = [];
  if (choice.mainKindMismatch) {
    notes.push({
      tone: 'warning',
      testId: 'collected-file-set-mismatch',
      text: `選んだ作品形式に合う作品ファイルが無いため、優先順で${kindLabel}を本体にしています`
    });
  }
  if (choice.replacesLocalFiles) {
    notes.push({
      tone: 'muted',
      text: 'メインの手元のファイルは、この束に置き換わります'
    });
  }
  return notes;
}

function toMainChoice(value: string): number | 'none' | 'article' {
  if (value === NONE_VALUE || value === ARTICLE_MAIN_VALUE)
    return value === NONE_VALUE ? 'none' : 'article';
  return Number(value);
}

export function CollectedFileSetList({
  choice,
  previewUrls,
  articleRowInfo,
  articleMain,
  onCheckedChange,
  onMainChange,
  onVariantContentTypeChange
}: CollectedFileSetListProps) {
  const mainRow = choice.rows.find((r) => r.setId === choice.mainSetId);
  const value = choice.mainIsArticle
    ? ARTICLE_MAIN_VALUE
    : choice.mainSetId === null
      ? NONE_VALUE
      : String(choice.mainSetId);
  return (
    <section className='flex flex-col gap-2'>
      <div className='flex items-baseline justify-between gap-2'>
        <h3 className='text-xs font-semibold'>作品ファイル</h3>
        <span className='text-[11px] text-muted-foreground'>
          取り込む束にチェック · 本体は 1 つ
        </span>
      </div>
      <RadioGroup
        value={value}
        onValueChange={(next) => onMainChange(toMainChoice(next))}
        className='gap-2'
      >
        <ul className='flex flex-col gap-2'>
          {articleMain && (
            <CollectedArticleMainRow info={articleMain} selected={choice.mainIsArticle} />
          )}
          {choice.rows.map((row) => (
            <CollectedFileSetRow
              key={row.setId}
              row={row}
              previewUrl={previewUrls?.[row.setId]}
              articleInfo={articleRowInfo?.[row.setId]}
              extraNotes={
                row === mainRow
                  ? mainNotes(choice, COLLECTED_FILE_KIND_LABELS[row.kind].label)
                  : undefined
              }
              onCheckedChange={onCheckedChange}
              onVariantContentTypeChange={onVariantContentTypeChange}
            />
          ))}
        </ul>
        <label className='flex items-center gap-1.5 text-[11px] text-muted-foreground'>
          <RadioGroupItem value={NONE_VALUE} aria-label='本体にしない' />
          本体にしない（チェックした束はすべて差分へ載せます）
        </label>
      </RadioGroup>
    </section>
  );
}
