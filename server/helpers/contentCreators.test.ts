// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { resolveContentCreatorIds } from './contentCreators';

describe('resolveContentCreatorIds', () => {
  it('assignment / サブスク著者 / SNS 著者の3経路を束ねる', () => {
    // 既存のフィルタ（filterBuilder の buildCreatorScope）が3経路を OR で見ているため、
    // 統計側で assignment だけを見ると、編集でミラーが落ちたサブスク・SNS 作品が消える
    const ids = resolveContentCreatorIds({
      creatorAssignments: [{ creatorId: 1 }],
      subscriptionAuthorId: 2,
      socialMediaAuthorId: 3
    });
    expect([...ids].sort()).toEqual([1, 2, 3]);
  });

  it('購入の作者（作者から買った作品）も作家として束ね、assignment と重なれば1回だけ数える', () => {
    const ids = resolveContentCreatorIds({
      creatorAssignments: [{ creatorId: 4 }],
      purchaseAuthorId: 4
    });
    expect([...ids]).toEqual([4]);
    expect([...resolveContentCreatorIds({ creatorAssignments: [], purchaseAuthorId: 9 })]).toEqual([
      9
    ]);
  });

  it('同じ作家が複数ロールで付いていても1回だけ数える', () => {
    // 原作と作画を兼ねる作家の作品を2件と数えると、作家別作品数が実際より膨らむ
    const ids = resolveContentCreatorIds({
      creatorAssignments: [{ creatorId: 7 }, { creatorId: 7 }, { creatorId: 8 }],
      subscriptionAuthorId: null,
      socialMediaAuthorId: null
    });
    expect([...ids].sort()).toEqual([7, 8]);
  });

  it('assignment と著者ミラーが同じ作家でも1回だけ数える', () => {
    const ids = resolveContentCreatorIds({
      creatorAssignments: [{ creatorId: 5 }],
      subscriptionAuthorId: 5,
      socialMediaAuthorId: null
    });
    expect([...ids]).toEqual([5]);
  });

  it('作家が付いていなければ空集合', () => {
    const ids = resolveContentCreatorIds({
      creatorAssignments: [],
      subscriptionAuthorId: null,
      socialMediaAuthorId: null
    });
    expect(ids.size).toBe(0);
  });

  it('著者フィールドが省略されていても壊れない', () => {
    // 呼び出し側が select で著者を引いていないケース
    const ids = resolveContentCreatorIds({ creatorAssignments: [{ creatorId: 9 }] });
    expect([...ids]).toEqual([9]);
  });
});
