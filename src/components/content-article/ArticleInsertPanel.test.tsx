import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { Profiler } from 'react';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { BlobWriter, TextReader, ZipWriter } from '@zip.js/zip.js';
import { useEffect } from 'react';
import { ArticleDraftsProvider } from '../../contexts/ArticleDraftsProvider';
import { useArticleDraftEditor, useArticleDraftsList } from '../../contexts/ArticleDraftsContext';
import {
  createMockContentDetail,
  createMockContentDetailFile
} from '../../test-utils/mockContentDetail';
import type { InsertSection } from '../../utils/articleDrafts/insertSources';
import { ArticleInsertPanel } from './ArticleInsertPanel';

async function makeZip(names: string[]): Promise<File> {
  const w = new ZipWriter(new BlobWriter('application/zip'));
  for (const n of names) await w.add(n, new TextReader(n));
  return new File([await w.close()], 'pack.zip', { type: 'application/zip' });
}

/** 下書きを 1 件作って選び、本文を見せる */
function Body() {
  const { form } = useArticleDraftEditor();
  const { actions } = useArticleDraftsList();
  useEffect(() => {
    actions.select(actions.add());
  }, [actions]);
  return <pre data-testid='body'>{form?.body ?? ''}</pre>;
}

function setup(sections: InsertSection[]) {
  return render(
    <ArticleDraftsProvider>
      <Body />
      <ArticleInsertPanel sections={sections} />
    </ArticleDraftsProvider>
  );
}

const local = (
  files: File[],
  mode: 'pages' | 'files' = 'pages',
  slotKey = 'main'
): InsertSection => ({
  kind: 'local',
  slotKey,
  label: '本体',
  mode,
  files
});
const body = () => screen.getByTestId('body').textContent;

beforeEach(() => {
  vi.stubGlobal(
    'URL',
    Object.assign(URL, { createObjectURL: () => 'blob:x', revokeObjectURL: vi.fn() })
  );
});
afterEach(() => vi.unstubAllGlobals());

