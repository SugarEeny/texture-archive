import { ArrowDown, ArrowUp } from 'lucide-react';
import { Button } from '../ui/button';
import type { CollectedFileKind } from '../../../server/helpers/inbox/files/collectedFilesSchema';
import { normalizeKindOrder, moveKind } from '../../utils/collected/collectedFileKindOrder';
import { COLLECTED_FILE_KIND_ICONS } from '../../utils/collected/collectedFileKindIcons';
import { COLLECTED_FILE_KIND_LABELS } from '../../utils/collected/collectedFileSetView';

interface MainKindOrderFieldProps {
  /** 設定の値。手で書き換えられうるので表示前に必ず正規化する */
  order: readonly string[];
  onChange: (order: CollectedFileKind[]) => void;
}

/** 取り込みダイアログが本体の既定を選ぶときの、作品ファイルの種類の優先順。矢印で 1 つずつ動かす */
export function MainKindOrderField({ order, onChange }: MainKindOrderFieldProps) {
  const kinds = normalizeKindOrder(order);
  return (
    <div
      data-setting='本体にする作品ファイルの優先順'
      className='space-y-3 rounded-xl border border-border p-4'
    >
      <div className='space-y-0.5'>
        <p className='text-sm font-medium'>本体にする作品ファイルの優先順</p>
        <p className='text-xs text-muted-foreground'>
          取り込みダイアログで本体の既定にする順序です。その回だけダイアログで変えられます。
        </p>
      </div>
      <ol className='space-y-1'>
        {kinds.map((kind, i) => {
          const Icon = COLLECTED_FILE_KIND_ICONS[kind];
          const { label } = COLLECTED_FILE_KIND_LABELS[kind];
          return (
            <li
              key={kind}
              className='flex items-center gap-3 rounded-lg border border-border px-3 py-1.5'
            >
              <span className='w-4 text-center text-xs text-muted-foreground'>{i + 1}</span>
              <Icon className='size-4 text-muted-foreground' aria-hidden />
              <span className='flex-1 text-sm'>{label}</span>
              <Button
                type='button'
                variant='ghost'
                size='icon'
                aria-label={`${label}を上へ`}
                disabled={i === 0}
                onClick={() => onChange(moveKind(kinds, kind, 'up'))}
              >
                <ArrowUp className='size-4' />
              </Button>
              <Button
                type='button'
                variant='ghost'
                size='icon'
                aria-label={`${label}を下へ`}
                disabled={i === kinds.length - 1}
                onClick={() => onChange(moveKind(kinds, kind, 'down'))}
              >
                <ArrowDown className='size-4' />
              </Button>
            </li>
          );
        })}
      </ol>
      <p className='text-xs text-muted-foreground'>
        矢印で 1 つずつ動かします。先頭の上・末尾の下は押せません。
      </p>
    </div>
  );
}
