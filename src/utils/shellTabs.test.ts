import { describe, it, expect } from 'vitest';
import { buildAddShellTabs, buildEditShellTabs } from './shellTabs';
import { resolveVariantMembers } from './variantDisplay';
import type { ArticleDraft } from './articleDrafts/articleDraftSummary';
import type { ArticleFormState } from './articleForm';
import type { VariantGroupMember } from '../types/ui';

const form = (over: Partial<ArticleFormState> = {}): ArticleFormState => ({
  title: '',
  body: '',
  sourceUrl: '',
  publishedAt: '',
  ...over
});

function draft(over: Partial<ArticleDraft> = {}): ArticleDraft {
  return {
    key: 'd1',
    target: 'child',
    articleId: null,
    origin: 'manual',
    collectedId: null,
    form: form(),
    initial: form(),
    summary: { label: '' },
    removed: false,
    ...over
  };
}

const existingSlot = (contentId: number | undefined, over: Record<string, unknown> = {}) => ({
  id: contentId === undefined ? 'main' : `variant_${contentId}`,
  kind: (contentId === undefined ? 'existing-main' : 'existing-variant') as
    'existing-main' | 'existing-variant',
  contentId,
  label: null as string | null,
  markedForDeletion: false,
  ...over
});

const editBase = {
  existingSlots: [existingSlot(undefined)],
  newVariantSlots: [],
  newFilesPerSlot: {},
  deletedExistingFilesPerSlot: {},
  isSlotLabelModified: () => false,
  drafts: [] as ArticleDraft[]
};

describe('buildEditShellTabs', () => {
  it('main -> 既存(バリアントと記事の子を id 昇順) -> 新規スロット の順に並ぶ', () => {
    const tabs = buildEditShellTabs({
      ...editBase,
      existingSlots: [existingSlot(undefined), existingSlot(10), existingSlot(30)],
      newVariantSlots: [{ id: 'new-variant-a', label: '' }],
      drafts: [draft({ key: 'k20', articleId: 20, summary: { label: '記事20' }, form: null })]
    });
    expect(tabs.map((t) => t.key)).toEqual([
      'slot:main',
      'slot:variant_10',
      'article:k20',
      'slot:variant_30',
      'slot:new-variant-a'
    ]);
  });

  it('番号は記事の子も数え、新規は既存の後ろへ続く', () => {
    const tabs = buildEditShellTabs({
      ...editBase,
      existingSlots: [existingSlot(undefined), existingSlot(10), existingSlot(30)],
      newVariantSlots: [{ id: 'n1', label: '' }],
      drafts: [
        draft({ key: 'k20', articleId: 20, form: form({ title: '' }) }),
        draft({ key: 'new', articleId: null })
      ]
    });
    expect(tabs.map((t) => t.label)).toEqual([
      'main',
      'variant1',
      'variant2',
      'variant3',
      'variant4',
      'variant5'
    ]);
  });

  it('resolveVariantMembers と同じ番号になる(ラベルあり / なしの混在)', () => {
    const members: VariantGroupMember[] = [
      { id: 1, label: null, isMain: true, contentTypeId: 'manga' } as VariantGroupMember,
      { id: 10, label: '特典', isMain: false, contentTypeId: 'manga' } as VariantGroupMember,
      { id: 20, label: null, isMain: false, contentTypeId: 'article' } as VariantGroupMember,
      { id: 30, label: null, isMain: false, contentTypeId: 'manga' } as VariantGroupMember
    ];
    const expected = resolveVariantMembers(members, 1).map((m) => m.displayLabel);
    const tabs = buildEditShellTabs({
      ...editBase,
      existingSlots: [
        existingSlot(undefined),
        existingSlot(10, { label: '特典' }),
        existingSlot(30)
      ],
      drafts: [draft({ key: 'k20', articleId: 20, form: form({ title: '' }) })]
    });
    // 記事の子は label が空でも番号を使う
    expect(tabs.map((t) => t.label)).toEqual([expected[0], expected[1], expected[2], expected[3]]);
  });

  it('削除予約のスロットと removed の下書きはタブに残し(pendingRemoval)、番号は変わらない', () => {
    const tabs = buildEditShellTabs({
      ...editBase,
      existingSlots: [
        existingSlot(undefined),
        existingSlot(10, { markedForDeletion: true }),
        existingSlot(30)
      ],
      drafts: [draft({ key: 'k20', articleId: 20, removed: true })]
    });
    expect(tabs.map((t) => [t.key, t.label, t.pendingRemoval])).toEqual([
      ['slot:main', 'main', false],
      ['slot:variant_10', 'variant1', true],
      ['article:k20', 'variant2', true],
      ['slot:variant_30', 'variant3', false]
    ]);
  });

  it('予約を取り消すと pendingRemoval が戻り、番号は予約の前後で同じ', () => {
    const base = {
      ...editBase,
      existingSlots: [existingSlot(undefined), existingSlot(10), existingSlot(30)]
    };
    const before = buildEditShellTabs(base);
    const marked = buildEditShellTabs({
      ...base,
      existingSlots: [
        existingSlot(undefined),
        existingSlot(10, { markedForDeletion: true }),
        existingSlot(30)
      ]
    });
    expect(marked.map((t) => t.label)).toEqual(before.map((t) => t.label));
    expect(before.every((t) => !t.pendingRemoval)).toBe(true);
  });

  it('本体の下書きはタブにならない', () => {
    const tabs = buildEditShellTabs({
      ...editBase,
      drafts: [draft({ key: 'm', target: 'main', articleId: 1 })]
    });
    expect(tabs.map((t) => t.key)).toEqual(['slot:main']);
  });

  it('modified はラベル変更、unsaved は中身の変更でラベル変更を含まない', () => {
    const tabs = buildEditShellTabs({
      ...editBase,
      existingSlots: [existingSlot(undefined), existingSlot(10), existingSlot(11)],
      newFilesPerSlot: { variant_10: [new File([''], 'a.zip')] },
      isSlotLabelModified: (id) => id === 'variant_11',
      drafts: [
        draft({
          key: 'k20',
          articleId: 20,
          form: form({ title: '変更後' }),
          initial: form({ title: '変更前' })
        })
      ]
    });
    const by = Object.fromEntries(tabs.map((t) => [t.key, t]));
    expect(by['slot:variant_10'].unsaved).toBe(true);
    expect(by['slot:variant_11']).toMatchObject({ modified: true, unsaved: false });
    expect(by['article:k20']).toMatchObject({ unsaved: true, modified: false, label: '変更後' });
    expect(by['slot:main'].unsaved).toBe(false);
  });

  it('type と removable', () => {
    const tabs = buildEditShellTabs({
      ...editBase,
      existingSlots: [existingSlot(undefined), existingSlot(10)],
      drafts: [draft({ key: 'k', articleId: 20 })]
    });
    expect(tabs.map((t) => [t.type, t.removable])).toEqual([
      ['main', false],
      ['variant', true],
      ['article', true]
    ]);
  });
});

