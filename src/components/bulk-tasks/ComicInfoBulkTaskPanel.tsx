import { Info } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { CheckCard } from '../common/CheckCard';
import { ChoiceCardGroup } from '../common/ChoiceCardGroup';
import { useComicInfoBulkWrite } from '@/hooks/bulkTasks/useComicInfoBulkWrite';
import { BulkTaskCard } from './BulkTaskCard';
import { BulkTaskRunningFooter } from './BulkTaskRunningFooter';
import { ComicInfoBulkResult } from './ComicInfoBulkResult';
import type { ComicInfoBulkWriteMode } from '@/types/backgroundTasks';
import type { BulkTaskMeta } from './bulkTaskRegistry';

/** ViewerAttributeSelectionBar の範囲入力と同じ幅・見た目に揃える */
const NUMBER_INPUT_CLASS = 'w-16 rounded-lg border border-border bg-background px-2 py-1 text-sm';

const TARGET_OPTIONS: { value: ComicInfoBulkWriteMode; label: string; description: string }[] = [
  {
    value: 'pending',
    label: 'まだ書き込んでいない cbz だけ',
    description: 'ComicInfo.xml を持たない、または mdc がまだ書いていない cbz'
  },
  {
    value: 'all',
    label: '書き込み済みも見直す',
    description: '内容が同じものはスキップします'
  }
];

/**
 * ComicInfo.xml の cbz への一括書き込み。
 *
 * 進捗そのものはヘッダーのバックグラウンドタスクが持つ（`useComicInfoBulkWrite` 参照）。
 * ここは対象の選び方・開始・中断・直近の結果だけを持つ。見出し（題名・アイコン・説明）は
 * `bulkTaskRegistry.tsx` から props で受け、`BulkTaskCard` に任せる。
 */
export function ComicInfoBulkTaskPanel({ label, icon, description }: BulkTaskMeta) {
  const s = useComicInfoBulkWrite();

  const badge = s.running
    ? { label: '実行中', active: true }
    : s.status !== null
      ? { label: `未書き込み ${s.status.pendingTotal} 件` }
      : undefined;

  const footer = s.running ? (
    <BulkTaskRunningFooter
      label='書き込んでいます'
      done={s.done}
      total={s.total}
      detail={s.detail}
      onCancel={s.cancel}
      busy={s.busy}
    />
  ) : (
    <div className='flex items-center justify-between gap-4'>
      <div>
        {s.task !== null && s.task.status !== 'running' && <ComicInfoBulkResult task={s.task} />}
      </div>
      <div className='flex flex-wrap items-center justify-end gap-2'>
        {s.error !== null && <span className='text-xs text-destructive'>{s.error}</span>}
        <Button disabled={!s.canStart} onClick={s.start}>
          書き込みを始める
        </Button>
      </div>
    </div>
  );

  return (
    <BulkTaskCard icon={icon} title={label} description={description} badge={badge} footer={footer}>
      {s.status !== null && (
        <div className='space-y-0.5'>
          <p className='text-sm'>
            対象の cbz は <strong>{s.status.total}</strong> 件（まだ書き込んでいない{' '}
            {s.status.pendingTotal} 件 / 書き込み済み {s.status.alreadyWrittenTotal} 件）
          </p>
          {s.status.sampleTitles.length > 0 && (
            <p className='text-xs text-muted-foreground'>
              例: {s.status.sampleTitles.join('、')} …
            </p>
          )}
        </div>
      )}

      <div className='space-y-2'>
        <p className='text-[11px] font-bold uppercase tracking-[0.08em] text-muted-foreground'>
          対象
        </p>
        <ChoiceCardGroup
          value={s.mode}
          onChange={(v) => s.setMode(v as ComicInfoBulkWriteMode)}
          options={TARGET_OPTIONS}
        />
      </div>

      <div className='space-y-2'>
        <CheckCard
          id='comic-info-bulk-overwrite-foreign'
          label='他のツールが作った ComicInfo.xml も上書きする'
          note='元の内容は戻せません。'
          checked={s.overwriteForeign}
          onCheckedChange={s.setOverwriteForeign}
          className='border-warning'
        />
        <CheckCard
          id='comic-info-bulk-try-first'
          label={`まず ${s.tryFirstLimit} 件だけ試す`}
          note='新しく追加した作品から順に。'
          checked={s.tryFirst}
          onCheckedChange={s.setTryFirst}
        />
        {s.tryFirst && (
          <input
            type='number'
            min={1}
            aria-label='試す件数'
            value={s.tryFirstLimit}
            onChange={(e) => s.setTryFirstLimit(Number(e.target.value))}
            className={NUMBER_INPUT_CLASS}
          />
        )}
      </div>

      <p className='flex items-center gap-2 text-xs text-muted-foreground'>
        <Info size={14} className='shrink-0' aria-hidden />
        cbz を作り直すため、同期しているバックアップは差分が大きくなります。
        ハッシュ計算など他の重い処理が走っていない時に実行してください。
      </p>
    </BulkTaskCard>
  );
}
