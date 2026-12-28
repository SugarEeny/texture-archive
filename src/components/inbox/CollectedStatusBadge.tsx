import { Link } from 'react-router-dom';
import type { CollectedItem } from '../../services/api/inboxApi';

/** バッジの共通形（design_system 7.3: pill / 高さ 22px / micro） */
const PILL =
  'inline-flex h-5.5 items-center whitespace-nowrap rounded-full px-2 text-[11px] font-medium';

/**
 * 採録の状態 pill。状態4択（すべて/未紐付け/紐付け済み/壊れている）は排他だが、
 * `missing` の有無と `linkedContent` の有無は独立な軸（壊れているが紐付け済み、が起き得る）。
 * ここでは両方を別々に見て最大2個の pill を返す。未紐付けは何も出さない
 * （`collectedStatusOf` の排他判定は使わない。あちらは `CollectedPickerDialog` が使う）
 */
export function CollectedStatusBadge({
  item
}: {
  item: Pick<CollectedItem, 'missing' | 'linkedContent'>;
}) {
  return (
    <>
      {item.linkedContent && (
        <Link
          to={`/contents/${item.linkedContent.id}`}
          onClick={(e) => e.stopPropagation()}
          className={`${PILL} bg-primary-soft text-primary hover:underline`}
        >
          紐付け済み
        </Link>
      )}
      {item.missing.length > 0 && (
        <span className={`${PILL} border border-warning text-warning`}>壊れている</span>
      )}
    </>
  );
}
