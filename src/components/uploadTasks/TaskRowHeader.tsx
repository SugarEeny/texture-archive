import { Link } from 'react-router-dom';
import { SquareThumb } from '../common/SquareThumb';
import { Tag } from '../common/Tag';
import { cn } from '../../lib/utils';
import type { UploadTaskMode } from '../../../server/helpers/uploadTasks/uploadTaskTypes';

export type NoteTone = 'muted' | 'warning' | 'destructive';

const NOTE_TONE: Record<NoteTone, string> = {
  muted: 'text-muted-foreground',
  warning: 'text-warning',
  destructive: 'text-destructive'
};

interface Props {
  thumbnailUrl: string | null;
  contentTypeId: string | null;
  title: string;
  /** 作品があれば作品詳細へのリンクにする */
  contentId: number | null;
  mode: UploadTaskMode;
  /** admin のときだけ渡す（ユーザー名 tag） */
  username?: string | null;
  /** 2 行目（「3 ファイル・2.40 GB・開始 21:14」など） */
  meta: string;
  metaTone?: NoteTone;
  /** 3 行目（失敗文言・再選択の案内など） */
  note?: string | null;
  noteTone?: NoteTone;
}

/** 行の左側: サムネ 48px・作品名・種類 tag・(ユーザー tag)・2 行目 */
export function TaskRowHeader({
  thumbnailUrl,
  contentTypeId,
  title,
  contentId,
  mode,
  username,
  meta,
  metaTone = 'muted',
  note,
  noteTone = 'muted'
}: Props) {
  return (
    <div className='flex min-w-0 items-center gap-3'>
      <div className='w-12 shrink-0'>
        <SquareThumb
          src={thumbnailUrl}
          alt=''
          contentTypeId={contentTypeId ?? undefined}
          iconSize={20}
        />
      </div>
      <div className='flex min-w-0 flex-col gap-0.5'>
        <div className='flex min-w-0 items-center gap-2'>
          {contentId != null ? (
            <Link
              to={`/contents/${contentId}`}
              className='min-w-0 truncate text-sm font-semibold hover:underline'
            >
              {title}
            </Link>
          ) : (
            <span className='min-w-0 truncate text-sm font-semibold'>{title}</span>
          )}
          <Tag>{mode === 'create' ? '追加' : '編集'}</Tag>
          {username && <Tag>{username}</Tag>}
        </div>
        <div className={cn('truncate text-xs tabular-nums', NOTE_TONE[metaTone])}>{meta}</div>
        {note && <div className={cn('text-xs', NOTE_TONE[noteTone])}>{note}</div>}
      </div>
    </div>
  );
}
