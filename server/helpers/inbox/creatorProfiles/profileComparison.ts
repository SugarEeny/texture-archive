import type {
  ProfileComparisonRow,
  ProfileField,
  ProfileRowState
} from '../creators/creatorInboxDtoTypes';
import { planProfileLinks } from './planProfileLinks';

/**
 * 届いたプロフィールとマスタのクリエイターの比較表の状態を導く（`GET /inbox/creator-profiles/:id`）。
 * DB にもファイルにも触れない純関数。反映の規則（空のときだけ埋める・人が消したら戻さない・
 * 初出の URL だけ足す）は反映側（`reflectProfileImages` / `planProfileLinks`）と同じ見方で、
 * 「確定したら何が起きるか」を先に示す。
 */

/** 比較に要る受け皿の列 */
export interface ComparisonProfile {
  name: string;
  /** 正規化済みの URL（サイトの順）。届いていなければ空 */
  links: readonly string[];
  iconPath: string | null;
  coverPath: string | null;
  adult: boolean | null;
  reflectedCreatorId: number | null;
  reflectedLinks: readonly string[];
  reflectedIconHash: string | null;
  reflectedCoverHash: string | null;
}

/** 比較に要るマスタの列 */
export interface ComparisonMaster {
  id: number;
  name: string;
  links: readonly { url: string; sortOrder: number }[];
  iconPath: string | null;
  coverPath: string | null;
  adult: boolean | null;
}

export interface CompareCreatorProfileInput {
  profile: ComparisonProfile;
  /** 比べる相手。対応（creatorId）が無ければ null */
  master: ComparisonMaster | null;
  creatorId: number | null;
}

/** 受け皿のファイル名 `<slot>-<sha256 先頭12桁>.<ext>` から先頭 12 桁を取る。壊れていれば null */
function hashPrefixOf(path: string): string | null {
  const m = /^[a-z]+-([0-9a-f]{12})\.[a-z0-9]+$/.exec(path.slice(path.lastIndexOf('/') + 1));
  return m ? m[1] : null;
}

function imageState(
  receivedPath: string | null,
  masterPath: string | null,
  rememberedHash: string | null,
  mapped: boolean
): ProfileRowState {
  if (receivedPath === null) return 'notReflected';
  if (!mapped) return 'afterMapping';
  const prefix = hashPrefixOf(receivedPath);
  const sameAsRemembered = prefix !== null && rememberedHash?.startsWith(prefix) === true;
  if (masterPath !== null) return sameAsRemembered ? 'same' : 'masterHasValue';
  return sameAsRemembered ? 'notReflected' : 'willReflect';
}

/** 成人向けは未設定（null）のときだけ書く（`reflectProfileAdult`）。覚えた印は無いので値の比較だけ */
function adultState(received: boolean | null, master: boolean | null, mapped: boolean) {
  if (received === null) return 'notReflected';
  if (!mapped) return 'afterMapping';
  if (master === null) return 'willReflect';
  return master === received ? 'same' : 'masterHasValue';
}

function linksRow({
  profile,
  master,
  creatorId
}: CompareCreatorProfileInput): ProfileComparisonRow {
  const make = (state: ProfileRowState, addCount = 0): ProfileComparisonRow => ({
    field: 'links',
    state,
    addCount
  });
  if (profile.links.length === 0) return make('notReflected');
  if (creatorId === null || master === null) return make('afterMapping');
  const { toAdd } = planProfileLinks({
    incoming: profile.links,
    reflected: { creatorId: profile.reflectedCreatorId, urls: profile.reflectedLinks },
    targetCreatorId: creatorId,
    existing: master.links
  });
  return toAdd.length > 0 ? make('willAdd', toAdd.length) : make('same');
}

export function compareCreatorProfile(input: CompareCreatorProfileInput): ProfileComparisonRow[] {
  const { profile, master, creatorId } = input;
  const mapped = creatorId !== null && master !== null;
  // 覚えたハッシュは、覚えた反映先が今の対応先と同じときだけ有効（付け替えたら無効）
  const valid = mapped && profile.reflectedCreatorId === creatorId;
  const row = (field: ProfileField, state: ProfileRowState): ProfileComparisonRow => ({
    field,
    state,
    addCount: 0
  });
  const nameSame =
    master !== null && master.name.normalize('NFC') === profile.name.normalize('NFC');
  return [
    row(
      'icon',
      imageState(
        profile.iconPath,
        master?.iconPath ?? null,
        valid ? profile.reflectedIconHash : null,
        mapped
      )
    ),
    row(
      'cover',
      imageState(
        profile.coverPath,
        master?.coverPath ?? null,
        valid ? profile.reflectedCoverHash : null,
        mapped
      )
    ),
    linksRow(input),
    row('name', nameSame ? 'same' : 'notReflected'),
    row('description', 'notReflected'),
    row('category', 'notReflected'),
    row('adult', adultState(profile.adult, master?.adult ?? null, mapped)),
    row('userId', 'notReflected')
  ];
}
