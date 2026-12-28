import { describe, it, expect } from 'vitest';
import { buildTaResolveContext } from './buildTaResolveContext';
import {
  createMockContentDetail,
  createMockContentDetailFile
} from '../../test-utils/mockContentDetail';
import type { VariantGroupMember } from '../../types/content';

const pageUrl = () => '';

const member = (id: number, over: Partial<VariantGroupMember> = {}): VariantGroupMember => ({
  id,
  title: `作品${id}`,
  label: null,
  contentTypeId: 'manga',
  thumbnailUrl: null,
  isMain: false,
  ...over
});

describe('buildTaResolveContext', () => {
  it('バリアントが無ければ自分だけを members にする（短い形も自分）', () => {
    const files = [createMockContentDetailFile({ fileIndex: 0, fileName: 'a.cbz' })];
    const content = createMockContentDetail({
      id: 5,
      contentTypeId: 'manga',
      totalPages: 12,
      files,
      variantGroup: [],
      parentContent: null
    });
    const ctx = buildTaResolveContext(content, pageUrl);
    expect(ctx.mainContentId).toBe(5);
    expect(ctx.members).toEqual([{ id: 5, contentTypeId: 'manga', totalPages: 12, files }]);
    expect(ctx.pageUrl).toBe(pageUrl);
  });

  it('本体を開いている: variantGroup をそのまま members にし、欠けた totalPages / files は 0 / 空', () => {
    const content = createMockContentDetail({
      id: 5,
      parentContent: null,
      variantGroup: [
        member(5, {
          isMain: true,
          totalPages: 8,
          files: [{ fileIndex: 0, fileName: 'm.cbz', originalName: null }]
        }),
        member(6, { contentTypeId: 'voice' })
      ]
    });
    const ctx = buildTaResolveContext(content, pageUrl);
    expect(ctx.mainContentId).toBe(5);
    expect(ctx.members).toEqual([
      {
        id: 5,
        contentTypeId: 'manga',
        totalPages: 8,
        files: [{ fileIndex: 0, fileName: 'm.cbz', originalName: null }]
      },
      { id: 6, contentTypeId: 'voice', totalPages: 0, files: [] }
    ]);
  });

  it('子を開いている: 短い形が指す作品は親（本体）', () => {
    const content = createMockContentDetail({
      id: 6,
      parentContent: { id: 5, title: '本体' },
      variantGroup: [member(5, { isMain: true, totalPages: 8 }), member(6, { totalPages: 3 })]
    });
    const ctx = buildTaResolveContext(content, pageUrl);
    expect(ctx.mainContentId).toBe(5);
    expect(ctx.members.map((m) => m.id)).toEqual([5, 6]);
  });
});
