import { nameWithoutAnnouncement } from '../../../server/helpers/creatorNameBase';
import type {
  CreatorCandidateDto,
  CreatorCandidateVia
} from '../../../server/helpers/inbox/payments/paymentDtoTypes';

/** 候補に添える理由 */
export const CANDIDATE_REASONS: Record<CreatorCandidateVia, string> = {
  account: 'プロフィールにリンク',
  link: '同じリンク',
  name: '本名で一致',
  alias: '別名で一致',
  announcement: '告知を除いて一致',
  at: '「@」の前が一致'
};

const SAME_NAME: ReadonlySet<CreatorCandidateVia> = new Set(['name', 'alias', 'announcement']);

/**
 * 「クリエイターを作る」を押すだけで作れる名前。末尾の告知は除く。
 * 同じ名前の人がもういれば null（同名の別人を続けて作らないよう、ダイアログで区別を付けてもらう）。
 */
export function quickCreateName(
  name: string,
  candidates: readonly Pick<CreatorCandidateDto, 'via'>[]
): string | null {
  return candidates.some((c) => SAME_NAME.has(c.via)) ? null : nameWithoutAnnouncement(name);
}
