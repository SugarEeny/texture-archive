import { describe, expect, it } from 'vitest';
import {
  buildCreatorDeleteMessage,
  canDeleteCreatorInbox,
  remainsListedAfterDelete
} from './creatorDeletion';

type Input = Parameters<typeof buildCreatorDeleteMessage>[0];

const base = { name: '作者A', platform: 'Fanbox' };
const plans = (n: number) => ({ planCount: n }) as Input['plans'];
const profile = { id: 1, pending: true };
const payments = (pendingCount: number) => ({ pendingCount }) as Input['payments'];

describe('buildCreatorDeleteMessage', () => {
  it('プランとプロフィールの両方: 「プラン n 件とプロフィール」', () => {
    const m = buildCreatorDeleteMessage({ ...base, plans: plans(3), profile, payments: null });
    expect(m.heading).toBe('届いたプラン・プロフィールを削除');
    expect(m.body).toEqual([
      '作者A（Fanbox）の届いたプラン 3 件とプロフィールを削除します。登録済みのクリエイターとプランは残ります。'
    ]);
    expect(m.confirmLabel).toBe('削除');
  });

  it('プランだけ', () => {
    const m = buildCreatorDeleteMessage({
      ...base,
      plans: plans(2),
      profile: null,
      payments: null
    });
    expect(m.body[0]).toContain('の届いたプラン 2 件を削除します。');
  });

  it('プロフィールだけ', () => {
    const m = buildCreatorDeleteMessage({ ...base, plans: null, profile, payments: null });
    expect(m.body[0]).toContain('の届いたプロフィールを削除します。');
  });

  it('未処理の決済が残るときだけ 2 行目を出す', () => {
    const m = buildCreatorDeleteMessage({
      ...base,
      plans: plans(1),
      profile,
      payments: payments(4)
    });
    expect(m.body[1]).toBe(
      '決済 4 件は残るため、この人は一覧に残ります。決済は「取り込まない」で片付けてください。'
    );
    const none = buildCreatorDeleteMessage({
      ...base,
      plans: plans(1),
      profile,
      payments: payments(0)
    });
    expect(none.body).toHaveLength(1);
  });

  it('警告を出す', () => {
    const m = buildCreatorDeleteMessage({ ...base, plans: plans(1), profile, payments: null });
    expect(m.warning).toEqual([
      '拡張からまた送ると戻ってきます。そのとき、消したリンク・アイコン・カバーや差し替えたプランのバナーが入り直すことがあります。'
    ]);
  });
});

describe('canDeleteCreatorInbox', () => {
  it('プランかプロフィールがあれば true、決済しかなければ false', () => {
    expect(canDeleteCreatorInbox({ plans: plans(1), profile: null })).toBe(true);
    expect(canDeleteCreatorInbox({ plans: null, profile })).toBe(true);
    expect(canDeleteCreatorInbox({ plans: null, profile: null })).toBe(false);
  });
});

describe('remainsListedAfterDelete', () => {
  it('決済の行がある人は残り、無い人は消える', () => {
    expect(remainsListedAfterDelete({ payments: payments(0) })).toBe(true);
    expect(remainsListedAfterDelete({ payments: null })).toBe(false);
  });
});