describe('ArticleInsertPanel', () => {
  it('手元の画像を押すと ![名前](ta:pending/…) が本文に入る', async () => {
    setup([local([new File(['x'], '表紙.png')])]);
    await userEvent.click(await screen.findByRole('button', { name: '表紙.png' }));
    expect(body()).toBe('![表紙.png](ta:pending/main/f/%E8%A1%A8%E7%B4%99.png)');
  });

  it('zip は中の画像を 1 枚ずつ出し、entry のフルパスで挿す（番号は計算しない）', async () => {
    const zip = await makeZip(['d/10.png', 'd/2.png', '__MACOSX/d/._2.png', 'readme.txt']);
    setup([local([zip])]);
    await screen.findByRole('button', { name: '2.png' });
    const names = screen.getAllByRole('button').map((b) => b.ariaLabel);
    expect(names).toEqual(['2.png', '10.png']);
    await userEvent.click(screen.getByRole('button', { name: '2.png' }));
    expect(body()).toBe('![2.png](ta:pending/main/f/pack.zip/e/d%2F2.png)');
  });

  it('ファイル系の作品形式では zip を開かず丸ごと 1 枚', async () => {
    const zip = await makeZip(['a.png']);
    setup([local([zip], 'files')]);
    await userEvent.click(await screen.findByRole('button', { name: 'pack.zip' }));
    expect(body()).toBe('![pack.zip](ta:pending/main/f/pack.zip)');
    // 行の見出し + 丸ごと 1 件の行。zip の中の画像は出さない
    expect(screen.getAllByRole('button')).toHaveLength(2);
  });

  it('音声はファイル単位で挿す', async () => {
    setup([local([new File(['x'], 't1.mp3')], 'files')]);
    await userEvent.click(await screen.findByRole('button', { name: 't1.mp3' }));
    expect(body()).toBe('![t1.mp3](ta:pending/main/f/t1.mp3)');
  });

  it('PDF はページ数ぶんのタイルを出し /p/<n> で挿す', async () => {
    const pdf = await import('../../utils/pdfClient');
    vi.spyOn(pdf, 'getPdfPageCountClient').mockResolvedValue(3);
    setup([local([new File(['x'], 'doc.pdf')])]);
    await userEvent.click(await screen.findByRole('button', { name: 'doc.pdf p.2' }));
    expect(body()).toBe('![doc.pdf p.2](ta:pending/main/f/doc.pdf/p/2)');
  });

  it('束は既存の ta:<kind>/<n> で挿す', async () => {
    setup([
      {
        kind: 'collected',
        slotKey: 'c',
        label: '束',
        set: {
          collectedId: 4,
          setId: 1,
          kind: 'audio',
          fileCount: 2,
          totalBytes: 1,
          exts: ['mp3'],
          platformName: 'P',
          externalId: 'E'
        }
      }
    ]);
    await userEvent.click(screen.getByRole('button', { name: '音声 2' }));
    expect(body()).toBe('![音声 2](ta:audio/2)');
  });

  it('保存済みのファイルは既存の ta:file/N（差分は ta:content/<id>/file/N）で挿す', async () => {
    const content = createMockContentDetail({
      id: 9,
      contentTypeId: 'audio',
      files: [createMockContentDetailFile({ fileIndex: 0, fileName: 'x.mp3' })]
    });
    setup([
      {
        kind: 'saved',
        slotKey: 'main',
        label: '本体',
        contentId: 9,
        contentTypeId: 'audio',
        content
      },
      {
        kind: 'saved',
        slotKey: 'v',
        label: '差分',
        contentId: 9,
        refContentId: 9,
        contentTypeId: 'audio',
        content
      }
    ]);
    await userEvent.click(screen.getByRole('button', { name: /x\.mp3|ファイル0/ }));
    expect(body()).toMatch(/^!\[.*\]\(ta:file\/0\)$/);
    await userEvent.click(screen.getByRole('tab', { name: '差分' }));
    await userEvent.click(screen.getByRole('button', { name: /x\.mp3|ファイル0/ }));
    expect(body()).toContain('(ta:content/9/file/0)');
  });

  it('カーソル位置へ入る', async () => {
    setup([local([new File(['x'], 'a.png')])]);
    await screen.findByRole('button', { name: 'a.png' });
    await act(async () => {});
    await userEvent.click(screen.getByRole('button', { name: 'a.png' }));
    await userEvent.click(screen.getByRole('button', { name: 'a.png' }));
    // 本文に挿入が積み重なり、段落で区切られる
    expect(body()!.split('\n\n')).toHaveLength(2);
  });

  it('16 枚以上は先頭 15 枚 + 「ほか N 枚」で折り畳み、押すと全部出る', async () => {
    const files = Array.from({ length: 20 }, (_, i) => new File(['x'], `f${i}.png`));
    setup([local(files)]);
    await screen.findByRole('button', { name: 'f0.png' });
    expect(screen.getAllByRole('button')).toHaveLength(16);
    await userEvent.click(screen.getByRole('button', { name: 'ほか 画像 5 枚' }));
    await waitFor(() => expect(screen.getAllByRole('button')).toHaveLength(20));
  });

  it('区画が無ければ空状態を出し、「差分を追加」で渡された処理が呼ばれる', async () => {
    const onAddVariant = vi.fn();
    render(
      <ArticleDraftsProvider>
        <ArticleInsertPanel sections={[]} onAddVariant={onAddVariant} />
      </ArticleDraftsProvider>
    );
    expect(screen.getByText('挿入できる画像・ファイルがありません')).toBeInTheDocument();
    expect(
      screen.getByText('画像のバリアントを追加すると、ここから本文へ挿入できます')
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: '差分を追加' }));
    expect(onAddVariant).toHaveBeenCalledTimes(1);
  });

  it('空状態でも処理が渡されていなければ「差分を追加」を出さない', () => {
    setup([]);
    expect(screen.queryByRole('button', { name: '差分を追加' })).toBeNull();
  });

  it('区画のチップは「<区画名> · <件数>」。件数が無い区画は名前だけ', () => {
    setup([
      { ...local([new File(['x'], 'a.png')], 'pages', 'main'), label: 'main', count: 42 },
      { ...local([], 'pages', 'v1'), label: '特装版', count: 12 } as InsertSection,
      { ...local([], 'pages', 'v2'), label: 'variant2' } as InsertSection
    ]);
    const names = screen.getAllByRole('tab').map((t) => t.textContent);
    expect(names).toEqual(['main · 42', '特装版 · 12', 'variant2']);
    expect(screen.getByRole('tab', { selected: true })).toHaveTextContent('main · 42');
  });

  it('グリッドのタイルの左下に区画内の番号を出す', async () => {
    setup([local([new File(['x'], 'a.png'), new File(['x'], 'b.png')])]);
    const tile = await screen.findByRole('button', { name: 'b.png' });
    expect(tile).toHaveTextContent('2');
  });

  it('スロットのタブで区画を切り替える。clock の注記は手元のファイルがあるときだけ', async () => {
    setup([local([new File(['x'], 'a.png')]), local([new File(['x'], 'b.png')], 'pages', 'v1')]);
    expect(screen.getByText(/アップロード前のファイルです/)).toBeInTheDocument();
    expect(screen.getByText('押すと本文のカーソル位置へ挿入します')).toBeInTheDocument();
    await screen.findByRole('button', { name: 'a.png' });
    await userEvent.click(screen.getAllByRole('tab')[1]);
    expect(await screen.findByRole('button', { name: 'b.png' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'a.png' })).toBeNull();
  });

  it('保存済みだけなら clock の注記を出さない', () => {
    const content = createMockContentDetail({ id: 9, contentTypeId: 'audio', files: [] });
    setup([
      {
        kind: 'saved',
        slotKey: 'main',
        label: '本体',
        contentId: 9,
        contentTypeId: 'audio',
        content
      }
    ]);
    expect(screen.queryByText(/アップロード前のファイルです/)).toBeNull();
  });

  it('読めなかった zip は丸ごと 1 枚にせず、読み込めなかった旨を出す', async () => {
    setup([local([new File(['not a zip'], 'broken.zip')])]);
    expect(await screen.findByText('broken.zip の中身を読み込めませんでした')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'broken.zip' })).toBeNull();
  });

  it('files モードの丸ごと 1 枚はそのまま（読めない zip でも出す）', async () => {
    setup([local([new File(['not a zip'], 'broken.zip')], 'files')]);
    expect(await screen.findByRole('button', { name: 'broken.zip' })).toBeInTheDocument();
  });
});

