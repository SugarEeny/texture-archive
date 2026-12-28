import { Play, ListPlus, Layers } from 'lucide-react';
import { BrandSpinner } from '@/components/common/BrandSpinner';
import { Button } from '../ui/button';
import type { ContentDetail } from '../../types/ui';
import { useDetailReadActions } from '../../hooks/useDetailReadActions';
import { useDetailUploadState } from '../../hooks/useDetailUploadState';
import { useOverlayEntry } from '../../hooks/useOverlayEntry';
import { DetailListMenuButton } from './DetailListActions';
import { DetailDownloadButton } from './DetailDownloadButton';

interface Props {
  content: ContentDetail;
  /** 選択中のバリアント（本体なら content.id） */
  targetId: number;
}

/**
 * 左レールの操作（リファレンス DetailB）。
 *
 * **主ボタンを全幅1本にして、他はアイコンの行へ落とす。** 以前は6つのボタンが
 * flex-wrap で並んで3行を占め、どれが主でどれが従か見た目で分からなかった。
 * 「続きから」だけが大きく、残りは同じ大きさのアイコンにすると主従が付く。
 *
 * お気に入りと編集はここに置かない（見出しの右端が持つ）。
 *
 * **アップロード中・finalize 中は主ボタンの文言で理由を出す**（承認済みデザイン案 C）。
 * サーバーがファイルを読む口を 409 で止めるので押せなくするが、opacity で薄めると
 * 文言が読めなくなるため、沈んだ面（muted）+ 補助文字で「読める無効」にする。
 */
export function DetailRailActions({ content, targetId }: Props) {
  const actions = useDetailReadActions(content, targetId === content.id ? undefined : targetId);
  const upload = useDetailUploadState(content);
  const blocked = upload.phase !== null;
  // 重ねて再生: 選んでいるバリアントの先頭ファイル（尺は本体のときだけ分かる）
  const variant = content.variantGroup.find((m) => m.id === targetId);
  const isMain = targetId === content.id;
  const overlay = useOverlayEntry(
    isMain || variant
      ? {
          contentTypeId: isMain ? content.contentTypeId : variant?.contentTypeId,
          contentId: targetId,
          fileIndex: 0,
          title: isMain ? content.title : (variant?.title ?? content.title),
          thumbnailUrl: isMain ? content.thumbnailUrl : (variant?.thumbnailUrl ?? null),
          durationMs: isMain ? (content.files.find((f) => f.fileIndex === 0)?.length ?? null) : null
        }
      : null
  );

  return (
    <div className='space-y-2'>
      {blocked ? (
        <Button
          size='lg'
          variant='secondary'
          className='h-11 w-full gap-2 bg-muted text-muted-foreground disabled:opacity-100'
          disabled
        >
          <BrandSpinner size={16} />
          {upload.label}
        </Button>
      ) : (
        <Button
          size='lg'
          className='h-11 w-full gap-2'
          disabled={!actions.canRead}
          onClick={actions.canRead ? actions.read : undefined}
        >
          <Play className='size-4' />
          {actions.primaryLabel}
        </Button>
      )}
      <div className='flex gap-2'>
        {!blocked && actions.showRestart && (
          <Button variant='outline' className='grow gap-2' onClick={actions.readFromStart}>
            <Play className='size-4' />
            最初から
          </Button>
        )}
        <DetailDownloadButton
          content={content}
          initialTargetId={targetId}
          iconOnly
          disabled={blocked}
        />
        <DetailListMenuButton contentId={content.id} />
      </div>
      {!blocked && actions.showAddToQueue && (
        <Button variant='outline' className='w-full gap-2' onClick={actions.enqueue}>
          <ListPlus className='size-4' />
          キューに追加
        </Button>
      )}
      {!blocked && overlay.supported && (
        <Button
          variant='outline'
          className='w-full gap-2'
          disabled={!overlay.available}
          title={
            overlay.available
              ? '今の再生は止めず、この作品を重ねて鳴らします'
              : (overlay.reason ?? undefined)
          }
          onClick={overlay.available ? overlay.add : undefined}
        >
          <Layers className='size-4' />
          重ねて再生
        </Button>
      )}
    </div>
  );
}
