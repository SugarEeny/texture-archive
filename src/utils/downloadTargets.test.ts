import { describe, it, expect } from 'vitest';
import { createMockContentDetail } from '../test-utils/mockContentDetail';
import { createMockContentDetailVariant } from '../test-utils/mockContentDetail';
import { createMockContentDetailFile } from '../test-utils/mockContentDetail';
import { buildDownloadTargets } from './downloadTargets';

describe('buildDownloadTargets', () => {
  it('本体を先頭に置く', () => {
    const content = createMockContentDetail({
      id: 1,
      files: [createMockContentDetailFile({ fileIndex: 0, fileName: 'content.cbz' })]
    });

    const targets = buildDownloadTargets(content);

    expect(targets).toEqual([{ contentId: 1, label: 'main', files: content.files, isMain: true }]);
  });

  it('バリアントを本体の後ろに並べる', () => {
    const variantFiles = [createMockContentDetailFile({ fileIndex: 0, fileName: '本編.pdf' })];
    const content = createMockContentDetail({
      id: 1,
      files: [createMockContentDetailFile({ fileIndex: 0, fileName: 'content.cbz' })],
      childVariants: [
        createMockContentDetailVariant({ id: 2, label: 'PDF版', files: variantFiles })
      ]
    });

    const targets = buildDownloadTargets(content);

    expect(targets[1]).toEqual({
      contentId: 2,
      label: 'PDF版',
      files: variantFiles,
      isMain: false
    });
  });

  it('ラベルの無いバリアントはタイトルを表示名にする', () => {
    const content = createMockContentDetail({
      id: 1,
      files: [createMockContentDetailFile({})],
      childVariants: [
        createMockContentDetailVariant({
          id: 2,
          label: null,
          title: '差分',
          files: [createMockContentDetailFile({})]
        })
      ]
    });

    expect(buildDownloadTargets(content)[1].label).toBe('差分');
  });

  it('ファイルを持たない対象は除外する', () => {
    // 落とすものが無い行をモーダルに出しても選べないだけで邪魔になる
    const content = createMockContentDetail({
      id: 1,
      files: [createMockContentDetailFile({})],
      childVariants: [createMockContentDetailVariant({ id: 2, files: [] })]
    });

    expect(buildDownloadTargets(content)).toHaveLength(1);
  });

  it('本体にファイルが無ければ空になる', () => {
    const content = createMockContentDetail({ id: 1, files: [] });

    expect(buildDownloadTargets(content)).toEqual([]);
  });

  it('fileName が無いファイルは対象から外す', () => {
    const content = createMockContentDetail({
      id: 1,
      files: [
        createMockContentDetailFile({ fileIndex: 0, fileName: 'a.cbz' }),
        createMockContentDetailFile({ fileIndex: 1, fileName: null })
      ]
    });

    expect(buildDownloadTargets(content)[0].files).toHaveLength(1);
  });

  it('記事の子の .md もダウンロード対象に含め、見出しは他のバリアントと同じ規則（ラベル → タイトル）', () => {
    const content = createMockContentDetail({
      id: 1,
      files: [createMockContentDetailFile({ fileIndex: 0, fileName: 'content.cbz' })],
      childVariants: [
        createMockContentDetailVariant({
          id: 2,
          title: '記事の題',
          contentTypeId: 'article',
          files: [createMockContentDetailFile({ fileIndex: 0, fileName: 'article.md' })]
        })
      ]
    });

    const targets = buildDownloadTargets(content);

    expect(targets.map((t) => [t.contentId, t.label, t.files[0].fileName])).toEqual([
      [1, 'main', 'content.cbz'],
      [2, '記事の題', 'article.md']
    ]);
  });
});
