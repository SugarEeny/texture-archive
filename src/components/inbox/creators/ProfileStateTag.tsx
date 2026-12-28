import type { ProfileComparisonRow } from '../../../../server/helpers/inbox/creators/creatorInboxDtoTypes';
import { cn } from '../../../lib/utils';
import {
  profileStateLabel,
  profileStateTone,
  type ProfileStateTone
} from '../../../utils/creators/profileView';

const TONE: Record<ProfileStateTone, string> = {
  strong: 'bg-muted font-semibold text-foreground',
  warning: 'border border-warning text-warning',
  success: 'bg-success-soft text-success',
  muted: 'bg-muted text-muted-foreground'
};

/** 比較表の状態タグ。文言と見た目の種類は `profileView` が決める（強調 / 警告の枠 / 一致 / 控えめ） */
export function ProfileStateTag({ row }: { row: ProfileComparisonRow }) {
  return (
    <span
      className={cn(
        'inline-flex h-5.5 shrink-0 items-center whitespace-nowrap rounded-full px-2 text-[11px] font-medium',
        TONE[profileStateTone(row.state)]
      )}
    >
      {profileStateLabel(row)}
    </span>
  );
}
