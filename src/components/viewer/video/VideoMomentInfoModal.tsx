import type { RefObject } from 'react';
import { MomentInfoModal } from '../MomentInfoModal';
import { VideoFramePreview } from './VideoFramePreview';
import type { BookmarkState } from '../MomentBookmarkFields';
import type { MomentAnnotation } from '../../../services/api';
import type { ContentDetailBookmark } from '../../../types/ui';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  videoRef: RefObject<HTMLVideoElement | null>;
  /** 開く時点の再生位置(ms)。新規時=現在位置、編集時=bookmark.positionStart */
  startMs: number;
  /** 既存モーメントのブックマーク（編集時）。null=新規 */
  bookmark?: ContentDetailBookmark | null;
  /** A-B 区間リピートから持ち込んだ終了(ms)。新規モードでのみ有効（第15段） */
  initialEndMs?: number;
  /** 既存モーメントの注釈（編集時）。 */
  annotation?: MomentAnnotation | null;
  onSaveMoment: (
    positionMs: number,
    bmState: BookmarkState,
    score: number | null,
    tags: { id?: number | null; name?: string }[]
  ) => Promise<void>;
  onDeleteMoment?: (bookmark: ContentDetailBookmark) => Promise<void>;
}

/**
 * 動画のモーメント情報モーダル。共通の MomentInfoModal へ当該フレームの
 * プレビューを差し込むだけのラッパ。
 */
export function VideoMomentInfoModal({ videoRef, ...rest }: Props) {
  return <MomentInfoModal {...rest} preview={<VideoFramePreview videoRef={videoRef} />} />;
}