describe('ArticleInsertPanel: 記事が選ばれていないとき', () => {
  const sections = [local([new File(['x'], 'a.png')])];

  it('選択なしならタイルは無効で「記事を選ぶと挿入できます」', async () => {
    render(
      <ArticleDraftsProvider>
        <ArticleInsertPanel sections={sections} />
      </ArticleDraftsProvider>
    );
    expect(screen.getByText('記事を選ぶと挿入できます')).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'a.png' })).toBeDisabled();
  });

  it('未読み込みの既存記事を選んでいる間も無効', async () => {
    function Select() {
      const { actions } = useArticleDraftsList();
      useEffect(() => actions.select('existing-1'), [actions]);
      return null;
    }
    render(
      <ArticleDraftsProvider initialSummaries={[{ articleId: 1, label: '既存' }]}>
        <Select />
        <ArticleInsertPanel sections={sections} />
      </ArticleDraftsProvider>
    );
    expect(await screen.findByRole('button', { name: 'a.png' })).toBeDisabled();
    expect(screen.getByText('記事を選ぶと挿入できます')).toBeInTheDocument();
  });
});

describe('ArticleInsertPanel: 打鍵での再レンダー', () => {
  it('見出しも dirty も変わらない本文の編集ではパネル以下が再レンダーされない', async () => {
    const onRender = vi.fn();
    let edit: (body: string) => void = () => {};
    function Grab() {
      const { actions } = useArticleDraftsList();
      useEffect(() => {
        const key = actions.add();
        edit = (b) => actions.edit(key, { body: b });
      }, [actions]);
      return null;
    }
    render(
      <ArticleDraftsProvider>
        <Grab />
        <Profiler id='panel' onRender={onRender}>
          <ArticleInsertPanel sections={[local([new File(['x'], 'a.png')])]} />
        </Profiler>
      </ArticleDraftsProvider>
    );
    await screen.findByRole('button', { name: 'a.png' });
    act(() => edit('あ'.repeat(45)));
    onRender.mockClear();
    act(() => edit('あ'.repeat(46)));
    act(() => edit('あ'.repeat(47)));
    expect(onRender).not.toHaveBeenCalled();
  });
});

