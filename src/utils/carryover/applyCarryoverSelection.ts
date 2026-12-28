// 引き継ぎモーダルのチェック状態を、フォームへ当てるパッチへ変換する。純関数。
// フォーム側の setter 呼び出しは呼び出し元（配線フック）の責務。

import type { CarryoverCandidate } from '../../services/api/carryoverApi';
import type { CarryoverFieldId, CarryoverPatch, CarryoverRow } from './carryoverTypes';

export function applyCarryoverSelection(
  candidate: CarryoverCandidate,
  rows: readonly CarryoverRow[],
  checked: ReadonlySet<CarryoverFieldId>
): CarryoverPatch {
  const { values } = candidate;
  const shown = new Set(rows.map((r) => r.field));
  const wants = (field: CarryoverFieldId): boolean => shown.has(field) && checked.has(field);

  const patch: CarryoverPatch = {};

  // セマンティクスは「置き換え」。ユーザーが明示的にチェックした項目だけが対象なので、
  // 既存のクレジット / タグとマージせず候補側の値で丸ごと差し替える
  if (wants('creators')) {
    patch.creators = values.creators.map((c) => ({ id: c.id, name: c.name, roleId: c.roleId }));
  }
  if (wants('tags')) {
    patch.tags = values.tags.map((t) => ({
      id: t.id,
      name: t.name,
      primaryParentTitle: t.primaryParentTitle
    }));
  }

  if (wants('seriesName') && values.seriesName !== null) patch.seriesName = values.seriesName;
  if (wants('contentTypeId')) patch.contentTypeId = values.contentTypeId;
  if (wants('maturityRatingId') && values.maturityRatingId !== null) {
    patch.maturityRatingId = values.maturityRatingId;
  }

  if (wants('publisher') && values.publisher) patch.publisher = values.publisher;
  if (wants('author') && values.author) patch.author = values.author;
  if (wants('platformId') && values.platform) patch.platformId = values.platform.id;

  return patch;
}
