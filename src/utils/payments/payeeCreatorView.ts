// 右ペインのクリエイター欄の表示（選択中の人の表示名と状態タグ）を導く純関数。
import { creatorDisplayLabel } from '../creatorDisplayLabel';
import type { PaymentProposalsResponse } from '../../services/api/inboxPaymentsApi';

type ProposalsHead = Pick<PaymentProposalsResponse, 'creator' | 'match' | 'creatorCandidates'>;
type CreatorRow = { id: number; name: string; distinguishingText: string | null };

export interface SelectedCreatorView {
  selected: { id: number; label: string } | null;
  /** 覚えた対応 / 名前で一致 / 未対応 / 選択済み */
  tag: string;
}

/**
 * 選んでいるクリエイターの表示名と状態タグ。
 * 表示名は、サーバーの解決（`creator`）、名前の候補、マスタの順で引き、どれにも無ければ `#id`。
 * タグは未選択 = 未対応。選んだ人がサーバーの解決と同じなら 覚えた対応 / 名前で一致（`match`）、
 * 人が選び直した（確定すると覚える）ときは「選択済み」。
 */
export function describeSelectedCreator(
  selectedId: number | null,
  data: ProposalsHead | null,
  master: readonly CreatorRow[]
): SelectedCreatorView {
  if (selectedId === null) return { selected: null, tag: '未対応' };

  const resolved = data?.creator?.id === selectedId ? data.creator : null;
  const candidate = data?.creatorCandidates.find((c) => c.id === selectedId);
  const row = master.find((c) => c.id === selectedId);
  const label = resolved
    ? resolved.name
    : candidate
      ? creatorDisplayLabel(candidate)
      : row
        ? creatorDisplayLabel(row)
        : `#${selectedId}`;

  const tag =
    resolved && data?.match
      ? data.match === 'remembered'
        ? '覚えた対応'
        : '名前で一致'
      : '選択済み';
  return { selected: { id: selectedId, label }, tag };
}
