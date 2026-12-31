import { describe, expect, it } from 'vitest';
import { buildTagNameIndex, planSplits, toSplitRequest } from './tagSplitPlan';

const COSTUME = 9;
const tag = (id: number, name: string, over: object = {}) => ({
  id,
  name,
  aliases: [] as string[],
  primaryParentTitle: null as string | null,
  categoryId: null as number | null,
  ...over
});
const index = buildTagNameIndex([
  tag(1, 'キャラA', { aliases: ['きゃらA'] }),
  tag(2, '制服', { categoryId: COSTUME }),
  tag(3, '水着', { primaryParentTitle: '作品X', categoryId: COSTUME }),
  tag(4, '水着', { primaryParentTitle: '作品Y', categoryId: COSTUME }),
  tag(5, '眼鏡', { categoryId: 1 })
]);
const plan = (...names: string[]) => planSplits(names, index, new Set([COSTUME]));
const reasonOf = (name: string) => plan(name).skipped[0]?.reason;

describe('planSplits', () => {
  it('括弧の外と中に分け、登録済みのタグ（別名でもよい）か新しく作るタグに当てる', () => {
    const { rows, skipped, newBase, newInner } = plan(
      'きゃらA(制服)',
      'キャラB（制服）',
      'キャラB(私服)'
    );
    expect(rows).toEqual([
      {
        name: 'きゃらA(制服)',
        base: { name: 'きゃらA', tag: expect.objectContaining({ id: 1 }) },
        inner: { name: '制服', tag: expect.objectContaining({ id: 2 }) }
      },
      {
        name: 'キャラB（制服）',
        base: { name: 'キャラB', tag: null },
        inner: { name: '制服', tag: expect.objectContaining({ id: 2 }) }
      },
      {
        name: 'キャラB(私服)',
        base: { name: 'キャラB', tag: null },
        inner: { name: '私服', tag: null }
      }
    ]);
    expect(skipped).toEqual([]);
    expect({ newBase, newInner }).toEqual({ newBase: ['キャラB'], newInner: ['私服'] });
  });

  it('次から自動で分かれないものは、理由を付けて残す', () => {
    expect(reasonOf('学園')).toContain('「キャラA(制服)」の形');
    expect(reasonOf('キャラA(作品B)(制服)')).toContain('「キャラA(制服)」の形');
    expect(reasonOf('制服(制服)')).toContain('「キャラA(制服)」の形');
    expect(reasonOf('キャラA(水着)')).toContain('「水着」は 1 つのタグに決まらない');
    expect(reasonOf('キャラA(眼鏡)')).toContain('「眼鏡」のカテゴリー');
    expect(plan('キャラA(眼鏡)').rows).toEqual([]);
  });

  it('分けるカテゴリーが 1 つも無ければ、設定のしかたを示す', () => {
    const { rows, skipped } = planSplits(['キャラA(私服)'], index, new Set());
    expect(rows).toEqual([]);
    expect(skipped[0].reason).toContain('「キャラと分けて付ける」を あり に');
  });

  it('分けた先の名前が、一緒に分ける表記そのものなら残す（登録すると、そちらが先に当たる）', () => {
    const nested = plan('A(B(C))', 'B(C)');
    expect(nested.rows.map((row) => row.name)).toEqual(['B(C)']);
    expect(nested.skipped.map((row) => row.name)).toEqual(['A(B(C))']);
  });

  it('同じ新しい名前が、括弧の外と中の両方に出るなら、中に出る方を残す', () => {
    const both = plan('P(Q)', 'Q(R)');
    expect(both.rows.map((row) => row.name)).toEqual(['Q(R)']);
    expect(both.newBase).toEqual(['Q']);
  });
});

describe('toSplitRequest', () => {
  it('括弧の外と中で別のカテゴリー・成人向けを付ける', () => {
    const request = toSplitRequest(
      plan('キャラA(私服)', 'キャラB(制服)'),
      { categoryId: 1, adult: false },
      { categoryId: COSTUME, adult: true }
    );
    expect(request).toEqual({
      splits: [
        { name: 'キャラA(私服)', tagIds: [1], newNames: ['私服'] },
        { name: 'キャラB(制服)', tagIds: [2], newNames: ['キャラB'] }
      ],
      newTags: [
        { name: 'キャラB', categoryId: 1, adult: false },
        { name: '私服', categoryId: COSTUME, adult: true }
      ]
    });
  });
});