describe('buildAddShellTabs', () => {
  const slot = (id: string, type: 'main' | 'variant', over = {}) => ({
    id,
    type,
    label: '',
    files: [] as File[],
    ...over
  });

  it('スロット → 下書きの順。本体の下書きと removed は除く', () => {
    const tabs = buildAddShellTabs({
      fileSlots: [slot('main', 'main'), slot('v1', 'variant')],
      drafts: [
        draft({ key: 'a1' }),
        draft({ key: 'm', target: 'main' }),
        draft({ key: 'r', removed: true })
      ]
    });
    expect(tabs.map((t) => t.key)).toEqual(['slot:main', 'slot:v1', 'article:a1']);
  });

  it('unsaved はファイルがある / 下書きが dirty、modified は常に false', () => {
    const tabs = buildAddShellTabs({
      fileSlots: [slot('main', 'main', { files: [new File([''], 'a')] }), slot('v1', 'variant')],
      drafts: [draft({ key: 'a1', form: form({ title: 't' }) })]
    });
    expect(tabs.map((t) => t.unsaved)).toEqual([true, false, true]);
    expect(tabs.every((t) => !t.modified)).toBe(true);
    expect(tabs.map((t) => t.removable)).toEqual([false, true, true]);
  });
});

describe('ShellDraftSource(form を持たない要約)', () => {
  it('ArticleDraft と同じ並び・番号・unsaved になる', () => {
    const tabs = buildAddShellTabs({
      fileSlots: [
        { id: 'main', type: 'main', label: '', files: [] },
        { id: 'v1', type: 'variant', label: '', files: [] }
      ],
      drafts: [
        {
          key: 'a1',
          target: 'child',
          articleId: null,
          removed: false,
          label: '見出し',
          dirty: true
        },
        { key: 'a2', target: 'child', articleId: null, removed: true, label: 'x', dirty: false }
      ]
    });
    expect(tabs.map((t) => [t.key, t.label, t.unsaved])).toEqual([
      ['slot:main', 'main', false],
      ['slot:v1', 'variant1', false],
      ['article:a1', '見出し', true]
    ]);
  });
});

describe('labelEditable', () => {
  it('読み込み前の既存の記事だけ false。スロットと新規の記事は true', () => {
    const tabs = buildEditShellTabs({
      existingSlots: [existingSlot(undefined)],
      newVariantSlots: [],
      newFilesPerSlot: {},
      deletedExistingFilesPerSlot: {},
      isSlotLabelModified: () => false,
      drafts: [
        {
          key: 'old',
          target: 'child',
          articleId: 5,
          removed: false,
          label: 'x',
          dirty: false,
          loaded: false
        },
        {
          key: 'new',
          target: 'child',
          articleId: null,
          removed: false,
          label: '',
          dirty: false,
          loaded: true
        }
      ]
    });
    expect(tabs.map((t) => t.labelEditable)).toEqual([true, false, true]);
  });
});

describe('promoteContentId', () => {
  it('編集: 保存済みのバリアントと記事の子の id だけ。本体・新規・削除予約は null', () => {
    const tabs = buildEditShellTabs({
      ...editBase,
      existingSlots: [
        existingSlot(undefined),
        existingSlot(11),
        existingSlot(12, { markedForDeletion: true })
      ],
      newVariantSlots: [{ id: 'new1', label: '' }],
      drafts: [
        draft({ key: 'a', articleId: 21 }),
        draft({ key: 'b', articleId: 22, removed: true }),
        draft({ key: 'c', articleId: null })
      ]
    });
    expect(tabs.map((t) => t.promoteContentId)).toEqual([null, 11, null, 21, null, null, null]);
  });

  it('追加ページは常に null', () => {
    const tabs = buildAddShellTabs({
      fileSlots: [
        { id: 'main', type: 'main', label: '', files: [] },
        { id: 'v1', type: 'variant', label: '', files: [] }
      ],
      drafts: [draft({ key: 'n', articleId: null })]
    });
    expect(tabs.every((t) => t.promoteContentId === null)).toBe(true);
  });
});
