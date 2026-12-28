import { Fragment, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { CheckCard } from '../../common/CheckCard';
import type { ReadyCard } from '../../../utils/fileMetadata/buildReadyCards';

/** 展開時の文言はキャンバス C1-Light、SP は C1-SP の短縮版（@3xl で切り替え） */
const THUMBNAIL_ROW_LABEL = 'サムネイル — 2 つの候補からどちらかを選ぶ';
const THUMBNAIL_ROW_LABEL_COMPACT = 'サムネイルを選ぶ';

interface FilesRow {
  /** 採録の作品ファイルの行（`CollectedFileSetList`）。件数バッジへ数えるためチェックした束の数も渡す */
  node: ReactNode;
  checkedCount: number;
}

interface Props {
  cards: ReadyCard[];
  onToggle: (card: ReadyCard, next: boolean) => void;
  onToggleAll: (next: boolean) => void;
  /** 採録の作品ファイルの行（Phase C の U-C3）。渡さなければ今までどおり */
  filesRow?: FilesRow;
  /** 「サムネイル」カードの値欄に出すピックカード（`ThumbnailPickCard`）。渡さなければ今までどおり */
  thumbnailPick?: ReactNode;
  /** 記事本文カードの直下に置く警告（`ArticleDropWarning`）。カードの外の兄弟として並べる */
  articleWarning?: ReactNode;
}

/**
 * 「サムネイル」カードだけ、値のテキストの代わりにピックカードを値欄へ出す。
 * RadioGroup を CheckCard の押せる範囲（カード全体）の中に入れると、候補を押しただけで
 * チェックまで一緒に反転してしまうため、チェックの行とピックカードを別要素として並べる
 * （キャンバス C-1 も同じ構造 — チェックの `<label>` とピックカードは兄弟）
 */
function ThumbnailReadyCard({
  card,
  onToggle,
  pick
}: {
  card: ReadyCard;
  onToggle: (next: boolean) => void;
  pick: ReactNode;
}) {
  const id = `metadata-ready-${card.key}`;
  return (
    // 行は枠だけ（キャンバス C-1）。選択の面は選ばれた候補だけが持つ。行にも面を敷くと候補が溶け込み、
    // しかも has-data-[state=checked] は中のラジオにも当たるので、チェックを外しても面が残っていた
    <div className='flex flex-col gap-2 rounded-lg border border-border px-3 py-2'>
      <Label htmlFor={id} className='flex cursor-pointer items-center gap-2.5 font-normal'>
        <Checkbox
          id={id}
          checked={card.checked}
          onCheckedChange={(next) => onToggle(next === true)}
          aria-label={card.label}
          className='shrink-0'
        />
        <span className='text-xs font-medium @3xl:hidden'>{THUMBNAIL_ROW_LABEL_COMPACT}</span>
        <span className='hidden text-xs font-medium @3xl:inline'>{THUMBNAIL_ROW_LABEL}</span>
      </Label>
      <div className='pl-7'>{pick}</div>
    </div>
  );
}

/**
 * 「そのまま入る」= チェックのカードの縦 1 列。カード自体は buildReadyCards が決めた
 * 並び・文言をそのまま描くだけで、判断（何を出すか）は持たない。
 * 0 枚でも見出しは出す。左右 2 列のダイアログでは見出しがその列の名前でもあり、
 * 消すと縦罫の右が無名の空欄になる。列の空欄に次の一手は無いので、空状態は 1 行に留める
 * （design_system §7.8 のアイコン + ボタンは画面の空状態向け）
 *
 * 採録の作品ファイルの行（`filesRow`）は判断を持たず、先頭にそのまま並べるだけ。
 * チェックした束の数を `filesRow.checkedCount` で受け取り、件数バッジへ足す
 * （一括操作 `onToggleAll` との連動は呼び出し側の責務。次段 U-C4b）
 */
export function ImportReadySection({
  cards,
  onToggle,
  onToggleAll,
  filesRow,
  thumbnailPick,
  articleWarning
}: Props) {
  const checkedCount = cards.filter((c) => c.checked).length + (filesRow?.checkedCount ?? 0);
  // 全部外れているときだけ「すべて入れる」に切り替える（1件でも入っていれば「すべて外す」）
  const allOff = checkedCount === 0;
  const hasItems = cards.length > 0 || filesRow !== undefined;

  return (
    <section className='space-y-2'>
      <div className='flex min-h-8 items-center justify-between gap-2'>
        <div className='flex items-center gap-1.5'>
          <span className='text-[11px] font-bold uppercase tracking-[0.08em] text-muted-foreground'>
            そのまま入る
          </span>
          <span
            data-testid='ready-count-badge'
            className='flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-muted px-1 text-[11px] font-semibold text-muted-foreground'
          >
            {checkedCount}
          </span>
        </div>
        {hasItems && (
          <Button type='button' variant='ghost' size='sm' onClick={() => onToggleAll(allOff)}>
            {allOff ? 'すべて入れる' : 'すべて外す'}
          </Button>
        )}
      </div>

      {!hasItems ? (
        <p className='text-xs font-medium text-muted-foreground'>そのまま入る項目はありません</p>
      ) : (
        <div className='flex flex-col gap-2'>
          {filesRow?.node}
          {cards.map((card) =>
            card.key === 'thumbnail' && thumbnailPick ? (
              <ThumbnailReadyCard
                key={card.key}
                card={card}
                pick={thumbnailPick}
                onToggle={(next) => onToggle(card, next)}
              />
            ) : (
              <Fragment key={card.key}>
                <CheckCard
                  id={`metadata-ready-${card.key}`}
                  label={card.label}
                  value={card.value}
                  previous={card.previous}
                  note={card.note}
                  noteTone={card.noteTone}
                  checked={card.checked}
                  disabled={card.selectionKey === null}
                  dense
                  onCheckedChange={(next) => onToggle(card, next)}
                />
                {card.key === 'articleBody' && articleWarning}
              </Fragment>
            )
          )}
        </div>
      )}
    </section>
  );
}
