import { useEffect, useState } from 'react';
import { Check, Copy, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { copyText } from '@/utils/copyText';
import { RECORD_ID_ATTR } from './recordIdFocus';

const FEEDBACK_MS = 1500;

type CopyResult = 'copied' | 'failed';

const RESULT_ICONS = { copied: Check, failed: X } as const;
const RESULT_MESSAGES: Record<CopyResult, string> = {
  copied: 'コピーしました',
  failed: 'コピーできませんでした'
};

/** レコードの ID。押すと値だけ（「ID 」は付けない）をコピーする */
export function RecordIdButton({ recordId }: { recordId: string | number }) {
  const [result, setResult] = useState<CopyResult | null>(null);

  useEffect(() => {
    if (!result) return;
    const timer = setTimeout(() => setResult(null), FEEDBACK_MS);
    return () => clearTimeout(timer);
  }, [result]);

  const handleCopy = async () => {
    setResult((await copyText(String(recordId))) ? 'copied' : 'failed');
  };

  const Icon = result ? RESULT_ICONS[result] : Copy;
  return (
    <>
      <Button
        type='button'
        variant='ghost'
        size='sm'
        onClick={handleCopy}
        aria-label={`ID ${recordId} をコピー`}
        title='ID をコピー'
        className='h-7 max-w-1/2 shrink-0 gap-1.5 px-2 text-xs font-normal tabular-nums text-muted-foreground'
        {...{ [RECORD_ID_ATTR]: '' }}
      >
        <span className='truncate'>ID {recordId}</span>
        <Icon size={14} aria-hidden='true' />
      </Button>
      <span role='status' className='sr-only'>
        {result && RESULT_MESSAGES[result]}
      </span>
    </>
  );
}
