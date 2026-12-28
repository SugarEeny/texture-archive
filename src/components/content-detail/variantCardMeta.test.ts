import { describe, it, expect } from 'vitest';
import { buildPromoteItems, buildVariantCards } from './variantCardMeta';
import {
  createMockContentDetail,
  createMockContentDetailFile,
  createMockContentDetailVariant
} from '../../test-utils/mockContentDetail';

describe('buildVariantCards', () => {
  it('記事の子もバリアントのカードとして並べ、番号は記事を飛ばさず数える', () => {
    const content = createMockContentDetail({
      id: 1,
      childVariants: [
        createMockContentDetailVariant({ id: 2, title: '', contentTypeId: 'article' }),
        createMockContentDetailVariant({ id: 3, title: '', contentTypeId: 'pdf' })
      ]
    });
    const cards = buildVariantCards(content);
    expect(cards.map((c) => [c.id, c.title, c.contentTypeId])).toEqual([
      [1, 'main', 'manga'],
      [2, 'variant1', 'article'],
      [3, 'variant2', 'pdf']
    ]);
  });

  it('記事の副題は .md のファイル数とサイズで、サイズ不明ならファイル数だけ', () => {
    const content = createMockContentDetail({
      childVariants: [
        createMockContentDetailVariant({
          id: 2,
          contentTypeId: 'article',
          files: [createMockContentDetailFile({ fileName: 'article.md', fileSize: 2048 })]
        }),
        createMockContentDetailVariant({
          id: 3,
          contentTypeId: 'article',
          files: [createMockContentDetailFile({ fileName: 'article.md', fileSize: null })]
        }),
        createMockContentDetailVariant({ id: 4, contentTypeId: 'article', files: [] })
      ]
    });
    const subs = buildVariantCards(content)
      .slice(1)
      .map((c) => c.subtitle);
    expect(subs[0]).toMatch(/^1ファイル · 2/);
    expect(subs[1]).toBe('1ファイル');
    expect(subs[2]).toBeNull();
  });
});

describe('buildPromoteItems', () => {
  it('本体 → バリアントの順で、題名・ラベル・形式名・ファイルの補足を持つ', () => {
    const content = createMockContentDetail({
      id: 1,
      title: '作品',
      label: null,
      contentTypeId: 'manga',
      files: [createMockContentDetailFile({ fileIndex: 0, fileSize: null })],
      childVariants: [
        createMockContentDetailVariant({ id: 2, title: '差分', label: '特典', contentTypeId: 'cg' })
      ]
    });
    const names: Record<string, string> = { manga: '漫画', cg: 'CG集' };
    const items = buildPromoteItems(content, (id) => names[id] ?? id);
    expect(items.map((i) => [i.id, i.isMain, i.title, i.label])).toEqual([
      [1, true, '作品', null],
      [2, false, '差分', '特典']
    ]);
    expect(items[0].summary).toBe('1ファイル');
    // 作品形式の名前（グループ名の「画像」ではなく「漫画」「CG集」。編集ページのダイアログと同じ）
    expect(items.map((i) => i.typeName)).toEqual(['漫画', 'CG集']);
  });
});
