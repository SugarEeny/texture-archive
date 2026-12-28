import { describe, it, expect } from 'vitest';
import { createMockCollectedSlotFiles, createMockFileSlot } from '../../test-utils/mockFileSlot';
import { EMPTY_ARTICLE_FORM } from '../articleForm';
import type { ArticleDraft } from './articleDraftSummary';
import { withCollectedIds } from './withCollectedIds';

const draft = (body: string, over: Partial<ArticleDraft> = {}): ArticleDraft => ({
  key: 'k',
  articleId: null,
  origin: 'manual',
  collectedId: null,
  form: { ...EMPTY_ARTICLE_FORM, body },
  initial: EMPTY_ARTICLE_FORM,
  target: 'child',
  summary: { label: '' },
  removed: false,
  ...over
});
const slots = [
  createMockFileSlot({
    collectedFiles: createMockCollectedSlotFiles({ collectedId: 12, kind: 'images' })
  }),
  createMockFileSlot({
    id: 'v',
    type: 'variant',
    collectedFiles: createMockCollectedSlotFiles({ collectedId: 12, kind: 'audio' })
  })
];

describe('withCollectedIds', () => {
  it('手書きの下書きが載せている束の参照を含めば、その束の collectedId を付ける', () => {
    const [d] = withCollectedIds([draft('本文 ![](ta:images/2)')], slots);
    expect(d.collectedId).toBe(12);
    const [a] = withCollectedIds([draft('[音声](ta:audio/1)')], slots);
    expect(a.collectedId).toBe(12);
  });

  it('本文から参照を消したら付かない（保存時に本文で判定する）', () => {
    const [d] = withCollectedIds([draft('参照なしの本文')], slots);
    expect(d.collectedId).toBeNull();
  });

  it('スロットに載っていない種類の参照・束が無いときは付かない', () => {
    expect(withCollectedIds([draft('![](ta:video/1)')], slots)[0].collectedId).toBeNull();
    expect(
      withCollectedIds([draft('![](ta:images/1)')], [createMockFileSlot()])[0].collectedId
    ).toBeNull();
  });

  it('保存前のファイルの参照や作品の参照だけでは付かない', () => {
    const body = '![](ta:pending/main/f/a.png) ![](ta:page/1)';
    expect(withCollectedIds([draft(body)], slots)[0].collectedId).toBeNull();
  });

  it('既に collectedId がある・手書きでない下書きは変えない。元の配列も書き換えない', () => {
    const own = draft('![](ta:images/1)', { collectedId: 99 });
    const post = draft('![](ta:images/1)', { origin: 'collectedPost' });
    const input = [own, post];
    const out = withCollectedIds(input, slots);
    expect(out[0].collectedId).toBe(99);
    expect(out[1].collectedId).toBeNull();
    expect(input[0]).toBe(own);
  });

  it('別々の採録の束を指すときは最初に出てくる参照のもの', () => {
    const two = [
      createMockFileSlot({
        collectedFiles: createMockCollectedSlotFiles({ collectedId: 1, kind: 'images' })
      }),
      createMockFileSlot({
        id: 'v',
        type: 'variant',
        collectedFiles: createMockCollectedSlotFiles({ collectedId: 2, kind: 'audio' })
      })
    ];
    expect(withCollectedIds([draft('[a](ta:audio/1) ![](ta:images/1)')], two)[0].collectedId).toBe(
      2
    );
  });
});
