import { describe, it, expect } from 'vitest';
import { parsePendingRef } from '../../../server/helpers/contentArticle/pendingRefs';
import { createMockContentDetail } from '../../test-utils/mockContentDetail';
import { createMockCollectedSlotFiles, createMockFileSlot } from '../../test-utils/mockFileSlot';
import type { ExistingEditSlot } from '../../hooks/useEditFileSlots/types';
import {
  buildAddInsertSources,
  buildEditInsertSources,
  collectedSnippet,
  localModeFor,
  pendingSnippet
} from './insertSources';

const file = (name: string) => new File(['x'], name);

describe('buildAddInsertSources', () => {
  it('手元のファイル・束の区画を作り、空のスロットは除く。slotKey は FileSlot.id', () => {
    const s = buildAddInsertSources(
      [
        createMockFileSlot({ id: 'main', type: 'main', files: [file('a.png')] }),
        createMockFileSlot({ id: 'v1', type: 'variant', label: '差分A' }),
        createMockFileSlot({
          id: 'v2',
          type: 'variant',
          label: '束',
          collectedFiles: createMockCollectedSlotFiles()
        })
      ],
      'manga'
    );
    expect(s.map((x) => [x.kind, x.slotKey, x.label])).toEqual([
      ['local', 'main', 'main'],
      ['collected', 'v2', '束']
    ]);
  });

  it('名前はタブ行の対応から引く。対応に無いスロットは自分のラベル（本体は main）', () => {
    const labels = new Map([
      ['main', 'main'],
      ['v1', '特装版'],
      ['v2', 'variant3']
    ]);
    const s = buildAddInsertSources(
      [
        createMockFileSlot({ id: 'main', type: 'main', files: [file('a.png')] }),
        createMockFileSlot({ id: 'v1', type: 'variant', label: 'x', files: [file('b.png')] }),
        createMockFileSlot({ id: 'v2', type: 'variant', label: '', files: [file('c.png')] }),
        createMockFileSlot({ id: 'v3', type: 'variant', label: '独自', files: [file('d.png')] })
      ],
      'manga',
      (id) => labels.get(id)
    );
    expect(s.map((x) => x.label)).toEqual(['main', '特装版', 'variant3', '独自']);
  });

  it('件数は手元のファイル数・束のファイル数', () => {
    const s = buildAddInsertSources(
      [
        createMockFileSlot({ id: 'main', files: [file('a.png'), file('b.png')] }),
        createMockFileSlot({
          id: 'v',
          type: 'variant',
          collectedFiles: createMockCollectedSlotFiles({ fileCount: 7 })
        })
      ],
      'manga'
    );
    expect(s.map((x) => x.count)).toEqual([2, 7]);
  });

  it('作品形式がファイル系なら files（zip も丸ごと）・画像系 / 未選択は pages', () => {
    const slot = (ct: string) => createMockFileSlot({ contentTypeId: ct, files: [file('a.zip')] });
    const mode = (ct: string, page: string) => {
      const [x] = buildAddInsertSources([slot(ct)], page);
      return x.kind === 'local' ? x.mode : null;
    };
    expect(mode('audio', '')).toBe('files');
    expect(mode('', 'video')).toBe('files');
    expect(mode('manga', '')).toBe('pages');
    expect(mode('', '')).toBe('pages');
    expect(localModeFor('novel')).toBe('files');
  });

  it('記事の形式のスロットは挿入元にしない', () => {
    const s = buildAddInsertSources(
      [
        createMockFileSlot({ id: 'a', contentTypeId: 'article', files: [file('a.md')] }),
        createMockFileSlot({ id: 'b', contentTypeId: '', files: [file('b.md')] })
      ],
      'article'
    );
    expect(s).toEqual([]);
  });

  it('参照にできない束の種類（text）は挿入元にしない', () => {
    const s = buildAddInsertSources(
      [createMockFileSlot({ collectedFiles: createMockCollectedSlotFiles({ kind: 'text' }) })],
      ''
    );
    expect(s).toEqual([]);
  });
});

