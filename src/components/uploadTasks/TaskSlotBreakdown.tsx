import { formatSize } from '../../utils/fileUtils';
import type { UploadTaskSlot } from '../../../server/helpers/uploadTasks/uploadTaskTypes';
import { COLLECTED_FILE_KIND_LABELS } from '../../utils/collected/collectedFileSetView';

/** スロットの呼び名。名前が無ければ本体 / 差分（docs/design_system.md §8.1） */
function slotLabel(slot: UploadTaskSlot): string {
  return slot.label || (slot.type === 'main' ? '本体' : '差分');
}

function FileLine({ name, size }: { name: string; size: string }) {
  return (
    <div className='flex items-baseline gap-3 text-xs'>
      <span className='min-w-0 flex-1 truncate'>{name}</span>
      <span className='shrink-0 tabular-nums text-muted-foreground'>{size}</span>
    </div>
  );
}

/**
 * スロットごとのファイル内訳（本体 / 差分 / English …）。muted 面の角丸ブロック。
 * 左端はサムネ（48px）の右端に揃える（ml-15 = サムネ 48 + 間隔 12）。
 */
export function TaskSlotBreakdown({ slots }: { slots: UploadTaskSlot[] }) {
  return (
    <div className='mb-3 ml-[calc(1rem+3.75rem)] mr-4 flex flex-col gap-2 rounded-lg bg-muted p-3 @max-2xl:ml-4'>
      {slots.map((slot, i) => (
        <div key={i} className='flex items-start gap-3'>
          <span className='w-21 shrink-0 truncate text-xs font-medium text-muted-foreground'>
            {slotLabel(slot)}
          </span>
          <div className='flex min-w-0 flex-1 flex-col gap-1'>
            {slot.files.map((f, j) => (
              <FileLine key={j} name={f.name} size={formatSize(f.size)} />
            ))}
            {slot.omittedCount > 0 && (
              <span className='text-xs text-muted-foreground'>ほか {slot.omittedCount} 件</span>
            )}
            {slot.collected && (
              <FileLine
                name={`作品ファイル（${COLLECTED_FILE_KIND_LABELS[slot.collected.kind as keyof typeof COLLECTED_FILE_KIND_LABELS]?.label ?? slot.collected.kind} ${slot.collected.fileCount} 件）`}
                size={formatSize(slot.collected.totalBytes)}
              />
            )}
            {slot.files.length === 0 && !slot.collected && slot.omittedCount === 0 && (
              <span className='text-xs text-muted-foreground'>ファイルなし</span>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}
