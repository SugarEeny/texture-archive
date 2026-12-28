import { describe, it, expect } from 'vitest';
import type { CreatorConfirmResponse } from '../../../server/helpers/inbox/creators/creatorInboxDtoTypes';
import { describeCreatorConfirmResult } from './creatorConfirmResult';

const res = (over: Partial<CreatorConfirmResponse> = {}): CreatorConfirmResponse => ({
  outcome: 'created',
  plans: { created: 0, updated: 0, bound: 0, renameSkipped: [], conflicts: [] },
  banners: { written: 0, failed: 0 },
  profile: null,
  ...over
});

describe('describeCreatorConfirmResult', () => {
  it('プロフィールの反映とプランの登録を並べる', () => {
    const text = describeCreatorConfirmResult(
      res({
        plans: { created: 2, updated: 0, bound: 1, renameSkipped: [], conflicts: [] },
        profile: { icon: 'written', cover: 'kept', adult: 'none', linksAdded: 1 }
      })
    );
    expect(text).toBe('アイコンとリンク 1 件を反映し、プラン 3 件を登録しました');
  });

  it('プロフィールだけ', () => {
    expect(
      describeCreatorConfirmResult(
        res({ profile: { icon: 'written', cover: 'written', adult: 'none', linksAdded: 0 } })
      )
    ).toBe('アイコンとカバーを反映しました');
  });

  it('成人向けを書いたときだけ「成人向け」を並べる', () => {
    const profile = (adult: 'written' | 'kept' | 'none' | 'failed') =>
      res({ profile: { icon: 'none', cover: 'none', adult, linksAdded: 0 } });
    expect(describeCreatorConfirmResult(profile('written'))).toBe('成人向けを反映しました');
    expect(describeCreatorConfirmResult(profile('kept'))).toBe('対応づけを確定しました');
    expect(
      describeCreatorConfirmResult(
        res({ profile: { icon: 'written', cover: 'none', adult: 'written', linksAdded: 2 } })
      )
    ).toBe('アイコン、成人向けとリンク 2 件を反映しました');
  });

  it('結べなかったプランがあれば名前を添える', () => {
    const text = describeCreatorConfirmResult(
      res({
        plans: {
          created: 1,
          updated: 0,
          bound: 0,
          renameSkipped: [],
          conflicts: [{ rowId: 1, externalId: 'p', name: 'P' }]
        }
      })
    );
    expect(text).toBe('プラン 1 件を登録しました。1 件は結べませんでした（P）');
  });

  it('何も反映していなければ対応づけの確定だけを伝える', () => {
    expect(describeCreatorConfirmResult(res())).toBe('対応づけを確定しました');
  });
});