describe('buildEditInsertSources', () => {
  const content = createMockContentDetail({ id: 10, contentTypeId: 'manga' });
  const slot = (over: Partial<ExistingEditSlot>): ExistingEditSlot => ({
    kind: 'existing-main',
    id: 'main',
    label: null,
    files: [{ fileIndex: 0 } as ExistingEditSlot['files'][number]],
    markedForDeletion: false,
    ...over
  });

  it('保存済みのスロットは saved（本体は自作品・差分は ta:content の対象）、追記は直後に並ぶ', () => {
    const s = buildEditInsertSources({
      content,
      existingSlots: [
        slot({}),
        slot({
          kind: 'existing-variant',
          id: 'v1',
          contentId: 11,
          label: '差分1',
          contentTypeId: 'audio'
        })
      ],
      newFileSlots: [
        createMockFileSlot({ id: 'main', files: [file('add.png')] }),
        createMockFileSlot({
          id: 'new-variant-x',
          type: 'variant',
          label: '新',
          files: [file('n.png')]
        })
      ]
    });
    expect(s.map((x) => [x.kind, x.slotKey, x.label])).toEqual([
      ['saved', 'main', 'main'],
      ['local', 'main', 'main · 追加するファイル'],
      ['saved', 'v1', '差分1'],
      ['local', 'new-variant-x', '新']
    ]);
    expect(s[0]).toMatchObject({
      contentId: 10,
      refContentId: undefined,
      content,
      count: content.totalPages
    });
    expect(s[2]).toMatchObject({ contentId: 11, refContentId: 11, contentTypeId: 'audio' });
  });

  it('ページで引く形式の保存済みの区画は、ファイル数ではなくページ数を数える', () => {
    const paged = createMockContentDetail({
      id: 10,
      contentTypeId: 'cg',
      totalPages: 3,
      variantGroup: [
        {
          id: 10,
          title: 't',
          label: null,
          contentTypeId: 'cg',
          thumbnailUrl: null,
          isMain: true,
          totalPages: 3,
          files: []
        },
        {
          id: 11,
          title: 't',
          label: null,
          contentTypeId: 'cg',
          thumbnailUrl: null,
          isMain: false,
          totalPages: 8,
          files: []
        }
      ]
    });
    const s = buildEditInsertSources({
      content: paged,
      existingSlots: [
        slot({}),
        slot({ kind: 'existing-variant', id: 'v1', contentId: 11, contentTypeId: 'cg' })
      ],
      newFileSlots: []
    });
    expect(s.map((x) => x.count)).toEqual([3, 8]);
  });

  it('記事（参照にできない形式）のスロットは区画にしない。未選択の形式は残す', () => {
    const s = buildEditInsertSources({
      content,
      existingSlots: [
        slot({}),
        slot({ kind: 'existing-variant', id: 'v1', contentId: 11, contentTypeId: 'article' }),
        slot({ kind: 'existing-variant', id: 'v2', contentId: 12, contentTypeId: '' })
      ],
      newFileSlots: [
        createMockFileSlot({ id: 'v1', files: [file('n.md')] }),
        createMockFileSlot({
          id: 'new-a',
          type: 'variant',
          contentTypeId: 'article',
          files: [file('a.md')]
        })
      ]
    });
    expect(s.map((x) => x.slotKey)).toEqual(['main', 'v2']);
  });

  it('子の記事を開いていても、短い形になるのは本体だけ（refContentId は本体以外が持つ）', () => {
    const child = createMockContentDetail({
      id: 11,
      contentTypeId: 'article',
      parentContent: { id: 10, title: '本体' }
    });
    const s = buildEditInsertSources({
      content: child,
      existingSlots: [
        slot({ kind: 'existing-variant', id: 'v0', contentId: 10, contentTypeId: 'manga' }),
        slot({ kind: 'existing-variant', id: 'v2', contentId: 12, contentTypeId: 'manga' })
      ],
      newFileSlots: []
    });
    expect(s[0]).toMatchObject({ contentId: 10, refContentId: undefined });
    expect(s[1]).toMatchObject({ contentId: 12, refContentId: 12 });
  });

  it('参照にできない束（text）は区画にしない。束は区画になる', () => {
    const build = (kind: 'text' | 'audio') =>
      buildEditInsertSources({
        content,
        existingSlots: [],
        newFileSlots: [
          createMockFileSlot({
            id: 'new-variant-x',
            type: 'variant',
            collectedFiles: createMockCollectedSlotFiles({ kind })
          })
        ]
      });
    expect(build('text')).toEqual([]);
    expect(build('audio').map((x) => x.kind)).toEqual(['collected']);
  });

  it('削除予約のスロットは出さない', () => {
    const s = buildEditInsertSources({
      content,
      existingSlots: [slot({ markedForDeletion: true })],
      newFileSlots: []
    });
    expect(s).toEqual([]);
  });
});

describe('snippet', () => {
  it('保存前の参照は ![ファイル名](ta:pending/…) で、alt の括弧と改行は落とす', () => {
    const md = pendingSnippet(
      { slotKey: 's', fileName: 'a.zip', target: { kind: 'entry', entryName: 'p/01.png' } },
      'a]\nb'
    );
    expect(md).toBe('![ab](ta:pending/s/f/a.zip/e/p%2F01.png)');
    const url = /\((.+)\)$/.exec(md)![1];
    expect(parsePendingRef(url)?.target).toEqual({ kind: 'entry', entryName: 'p/01.png' });
  });

  it('PDF は /p/<n>、束は既存の ta:<kind>/<n>', () => {
    expect(
      pendingSnippet({ slotKey: 's', fileName: 'a.pdf', target: { kind: 'page', page: 3 } }, 'x')
    ).toBe('![x](ta:pending/s/f/a.pdf/p/3)');
    expect(collectedSnippet('images', 2, '画像 2')).toBe('![画像 2](ta:images/2)');
  });
});
