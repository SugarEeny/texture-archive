import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect } from 'react';
import { BlobWriter, TextReader, ZipWriter } from '@zip.js/zip.js';
import { parsePendingRef } from '../../../server/helpers/contentArticle/pendingRefs';
import { ArticleDraftsProvider } from '../../contexts/ArticleDraftsProvider';
import { useArticleDraftEditor, useArticleDraftsList } from '../../contexts/ArticleDraftsContext';
import { api } from '../../services/api';
import {
  createMockContentDetail,
  createMockContentDetailFile
} from '../../test-utils/mockContentDetail';
import type { InsertSection } from '../../utils/articleDrafts/insertSources';
import { buildPendingLookup } from '../../utils/articleDrafts/pendingRefLookup';
import { buildTaResolveContext } from '../../utils/markdown/buildTaResolveContext';
import { resolveTaRef } from '../../utils/markdown/resolveTaRef';
import { parseTaRef } from '../../utils/markdown/taRef';
import { ArticleInsertPanel } from './ArticleInsertPanel';

vi.mock('../../services/api');

/**
 * 挿入元で押して本文に入った参照が、保存後 / 保存前のどちらの解決でも解けること。
 * 挿入の書式と解決の対応表が別々にズレると、挿入させた参照が本文でプレースホルダになる
 */
function Body() {
  const { form } = useArticleDraftEditor();
  const { actions } = useArticleDraftsList();
  useEffect(() => {
    actions.select(actions.add());
  }, [actions]);
  return <pre data-testid='body'>{form?.body ?? ''}</pre>;
}

function setup(sections: InsertSection[]) {
  render(
    <ArticleDraftsProvider>
      <Body />
      <ArticleInsertPanel sections={sections} />
    </ArticleDraftsProvider>
  );
}

/** 本文 `![alt](url)` の url */
const insertedUrl = () =>
  /\]\((.+)\)$/.exec(screen.getByTestId('body').textContent ?? '')?.[1] ?? '';
const pageUrl = (id: number, n: number) => `/api/contents/${id}/page/${n}?q=light`;

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(api.getContentPageUrl).mockImplementation((id, n) => `/p/${id}/${n}`);
  vi.mocked(api.getContentPageMetas).mockResolvedValue({ metas: [] });
  vi.stubGlobal(
    'URL',
    Object.assign(URL, { createObjectURL: () => 'blob:x', revokeObjectURL: vi.fn() })
  );
});
afterEach(() => vi.unstubAllGlobals());

describe('挿入した参照の往復（保存済み）', () => {
  const main = createMockContentDetail({
    id: 9,
    contentTypeId: 'manga',
    totalPages: 3,
    parentContent: null,
    variantGroup: [
      {
        id: 9,
        title: 'm',
        label: null,
        contentTypeId: 'manga',
        thumbnailUrl: null,
        isMain: true,
        totalPages: 3
      },
      {
        id: 11,
        title: 'v',
        label: null,
        contentTypeId: 'manga',
        thumbnailUrl: null,
        isMain: false,
        totalPages: 2
      },
      {
        id: 12,
        title: 'a',
        label: null,
        contentTypeId: 'audio',
        thumbnailUrl: null,
        isMain: false,
        files: [{ fileIndex: 0, fileName: 'x.mp3', originalName: null }]
      }
    ]
  });
  const ctx = buildTaResolveContext(main, pageUrl);

  it('本体のページ: ta:page/N が本体のページに解ける', async () => {
    setup([
      {
        kind: 'saved',
        slotKey: 'main',
        label: 'main',
        contentId: 9,
        contentTypeId: 'manga',
        content: main
      }
    ]);
    await userEvent.click(screen.getByRole('button', { name: 'ページ2' }));
    expect(insertedUrl()).toBe('ta:page/2');
    expect(resolveTaRef(parseTaRef(insertedUrl())!, ctx)).toEqual({
      kind: 'image',
      src: pageUrl(9, 2)
    });
  });

  it('差分のページ: ta:content/<id>/page/N が差分のページに解ける', async () => {
    const diff = createMockContentDetail({ id: 11, contentTypeId: 'manga', totalPages: 2 });
    setup([
      {
        kind: 'saved',
        slotKey: 'v',
        label: 'variant1',
        contentId: 11,
        refContentId: 11,
        contentTypeId: 'manga',
        content: diff
      }
    ]);
    await userEvent.click(screen.getByRole('button', { name: 'ページ2' }));
    expect(insertedUrl()).toBe('ta:content/11/page/2');
    expect(resolveTaRef(parseTaRef(insertedUrl())!, ctx)).toEqual({
      kind: 'image',
      src: pageUrl(11, 2)
    });
  });

  it('差分のファイル: ta:content/<id>/file/N が音声に解ける', async () => {
    const audio = createMockContentDetail({
      id: 12,
      contentTypeId: 'audio',
      files: [createMockContentDetailFile({ fileIndex: 0, fileName: 'x.mp3' })]
    });
    setup([
      {
        kind: 'saved',
        slotKey: 'a',
        label: 'variant2',
        contentId: 12,
        refContentId: 12,
        contentTypeId: 'audio',
        content: audio
      }
    ]);
    await userEvent.click(screen.getByRole('button', { name: /x\.mp3|ファイル0/ }));
    expect(insertedUrl()).toBe('ta:content/12/file/0');
    expect(resolveTaRef(parseTaRef(insertedUrl())!, ctx)).toMatchObject({ kind: 'audio' });
  });
});

describe('挿入した参照の往復（保存前）', () => {
  it('手元の zip の中の画像: ta:pending/… が元の File と entry に解ける', async () => {
    const w = new ZipWriter(new BlobWriter('application/zip'));
    await w.add('d/2.png', new TextReader('x'));
    const zip = new File([await w.close()], 'pack.zip');
    const sections: InsertSection[] = [
      { kind: 'local', slotKey: 'main', label: 'main', count: 1, mode: 'pages', files: [zip] }
    ];
    setup(sections);
    await userEvent.click(await screen.findByRole('button', { name: '2.png' }));
    const ref = parsePendingRef(insertedUrl());
    expect(ref).not.toBeNull();
    expect(buildPendingLookup(sections)(ref!)).toMatchObject({
      kind: 'image',
      file: zip,
      entryName: 'd/2.png'
    });
  });

  it('手元の画像 1 枚: 区画のサムネイルを押して挿した参照が File に解ける', async () => {
    const png = new File(['x'], '表紙.png');
    const sections: InsertSection[] = [
      { kind: 'local', slotKey: 'main', label: 'main', count: 1, mode: 'pages', files: [png] }
    ];
    setup(sections);
    await userEvent.click(await screen.findByRole('button', { name: '表紙.png' }));
    expect(buildPendingLookup(sections)(parsePendingRef(insertedUrl())!)?.file).toBe(png);
  });
});