describe('ArticleInsertPanel: 絵を出せないファイルの行', () => {
  const mixed = () => [
    local([
      new File(['x'], 'a.png'),
      new File(['x'], 't1.mp3'),
      new File(['x'], 't2.mp3'),
      new File(['x'], 'v.mp4'),
      new File(['x'], 'memo.txt')
    ])
  ];

  it('種類ごとに 1 行にまとめ、手元の区画は「未アップロード」を付ける。格子があるので閉じている', async () => {
    setup(mixed());
    await screen.findByRole('button', { name: 'a.png' });
    expect(screen.getByRole('button', { name: /音声 2 本 · 未アップロード/ })).toHaveAttribute(
      'aria-expanded',
      'false'
    );
    expect(screen.getByRole('button', { name: /動画 1 本 · 未アップロード/ })).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /ファイル 1 件 · 未アップロード/ })
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 't1.mp3' })).toBeNull();
  });

  it('開くと名前の行が並び、押すと挿入する（title にフルネーム）', async () => {
    setup(mixed());
    await userEvent.click(await screen.findByRole('button', { name: /音声 2 本/ }));
    const row = screen.getByRole('button', { name: 't2.mp3' });
    expect(row).toHaveAttribute('title', 't2.mp3');
    await userEvent.click(row);
    expect(body()).toBe('![t2.mp3](ta:pending/main/f/t2.mp3)');
  });

  it('格子が 1 枚も無い区画は最初から開いている', async () => {
    setup([local([new File(['x'], 't1.mp3')], 'files')]);
    expect(await screen.findByRole('button', { name: /音声 1 本/ })).toHaveAttribute(
      'aria-expanded',
      'true'
    );
    expect(screen.getByRole('button', { name: 't1.mp3' })).toBeInTheDocument();
  });

  it('束の音声・動画の行には「未アップロード」を付けない', () => {
    setup([
      {
        kind: 'collected',
        slotKey: 'c',
        label: '束',
        set: {
          collectedId: 4,
          setId: 1,
          kind: 'video',
          fileCount: 2,
          totalBytes: 1,
          exts: ['mp4'],
          platformName: 'P',
          externalId: 'E'
        }
      }
    ]);
    expect(screen.getByRole('button', { name: '動画 2 本' })).toBeInTheDocument();
  });

  it('記事が選ばれていないときは行も無効', async () => {
    render(
      <ArticleDraftsProvider>
        <ArticleInsertPanel sections={[local([new File(['x'], 't1.mp3')], 'files')]} />
      </ArticleDraftsProvider>
    );
    expect(await screen.findByRole('button', { name: 't1.mp3' })).toBeDisabled();
  });

  it('pages モードで開けないアーカイブ（rar など）は挿入せず理由を出す。files モードは丸ごと', async () => {
    const { unmount } = setup([local([new File(['x'], 'pack.rar')])]);
    expect(
      await screen.findByText('pack.rar の中身を開けないので挿入できません')
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'pack.rar' })).toBeNull();
    unmount();
    setup([local([new File(['x'], 'pack.rar')], 'files')]);
    expect(await screen.findByRole('button', { name: 'pack.rar' })).toBeInTheDocument();
  });
});
