import { useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { BrandSpinner } from '@/components/common/BrandSpinner';
import { UnifiedModal } from '../UnifiedModal';
import type { ContentDetail } from '../../types/ui';
import { buildDownloadTargets } from '../../utils/downloadTargets';
import { formatSize } from '../../utils/fileUtils';
import { buildContentDownloadUrl } from '../../services/api';
import { useContentDownload } from '../../hooks/useContentDownload';
import { useDownloadSelection } from '../../hooks/useDownloadSelection';
import { DownloadTargetRow } from './DownloadTargetRow';
import { DownloadIosActions } from './DownloadIosActions';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  content: ContentDetail;
  /** 開いた直後にこのバリアントだけを選んだ状態にしたい場合の id */
  initialTargetId?: number;
}

const AUDIO_TYPES = new Set(['audio', 'voice']);

/**
 * ダウンロードするファイルを選んで開始するモーダル。
 *
 * 開始後の進捗はブラウザの DL マネージャ側に出るので、ここでは開始したら閉じる。
 * 失敗（存在しない・権限が無い等）は開始前の HEAD で検知してこの中に表示する。
 */
export function DownloadModal({ open, onOpenChange, content, initialTargetId }: Props) {
  const targets = useMemo(() => buildDownloadTargets(content), [content]);
  const selection = useDownloadSelection(targets);
  const { isPreparing, error, start, pendingShare, share, copyUrl, copyLink, copyResult } =
    useContentDownload();
  const [expandedId, setExpandedId] = useState<number | null>(initialTargetId ?? null);

  const isAudio = AUDIO_TYPES.has(content.contentTypeId);

  const handleStart = async () => {
    const url = buildContentDownloadUrl(content.id, selection.selectionParam);
    if (await start(url)) onOpenChange(false);
  };

  return (
    <UnifiedModal
      open={open}
      onOpenChange={onOpenChange}
      className='w-full sm:max-w-lg p-6 space-y-4'
    >
      <div>
        <h2 className='text-lg font-semibold'>ダウンロード</h2>
        <p className='text-sm text-muted-foreground mt-1 truncate' title={content.title}>
          {content.title}
        </p>
      </div>

      {targets.length === 0 ? (
        <p className='text-sm text-muted-foreground'>ダウンロードできるファイルがありません。</p>
      ) : (
        <div className='max-h-[45vh] overflow-y-auto space-y-2'>
          {targets.map((target) => (
            <DownloadTargetRow
              key={target.contentId}
              target={target}
              isAudio={isAudio}
              checkState={selection.checkStateOf(target.contentId)}
              selectedCount={selection.selectedCountOf(target.contentId)}
              expanded={expandedId === target.contentId}
              onToggleExpanded={() =>
                setExpandedId((prev) => (prev === target.contentId ? null : target.contentId))
              }
              onToggleTarget={() => selection.toggleTarget(target.contentId)}
              onToggleFile={(fileIndex) => selection.toggleFile(target.contentId, fileIndex)}
              isFileChecked={(fileIndex) => selection.isFileChecked(target.contentId, fileIndex)}
            />
          ))}
        </div>
      )}

      <p data-testid='download-summary' className='text-sm text-muted-foreground'>
        {selection.selectedCount}件 / 約 {formatSize(selection.totalBytes)}
        {selection.hasUnknownSize && '（サイズ不明のファイルを含む）'}
      </p>

      {error && (
        <p role='alert' className='text-sm text-destructive'>
          {error}
        </p>
      )}
      {(pendingShare || copyUrl) && (
        <div className='flex justify-end gap-2'>
          <DownloadIosActions
            pendingShare={pendingShare}
            onShare={share}
            copyUrl={copyUrl}
            onCopyLink={copyLink}
            copyResult={copyResult}
          />
        </div>
      )}

      <div className='flex justify-end gap-2'>
        <Button variant='outline' onClick={() => onOpenChange(false)}>
          キャンセル
        </Button>
        <Button
          onClick={handleStart}
          disabled={!selection.canStart || isPreparing}
          className='gap-2 has-[>[data-slot=brand-spinner]]:px-3'
        >
          {isPreparing ? <BrandSpinner size={16} /> : <Download className='size-4' />}
          ダウンロード
        </Button>
      </div>
    </UnifiedModal>
  );
}
