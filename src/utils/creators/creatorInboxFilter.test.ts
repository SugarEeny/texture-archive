import { describe, it, expect } from 'vitest';
import { createMockCreatorInboxItem as mk } from '../../test-utils/mockCreatorInboxItem';
import type { CreatorInboxItem } from '../../../server/helpers/inbox/creators/creatorInboxDtoTypes';
import {
  CREATOR_INBOX_DETAIL_OPTIONS,
  countCreatorKinds,
  creatorEmptyReason,
  creatorInboxKeyOf,
  creatorRowSegments,
  filterCreatorInbox,
  initialCreatorTab,
  isCreatorPending,
  paymentsPending,
  receivedDay,
  plansPending,
  profilePending,
  summarizeCreators,
  type CreatorInboxFilterState
} from './creatorInboxFilter';

const noPayments = { payments: null };
const noPlans = { plans: null };
const noProfile = { profile: null };
const donePayments = {
  payments: {
    pendingCount: 0,
    importedCount: 2,
    latestPaidDay: '2026-10-01',
    open: { new: 0, extend: 0, review: 0, end: 0 }
  }
};
const donePlans = {
  plans: { planCount: 2, unregisteredCount: 0, goneUnboundCount: 0, plans: [] }
};
const doneProfile = { profile: { id: 1, pending: false } };
/** 全部済みの人 */
const allDone = (over: Partial<CreatorInboxItem> = {}) =>
  mk({ ...donePayments, ...donePlans, ...doneProfile, ...over });

const base: CreatorInboxFilterState = { platformId: null, kinds: [], showDone: false, q: '' };

describe('creatorInboxKeyOf / CREATOR_INBOX_DETAIL_OPTIONS', () => {
  it('キーは <platformId>:<externalId>', () => {
    expect(creatorInboxKeyOf({ platformId: 3, externalId: 'a:b' })).toBe('3:a:b');
  });

  it('?creator= の往復（: / 日本語を含む externalId）', () => {
    const o = CREATOR_INBOX_DETAIL_OPTIONS;
    expect(o.param).toBe('creator');
    const key = '3:a/b 日本:語';
    expect(o.parse(o.serialize(key))).toBe(key);
    expect(o.parse('bad')).toBeNull();
    expect(o.keyOf(mk({ platformId: 3, externalId: 'x' }))).toBe('3:x');
  });
});

describe('種類別の未処理件数', () => {
  it('決済 = new + extend + review + end', () => {
    const i = mk({
      payments: {
        pendingCount: 0,
        importedCount: 0,
        latestPaidDay: '2026-10-01',
        open: { new: 1, extend: 2, review: 3, end: 4 }
      }
    });
    expect(paymentsPending(i)).toBe(10);
    expect(paymentsPending(mk(noPayments))).toBe(0);
  });

  it('プラン = 未登録 + 消えて結ばれていない', () => {
    const i = mk({
      plans: { planCount: 1, unregisteredCount: 2, goneUnboundCount: 3, plans: [] }
    });
    expect(plansPending(i)).toBe(5);
    expect(plansPending(mk(noPlans))).toBe(0);
  });

  it('プロフィール = pending なら 1、届いていない / 済みは 0', () => {
    expect(profilePending(mk({ profile: { id: 1, pending: true } }))).toBe(1);
    expect(profilePending(mk(doneProfile))).toBe(0);
    expect(profilePending(mk(noProfile))).toBe(0);
  });

  it('どれかが未処理なら isCreatorPending', () => {
    expect(isCreatorPending(allDone())).toBe(false);
    expect(isCreatorPending(allDone({ profile: { id: 1, pending: true } }))).toBe(true);
  });
});

describe('filterCreatorInbox', () => {
  const pendingOnly = mk({ externalId: 'a', name: 'A' });
  const done = allDone({ externalId: 'b', name: 'B' });
  const items = [pendingOnly, done];

  it('処理済みを表示しない（既定）と何かが未処理の人だけ', () => {
    expect(filterCreatorInbox(items, base)).toEqual([pendingOnly]);
  });

  it('showDone ON は全員', () => {
    expect(filterCreatorInbox(items, { ...base, showDone: true })).toEqual(items);
  });

  it('プラットフォームと検索（かなを区別しない）', () => {
    const x = mk({ platformId: 2, platform: 'Fantia', name: 'ひらがな', externalId: 'x' });
    expect(filterCreatorInbox([pendingOnly, x], { ...base, platformId: 2 })).toEqual([x]);
    expect(filterCreatorInbox([pendingOnly, x], { ...base, q: 'ヒラガナ' })).toEqual([x]);
  });

  it('kinds は「その種類が未処理の人」の OR', () => {
    const onlyPlans = mk({ externalId: 'p', ...donePayments, ...doneProfile });
    const onlyPayments = mk({ externalId: 'm', ...donePlans, ...doneProfile });
    const list = [onlyPlans, onlyPayments, done];
    expect(filterCreatorInbox(list, { ...base, kinds: ['plans'] })).toEqual([onlyPlans]);
    expect(filterCreatorInbox(list, { ...base, kinds: ['plans', 'payments'] })).toEqual([
      onlyPlans,
      onlyPayments
    ]);
  });

  it('unmatched は match === null。処理済みを隠している間は未処理の人に限る', () => {
    const matched = mk({ externalId: 'm', match: 'name', creator: { id: 1, name: 'x' } });
    const unmatchedDone = allDone({ externalId: 'u' });
    const list = [matched, unmatchedDone, pendingOnly];
    expect(filterCreatorInbox(list, { ...base, kinds: ['unmatched'] })).toEqual([pendingOnly]);
    expect(filterCreatorInbox(list, { ...base, kinds: ['unmatched'], showDone: true })).toEqual([
      unmatchedDone,
      pendingOnly
    ]);
  });
});

