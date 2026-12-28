import type { ContentDetail } from '../../types/ui';
import { SquareThumb } from '../common/SquareThumb';
import { ProcessingOverlay } from '../contents/ProcessingOverlay';
import type { ProcessingInfo } from '../../hooks/useProcessingStatus';

interface Props {
  content: ContentDetail;
  processingInfo: ProcessingInfo | null;
}

/**
 * 左レールのサムネイル。
 *
 * **正方形の箱 + contain**（§7.5）。以前は `max-h-96` の自由な箱で、縦長の表紙では
 * 384px・横長では 200px 台と作品ごとに高さが変わり、その下の操作ボタンの位置が動いていた。
 * 箱を正方形に固定すると、レール幅（320px）がそのまま高さになるので位置が動かない。
 */
export function DetailRailThumb({ content, processingInfo }: Props) {
  return (
    <div className='relative'>
      <SquareThumb
        src={content.thumbnailUrl}
        alt={content.title}
        contentTypeId={content.contentTypeId}
        iconSize={72}
        className='rounded-xl'
      />
      {processingInfo && (
        <div className='absolute inset-0 overflow-hidden rounded-xl'>
          <ProcessingOverlay info={processingInfo} />
        </div>
      )}
    </div>
  );
}
