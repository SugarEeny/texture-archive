import { Button } from '@/components/ui/button';
import type { FolderImportPreviewDto } from '@/types/folderImport';
import { formatSize } from '@/utils/fileUtils';
import { previewRows } from '@/utils/folderImport/importRunView';
import { Eyebrow } from '../Eyebrow';

interface Props {
  preview: FolderImportPreviewDto;
  busy: boolean;
  /** 前回の取り込みの結果を見る。まだ取り込んだことが無ければ null */
  onShowLastRun: (() => void) | null;
  onBack: () => void;
  onStart: () => void;
}

/** 取り込みを始める前の確認。件数・容量・元ファイルの扱いを出す */
export function ImportConfirmPanel({ preview, busy, onShowLastRun, onBack, onStart }: Props) {
  const { total, bytes, rebuiltBytes, freeBytes, newOwnerCount, unknownOwnerCount, variantCount } =
    preview;
  const totalLabel = `${total.toLocaleString()} 件`;
  const isShort = freeBytes !== null && rebuiltBytes > freeBytes;
  const mayBeShort = freeBytes !== null && !isShort && bytes > freeBytes;
  const facts = [
    { label: '取り込む作品', value: totalLabel },
    { label: '合計容量', value: formatSize(bytes) },
    { label: '保存先の空き容量', value: freeBytes === null ? '不明' : formatSize(freeBytes) }
  ];
  const notes = [
    variantCount > 0 &&
      `ほかに、バリアント ${variantCount.toLocaleString()} 件を、それぞれの作品に付けて取り込みます`,
    newOwnerCount > 0 &&
      `まだ登録の無いサークル・作者 およそ ${newOwnerCount.toLocaleString()} 件は、新しく作ります`,
    unknownOwnerCount > 0 &&
      `${unknownOwnerCount.toLocaleString()} 件は、持ち主を「不明」で登録します`
  ].filter((line) => line !== false);

  return (
    <div className='flex flex-col gap-4'>
      <dl className='flex gap-4 max-sm:flex-col max-sm:gap-2'>
        {facts.map(({ label, value }) => (
          <div key={label} className='flex-1 rounded-xl border border-border bg-card p-4'>
            <dt>
              <Eyebrow>{label}</Eyebrow>
            </dt>
            <dd className='mt-1 text-xl font-bold tabular-nums'>{value}</dd>
          </div>
        ))}
      </dl>
      {total === 0 ? (
        <p className='text-sm text-muted-foreground'>
          取り込む作品がまだ選ばれていません。照合の確認で選んでください
        </p>
      ) : (
        <ul aria-label='内訳' className='text-sm'>
          {previewRows(preview.groups).map((row) => (
            <li key={row.label} className='flex h-10 items-center border-b border-border'>
              <span className='min-w-0 flex-1 truncate'>{row.label}</span>
              <span className='font-semibold tabular-nums'>{row.count.toLocaleString()} 件</span>
              <span className='w-24 text-right tabular-nums text-muted-foreground'>
                {formatSize(row.bytes)}
              </span>
            </li>
          ))}
        </ul>
      )}
      {notes.map((line) => (
        <p key={line} className='text-xs font-medium text-muted-foreground'>
          {line}
        </p>
      ))}
      {rebuiltBytes > 0 && (
        <p className='text-xs font-medium text-muted-foreground'>
          漫画・CG のバラ画像は cbz にまとめ直すため、その分（最大 {formatSize(rebuiltBytes)}
          ）は実際に容量を使います
        </p>
      )}
      {(isShort || mayBeShort) && (
        <p
          role='alert'
          className='rounded-lg border border-warning bg-warning-soft p-3 text-xs font-medium'
        >
          {isShort
            ? '保存先の空きが足りません。空きが無くなる手前で止まり、残りは後から再開できます'
            : '移行元と保存先が別のプールにある場合は、空きが足りません。その場合は空きが無くなる手前で止まり、残りは後から再開できます'}
        </p>
      )}
      <p className='text-xs font-medium text-muted-foreground'>
        元ファイルはそのまま残ります（後から「元ファイルの片付け」で消せます）。始める前に、データベースの控えを自動で作ります
      </p>
      <div className='flex flex-wrap justify-between gap-2 pt-2 max-sm:flex-col-reverse'>
        <Button type='button' variant='outline' size='lg' onClick={onBack}>
          照合の確認へ戻る
        </Button>
        {onShowLastRun !== null && (
          <Button
            type='button'
            variant='ghost'
            size='lg'
            className='sm:mr-auto'
            onClick={onShowLastRun}
          >
            前回の結果を見る
          </Button>
        )}
        <Button type='button' size='lg' disabled={busy || total === 0} onClick={onStart}>
          {totalLabel}の取り込みを始める
        </Button>
      </div>
    </div>
  );
}