describe('countCreatorKinds（プラットフォームと検索だけを効かせた母集団）', () => {
  it('種類ごとの人数と母数を数える。showDone / kinds は効かない', () => {
    const a = mk({ externalId: 'a' });
    const b = allDone({ externalId: 'b' });
    const c = mk({ platformId: 2, platform: 'Fantia', externalId: 'c', match: 'name' });
    expect(countCreatorKinds([a, b, c], { platformId: null, q: '' })).toEqual({
      total: 3,
      payments: 2,
      plans: 2,
      profile: 2,
      unmatched: 2
    });
    expect(countCreatorKinds([a, b, c], { platformId: 1, q: '' })).toEqual({
      total: 2,
      payments: 1,
      plans: 1,
      profile: 1,
      unmatched: 2
    });
  });
});

describe('creatorEmptyReason', () => {
  it('全体が 0 件 → none', () => {
    expect(creatorEmptyReason(0, base)).toBe('none');
  });
  it('プラットフォーム・検索・種類のどれかが効いている → filtered', () => {
    expect(creatorEmptyReason(5, { ...base, platformId: 1 })).toBe('filtered');
    expect(creatorEmptyReason(5, { ...base, q: ' x ' })).toBe('filtered');
    expect(creatorEmptyReason(5, { ...base, kinds: ['plans'] })).toBe('filtered');
  });
  it('それ以外（全員が処理済みで隠れている）→ allDone。空白だけの検索は効いていない', () => {
    expect(creatorEmptyReason(5, { ...base, q: '  ' })).toBe('allDone');
  });
});

describe('summarizeCreators', () => {
  it('表示している人のうち未処理の人数をキャプションにする', () => {
    const s = summarizeCreators([mk(), allDone(), mk({ externalId: 'z' })]);
    expect(s).toMatchObject({ creatorCount: 3, pendingCount: 2 });
    expect(s.caption).toEqual({ pc: '未処理のクリエイター 2 人', sp: '未処理 2 人' });
  });
});

describe('creatorRowSegments（行の 2 行目）', () => {
  it('データの無い種類は出さない', () => {
    expect(creatorRowSegments(mk({ ...noPayments, ...noProfile }))).toEqual([
      { kind: 'plans', text: 'プラン 2', pending: true }
    ]);
  });

  it('決済 → プラン → プロフィールの順。済みは pending=false', () => {
    expect(creatorRowSegments(mk())).toEqual([
      { kind: 'payments', text: '決済 1', pending: true },
      { kind: 'plans', text: 'プラン 2', pending: true },
      { kind: 'profile', text: 'プロフィール 未', pending: true }
    ]);
    expect(creatorRowSegments(allDone())).toEqual([
      { kind: 'payments', text: '決済 済', pending: false },
      { kind: 'plans', text: 'プラン 済', pending: false },
      { kind: 'profile', text: 'プロフィール 済', pending: false }
    ]);
  });

  it('何も届いていなければ空', () => {
    expect(creatorRowSegments(mk({ ...noPayments, ...noPlans, ...noProfile }))).toEqual([]);
  });
});

describe('initialCreatorTab', () => {
  it('プロフィール → プラン → 決済の順で最初に未処理がある種類', () => {
    expect(initialCreatorTab(mk())).toBe('profile');
    expect(initialCreatorTab(mk(doneProfile))).toBe('plans');
    expect(initialCreatorTab(mk({ ...doneProfile, ...donePlans }))).toBe('payments');
  });

  it('未処理が無ければデータのある最初の種類', () => {
    expect(initialCreatorTab(allDone())).toBe('profile');
    expect(initialCreatorTab(allDone({ profile: null }))).toBe('plans');
    expect(initialCreatorTab(allDone({ profile: null, plans: null }))).toBe('payments');
  });

  it('何も無ければ profile', () => {
    expect(initialCreatorTab(mk({ ...noPayments, ...noPlans, ...noProfile }))).toBe('profile');
  });
});

describe('receivedDay', () => {
  it('ローカル日付の YYYY-MM-DD。読めなければ空', () => {
    expect(receivedDay(new Date(2026, 9, 9, 12).toISOString())).toBe('2026-10-09');
    expect(receivedDay('not a date')).toBe('');
  });
});
