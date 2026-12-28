import { describe, expect, it } from 'vitest';
import { buildPublisherDeleteMessage } from './publisherDeletion';

const WARNING =
  '拡張からまた送ると戻ってきます。そのとき前に反映した記録が無いため、消したアイコンや読みが入り直すことがあります。';

describe('buildPublisherDeleteMessage', () => {
  it('1 件: 名前とサイト名を本文に出し、登録済みは残ると伝える', () => {
    const m = buildPublisherDeleteMessage({
      kind: 'single',
      item: { name: 'サークルA', platform: 'DLsite' }
    });
    expect(m.heading).toBe('パブリッシャーのプロフィールを削除');
    expect(m.body).toEqual([
      'サークルA（DLsite）の届いたプロフィールを削除します。',
      '登録済みのパブリッシャーは残ります。'
    ]);
    expect(m.confirmLabel).toBe('削除');
  });

  it('1 件: 警告は戻ってくる旨を出す', () => {
    const m = buildPublisherDeleteMessage({
      kind: 'single',
      item: { name: 'A', platform: 'DLsite' }
    });
    expect(m.warning).toEqual([WARNING]);
  });

  it('まとめて: 確定済みが無ければ括弧を出さない', () => {
    const m = buildPublisherDeleteMessage({
      kind: 'bulk',
      items: [{ remembered: null }, { remembered: null }]
    });
    expect(m.heading).toBe('選んだ 2 件のプロフィールを削除');
    expect(m.body).toEqual([
      '選んだ 2 件のプロフィールを削除します。',
      '登録済みのパブリッシャーは残ります。'
    ]);
    expect(m.confirmLabel).toBe('2 件を削除');
  });

  it('まとめて: 確定済みの件数を括弧で出す', () => {
    const m = buildPublisherDeleteMessage({
      kind: 'bulk',
      items: [{ remembered: { id: 1, name: 'x' } }, { remembered: null }, { remembered: null }]
    });
    expect(m.body[0]).toBe('選んだ 3 件のプロフィールを削除します（確定済み 1 件を含みます）。');
  });

  it('まとめて: 警告は 1 件と同じ', () => {
    const m = buildPublisherDeleteMessage({ kind: 'bulk', items: [{ remembered: null }] });
    expect(m.warning).toEqual([WARNING]);
  });
});
