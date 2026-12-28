import { useState } from 'react';
import { ExternalLink } from 'lucide-react';
import { SquareThumb } from '../common/SquareThumb';

interface Props {
  /** null なら未所持（絵が無いので破線の枠と外部リンクの印） */
  work: { thumbnailUrl: string | null; contentTypeId: string } | null;
}

/** 関連付けの相手の小さな絵。行・候補・置き換え元のカードで共用する */
export function RelationThumb({ work }: Props) {
  // 読めなかった URL を覚える（相手が差し替わったら取り直せるよう、真偽値では持たない）
  const [failedSrc, setFailedSrc] = useState<string | null>(null);

  if (!work) {
    return (
      <span
        data-testid='relation-thumb-external'
        className='flex size-10 shrink-0 items-center justify-center rounded-sm border border-dashed border-border-strong text-muted-foreground'
      >
        <ExternalLink className='size-4' aria-hidden='true' />
      </span>
    );
  }

  return (
    <SquareThumb
      // 題名が隣にあるので、絵は読み上げない
      alt=''
      src={work.thumbnailUrl === failedSrc ? null : work.thumbnailUrl}
      contentTypeId={work.contentTypeId}
      iconSize={16}
      className='w-10 shrink-0 rounded-sm'
      onImgError={() => setFailedSrc(work.thumbnailUrl)}
    />
  );
}
