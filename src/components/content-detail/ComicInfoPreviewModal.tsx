/**
 * DB → ComicInfo.xml 書き出し（Phase 2）のプレビューモーダル。
 *
 * cbz へはまだ書き込まない。組み立てた XML をそのまま見せるだけの読み取り専用画面。
 * 対応外の作品には理由を、書けなかった項目（役割不明なクリエイター等）は警告枠で示す
 * （`docs/design_system.md` 1.4: 警告は枠）。
 */
import { useEffect, useState } from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { X, Copy, Check } from 'lucide-react';
import { UnifiedModal } from '../UnifiedModal';
import { Button } from '../ui/button';
import { ComicInfoStateRow } from './ComicInfoStateRow';
import { ComicInfoWriteFooter } from './ComicInfoWriteFooter';
import { useComicInfoPreview } from '../../hooks/useComicInfoPreview';
import { useComicInfoWrite } from '../../hooks/useComicInfoWrite';
import { copyText } from '../../utils/copyText';
import type { ComicInfoDropped, ComicInfoPreviewReason } from '../../types/comicInfo';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  contentId: number;
}

const REASON_LABEL: Record<ComicInfoPreviewReason, string> = {
  unsupported: 'この作品は書き出しに対応していません（cbz を 1 つ持つ漫画 / CG 集のみ）',
  'multi-file': 'ファイルが複数あるため対応していません',
  'no-pages': 'ページがありません'
};

function buildDroppedLines(dropped: ComicInfoDropped): string[] {
  const lines: string[] = [];
  if (dropped.creators.length > 0) {
    lines.push(`役割が写せないクリエイター / カンマを含む名前: ${dropped.creators.join(', ')}`);
  }
  if (dropped.tags.length > 0) {
    lines.push(`カンマを含むタグ: ${dropped.tags.join(', ')}`);
  }
  if (dropped.pageTypes.length > 0) {
    lines.push(`語彙外の種別を落としたページ: ${dropped.pageTypes.join(', ')}`);
  }
  return lines;
}

function DroppedWarning({ dropped }: { dropped: ComicInfoDropped }) {
  const lines = buildDroppedLines(dropped);
  if (lines.length === 0) return null;
  return (
    <div className='rounded-lg border border-warning px-3 py-2 text-xs text-warning'>
      <p className='font-medium'>ComicInfo に書けなかった項目</p>
      <ul className='mt-1 space-y-0.5'>
        {lines.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
    </div>
  );
}

function CopyXmlButton({ xml }: { xml: string }) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1500);
    return () => clearTimeout(timer);
  }, [copied]);

  const handleCopy = async () => {
    if (await copyText(xml)) setCopied(true);
  };

  return (
    <Button
      size='sm'
      variant='ghost'
      className='absolute right-2 top-2'
      onClick={handleCopy}
      aria-label='コピー'
    >
      {copied ? <Check size={14} /> : <Copy size={14} />}
      {copied ? 'コピーしました' : 'コピー'}
    </Button>
  );
}

export function ComicInfoPreviewModal({ open, onOpenChange, contentId }: Props) {
  const { data, isLoading, error, reload } = useComicInfoPreview(contentId, open);
  const write = useComicInfoWrite(contentId, { onWritten: reload });
  const { reset: resetWrite } = write;
  const writing = write.phase === 'writing';

  useEffect(() => {
    // モーダルを閉じたら次に開いた時に idle から始める（confirm/error を持ち越さない）
    if (!open) resetWrite();
  }, [open, resetWrite]);

  return (
    <UnifiedModal
      open={open}
      onOpenChange={onOpenChange}
      closeOnBackdropClick={!writing}
      className='w-full sm:max-w-2xl p-6 space-y-4'
    >
      <div className='flex items-center justify-between'>
        <DialogPrimitive.Title className='text-sm font-semibold'>
          ComicInfo.xml
        </DialogPrimitive.Title>
        <button
          type='button'
          aria-label='閉じる'
          onClick={() => onOpenChange(false)}
          disabled={writing}
          className='p-1 rounded-sm hover:bg-accent disabled:pointer-events-none disabled:opacity-50'
        >
          <X className='size-4' />
        </button>
      </div>
      <p className='text-xs text-muted-foreground'>
        DB の内容から組み立てたプレビューです。cbz にはまだ書き込みません。
      </p>

      {isLoading && <p className='text-sm text-muted-foreground'>読み込み中…</p>}
      {!isLoading && error && <p className='text-sm text-destructive'>{error}</p>}
      {!isLoading && !error && data?.reason && (
        <p className='text-sm text-muted-foreground'>{REASON_LABEL[data.reason]}</p>
      )}
      {!isLoading && !error && data?.xml && (
        <>
          <div className='relative'>
            <pre className='max-h-[60vh] overflow-auto rounded-lg bg-muted p-3 font-mono text-xs whitespace-pre'>
              {data.xml}
            </pre>
            <CopyXmlButton xml={data.xml} />
          </div>
          <ComicInfoStateRow
            existing={data.existing}
            currentHash={data.currentHash}
            writtenHash={data.writtenHash}
            writtenAt={data.writtenAt}
          />
          <ComicInfoWriteFooter existing={data.existing} write={write} />
          <DroppedWarning dropped={data.dropped} />
        </>
      )}
    </UnifiedModal>
  );
}
