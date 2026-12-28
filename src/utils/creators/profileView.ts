// プロフィールの比較表（`/inbox/creators` のプロフィールタブ）の表示を作る純関数。
// 状態の判定はサーバー（`compareCreatorProfile`）が行い、ここは文言と見た目の種類だけを持つ。

import type {
  MasterCreatorProfileDto,
  ProfileComparisonRow,
  ProfileField,
  ProfileRowState,
  ReceivedCreatorProfileDto
} from '../../../server/helpers/inbox/creators/creatorInboxDtoTypes';
import { creatorCoverUrl } from '../bannerImage';
import { entityIconUrl } from '../entityIconUrl';

export const PROFILE_FIELD_LABEL: Record<ProfileField, string> = {
  icon: 'アイコン',
  cover: 'カバー',
  links: 'リンク',
  name: '名前',
  description: '紹介文',
  category: 'カテゴリ',
  adult: '成人向け',
  userId: 'ユーザー ID'
};

/** 状態タグの文言。willAdd は追加件数を添える */
export function profileStateLabel({ state, addCount }: ProfileComparisonRow): string {
  switch (state) {
    case 'willReflect':
      return '確定で反映';
    case 'willAdd':
      return `確定で ${addCount} 件追加`;
    case 'masterHasValue':
      return 'マスタに値あり';
    case 'same':
      return '一致';
    case 'notReflected':
      return '反映しない';
    case 'afterMapping':
      return '対応づけ後に反映';
  }
}

/** 状態タグの見た目の種類。strong = 前景色で目立たせる / warning = 警告の枠 / success = 一致 / muted = 控えめ */
export type ProfileStateTone = 'strong' | 'warning' | 'success' | 'muted';

export function profileStateTone(state: ProfileRowState): ProfileStateTone {
  switch (state) {
    case 'willReflect':
    case 'willAdd':
      return 'strong';
    case 'masterHasValue':
      return 'warning';
    case 'same':
      return 'success';
    case 'notReflected':
    case 'afterMapping':
      return 'muted';
  }
}

function joinJa(parts: readonly string[]): string {
  if (parts.length <= 1) return parts.join('');
  return `${parts.slice(0, -1).join('、')}と${parts[parts.length - 1]}`;
}

/** マスタのクリエイターが未対応で確定できないときの、押せない理由（3 タブの帯で共通） */
export const MISSING_CREATOR_HINT = '先にマスタのクリエイターを選ぶか作ってください。';

/**
 * 確定の帯の一文。反映するもの（willReflect / willAdd）を並べ、未登録のプランがあれば追記する。
 * - `rows` が null = プロフィールが届いていない人 → プランの文だけ（プランも無ければ空）
 * - `creatorName` が null = マスタのクリエイターを選んでいない → 押せない理由（帯を出すときだけ）
 */
export function describeConfirmBand(
  rows: readonly ProfileComparisonRow[] | null,
  creatorName: string | null,
  planCount: number
): string {
  const plansOnly = planCount > 0 ? `届いたプラン ${planCount} 件` : '';
  if (rows === null && !plansOnly) return '';
  if (creatorName === null) return MISSING_CREATOR_HINT;
  if (rows === null) return `確定すると、${plansOnly}をマスタに登録します。`;

  const items = rows
    .filter((r) => r.state === 'willReflect' || r.state === 'willAdd')
    .map((r) =>
      r.state === 'willAdd'
        ? `${PROFILE_FIELD_LABEL[r.field]} ${r.addCount} 件`
        : PROFILE_FIELD_LABEL[r.field]
    );
  const head =
    items.length > 0
      ? `確定すると、${joinJa(items)}を「${creatorName}」へ反映します。`
      : '確定しても、プロフィールに反映するものはありません。';
  return plansOnly ? `${head}${plansOnly}もマスタに登録します。` : head;
}

/** 比較表の行の並び（承認済みキャンバスの順。サーバーの返す順には依らない） */
const ROW_ORDER: readonly ProfileField[] = [
  'icon',
  'cover',
  'links',
  'description',
  'category',
  'adult',
  'name',
  'userId'
];

export function sortProfileRows(rows: readonly ProfileComparisonRow[]): ProfileComparisonRow[] {
  return [...rows].sort((a, b) => ROW_ORDER.indexOf(a.field) - ROW_ORDER.indexOf(b.field));
}

/** 比較表のセルの中身。image = 画像の URL / lines = 文字（複数行）/ empty = 値が無い（理由の文言つき） */
export type ProfileCell =
  | { type: 'image'; url: string }
  | { type: 'lines'; lines: string[] }
  | { type: 'empty'; text: string };

const EMPTY: ProfileCell = { type: 'empty', text: '—' };
const linesCell = (...values: Array<string | null>): ProfileCell => {
  const present = values.filter((v): v is string => v !== null && v !== '');
  return present.length > 0 ? { type: 'lines', lines: present } : EMPTY;
};

/** 届いた側のセル */
export function receivedCell(field: ProfileField, p: ReceivedCreatorProfileDto): ProfileCell {
  switch (field) {
    case 'icon':
      return p.iconUrl ? { type: 'image', url: p.iconUrl } : EMPTY;
    case 'cover':
      return p.coverUrl ? { type: 'image', url: p.coverUrl } : EMPTY;
    case 'links':
      return linesCell(...p.links);
    case 'name':
      return linesCell(p.name);
    case 'description':
      return linesCell(p.description);
    case 'category':
      return linesCell(p.category);
    case 'adult':
      return p.adult === null ? EMPTY : linesCell(p.adult ? 'あり' : 'なし');
    case 'userId':
      return linesCell(p.userId);
  }
}

/** マスタ側のセル。対応が無い（master が null）なら比べる相手が無いので「—」。画像が無ければ「未設定」 */
export function masterCell(field: ProfileField, m: MasterCreatorProfileDto | null): ProfileCell {
  if (m === null) return EMPTY;
  switch (field) {
    case 'icon': {
      const url = entityIconUrl('creators', m.id, m.iconPath);
      return url ? { type: 'image', url } : { type: 'empty', text: '未設定' };
    }
    case 'cover': {
      const url = creatorCoverUrl({ id: m.id, coverPath: m.coverPath });
      return url ? { type: 'image', url } : { type: 'empty', text: '未設定' };
    }
    case 'links':
      return linesCell(...m.links);
    case 'name':
      return linesCell(m.name);
    case 'adult':
      return m.adult === null
        ? { type: 'empty', text: '未設定' }
        : linesCell(m.adult ? 'あり' : 'なし');
    default:
      return EMPTY;
  }
}
