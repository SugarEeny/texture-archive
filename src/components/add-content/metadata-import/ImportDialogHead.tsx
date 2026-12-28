import { X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ContentTypePlaceholder } from '../../common/ContentTypePlaceholder';

interface Props {
  title: string;
  /** 出所の文言。呼び出し側が組み立て済みの1行を渡す（採録 / ファイルで文言が変わるため） */
  sourceLabel: string;
  thumbnailUrl: string | null;
  /** サムネイルを取り込むチェックが外れているなら、取り込まれない状態をその場で見せる */
  thumbnailChecked: boolean;
  contentTypeId: string;
  onClose: () => void;
}

/**
 * 取り込みダイアログの見出し。左のプレビューは「このまま進めたら何が入るか」を映す鏡で、
 * サムネイルのチェックが外れていれば（取り込まれないので）プレースホルダーへ戻す。
 */
export function ImportDialogHead({
  title,
  sourceLabel,
  thumbnailUrl,
  thumbnailChecked,
  contentTypeId,
  onClose
}: Props) {
  const showImage = Boolean(thumbnailUrl) && thumbnailChecked;

  return (
    <div className='flex items-start gap-3 border-b border-border px-5 py-4'>
      <div className='size-16 shrink-0 overflow-hidden rounded-sm border border-border bg-muted'>
        {showImage ? (
          <img
            src={thumbnailUrl ?? undefined}
            alt=''
            data-testid='import-head-thumbnail'
            className='h-full w-full object-contain'
          />
        ) : (
          <ContentTypePlaceholder contentTypeId={contentTypeId} iconSize={24} />
        )}
      </div>

      <div className='min-w-0 flex-1'>
        <p className='text-[11px] font-bold uppercase tracking-[0.08em] text-muted-foreground'>
          作品情報の確認
        </p>
        <h2 className='line-clamp-2 text-base font-semibold'>{title}</h2>
        <p className='text-xs font-medium text-muted-foreground'>{sourceLabel}</p>
      </div>

      <Button
        type='button'
        variant='ghost'
        size='icon-sm'
        aria-label='閉じる'
        onClick={onClose}
        className='shrink-0'
      >
        <X size={16} />
      </Button>
    </div>
  );
}
