import { Fingerprint } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { CheckCard } from '@/components/common/CheckCard';
import { BulkTaskCard } from '@/components/bulk-tasks/BulkTaskCard';
import { BulkTaskRunningFooter } from '@/components/bulk-tasks/BulkTaskRunningFooter';
import { useFingerprintBackfill } from './useFingerprintBackfill';

/**
 * ハッシュ計算（指紋）の未計算件数と、開始・中断ボタン。管理 > 一括処理と同じ殻
 * （`BulkTaskCard`）を使う。
 *
 * **候補 0 件の理由をその場で分かるようにするための箱。** 指紋が無い作品は
 * 重複スキャンに一切出てこないので、「重複が無い」のか「まだ計算していない」のかは
 * この件数を見ないと区別できない。
 */
export function FingerprintBackfillCard({ onCompleted }: { onCompleted?: () => void }) {
  const s = useFingerprintBackfill(onCompleted);
  if (!s.visible) return null;

  const badge = s.running
    ? { label: '実行中', active: true }
    : { label: `未計算 ${s.pendingTotal} 件` };

  const footer = s.running ? (
    <BulkTaskRunningFooter
      label='計算中'
      done={s.done}
      total={s.total}
      detail={s.detail}
      onCancel={s.cancel}
      busy={s.busy}
    />
  ) : (
    <div className='flex flex-wrap items-center justify-end gap-2'>
      {s.error !== null && <span className='text-xs text-destructive'>{s.error}</span>}
      <Button disabled={!s.canStart} onClick={s.start}>
        計算を開始
      </Button>
    </div>
  );

  return (
    <BulkTaskCard
      icon={Fingerprint}
      title='ハッシュ計算'
      description='未計算の作品は候補の対象外'
      badge={badge}
      footer={footer}
    >
      <div className='flex flex-col gap-2'>
        {s.rows.map((row) => (
          <CheckCard
            key={row.key}
            id={`backfill-${row.key}`}
            label={row.label}
            checked={s.isSelected(row.key) && row.blockedReason === undefined}
            disabled={row.blockedReason !== undefined || s.busy || s.running}
            onCheckedChange={() => s.toggle(row.key)}
            trailing={
              <span className='text-xs tabular-nums text-muted-foreground'>{row.count} 件</span>
            }
            note={row.blockedReason ?? row.note}
            noteTone={row.blockedReason !== undefined ? 'destructive' : 'muted'}
          />
        ))}
      </div>
    </BulkTaskCard>
  );
}
