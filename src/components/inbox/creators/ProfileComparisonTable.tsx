import type {
  CreatorProfileDetailResponse,
  ProfileComparisonRow,
  ProfileField
} from '../../../../server/helpers/inbox/creators/creatorInboxDtoTypes';
import {
  PROFILE_FIELD_LABEL,
  masterCell,
  receivedCell,
  sortProfileRows
} from '../../../utils/creators/profileView';
import { ProfileCellView } from './ProfileCellView';
import { ProfileStateTag } from './ProfileStateTag';

interface Props {
  detail: CreatorProfileDetailResponse;
  /** pc = 4 列（項目 / 届いた値 / マスタの値 / 状態）/ sp = 項目ごとの縦積み（値 + 状態タグ） */
  variant?: 'pc' | 'sp';
}

/** SP でまとめて「その他」の 1 行にする、値を見せるだけの項目 */
const SP_OTHER: readonly ProfileField[] = ['description', 'category', 'userId'];

const KEY = 'text-xs font-semibold text-muted-foreground';

function PcRow({
  row,
  detail
}: {
  row: ProfileComparisonRow;
  detail: CreatorProfileDetailResponse;
}) {
  const { field } = row;
  const tall = field === 'icon' || field === 'cover' || field === 'links';
  return (
    <div
      className={`grid grid-cols-[88px_minmax(0,1fr)_minmax(0,1fr)_132px] items-center gap-4 border-t border-border px-4 py-2 ${tall ? 'min-h-15' : 'min-h-11'}`}
    >
      <span className={KEY}>{PROFILE_FIELD_LABEL[field]}</span>
      <ProfileCellView cell={receivedCell(field, detail.profile)} field={field} alt='届いた値' />
      <ProfileCellView cell={masterCell(field, detail.master)} field={field} alt='マスタの値' />
      <div className='flex justify-end'>
        <ProfileStateTag row={row} />
      </div>
    </div>
  );
}

function SpRow({
  row,
  detail
}: {
  row: ProfileComparisonRow;
  detail: CreatorProfileDetailResponse;
}) {
  const { field } = row;
  const image = field === 'icon' || field === 'cover';
  const master = masterCell(field, detail.master);
  return (
    <div className='flex flex-col gap-1.5 border-t border-border px-4 py-3'>
      <span className={KEY}>{PROFILE_FIELD_LABEL[field]}</span>
      <div className='flex items-center gap-2'>
        <ProfileCellView
          cell={receivedCell(field, detail.profile)}
          field={field}
          alt='届いた値'
          compact
        />
        {image && (
          <span className='text-xs text-muted-foreground'>
            {master.type === 'image' ? 'マスタにあり' : 'マスタは未設定'}
          </span>
        )}
      </div>
      <div className='flex justify-end'>
        <ProfileStateTag row={row} />
      </div>
    </div>
  );
}

function SpOtherRow({ row }: { row: ProfileComparisonRow }) {
  return (
    <div className='flex flex-col gap-1.5 border-t border-border px-4 py-3'>
      <span className={KEY}>その他</span>
      <span className='text-xs text-muted-foreground'>紹介文・カテゴリ・ユーザー ID</span>
      <div className='flex justify-end'>
        <ProfileStateTag row={row} />
      </div>
    </div>
  );
}

/**
 * プロフィールタブの比較表（届いた値 ↔ マスタの値と、確定での扱い）。
 * 行の並びはキャンバスの順。SP は紹介文・カテゴリ・ユーザー ID を「その他」の 1 行にまとめる
 * （どれも「反映しない」で、値は PC の表で見られる）。成人向けは反映する項目なので独立した 1 行。
 */
export function ProfileComparisonTable({ detail, variant = 'pc' }: Props) {
  const rows = sortProfileRows(detail.rows);
  if (variant === 'sp') {
    const other = rows.find((r) => SP_OTHER.includes(r.field));
    return (
      <div className='overflow-hidden rounded-xl border border-border bg-card'>
        {rows
          .filter((r) => !SP_OTHER.includes(r.field))
          .map((r) => (
            <SpRow key={r.field} row={r} detail={detail} />
          ))}
        {other && <SpOtherRow row={other} />}
      </div>
    );
  }
  return (
    <div className='overflow-hidden rounded-xl border border-border bg-card'>
      <div className='grid min-h-9 grid-cols-[88px_minmax(0,1fr)_minmax(0,1fr)_132px] items-center gap-4 bg-muted px-4'>
        <span className={KEY}>項目</span>
        <span className={KEY}>届いた値</span>
        <span className={KEY}>マスタの値</span>
        <span className={`${KEY} text-right`}>状態</span>
      </div>
      {rows.map((r) => (
        <PcRow key={r.field} row={r} detail={detail} />
      ))}
    </div>
  );
}
