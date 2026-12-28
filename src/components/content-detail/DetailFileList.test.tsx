import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DetailFileList } from './DetailFileList';
import type { ContentDetailFile, ContentDetailProgress } from '../../types/ui';

// list 版 Virtuoso は jsdom で高さを測れず 0 件しか描かないため、素のリストにモックする
// （最小形。viewer/list/ViewerThumbnailGrid.test.tsx と同じ作法）
vi.mock('react-virtuoso', () => ({
  Virtuoso: ({
    data,
    itemContent
  }: {
    data: unknown[];
    itemContent: (i: number, item: unknown) => React.ReactNode;
  }) => (
    <div data-testid='virtuoso'>
      {data.map((item, i) => (
        <div key={i}>{itemContent(i, item)}</div>
      ))}
    </div>
  )
}));

vi.mock('../../hooks/useArchiveEntry', () => ({
  useArchiveEntry: vi.fn(() => ({
    entries: [
      { name: 'page001.jpg', size: 1024 },
      { name: 'page002.jpg', size: 2048 }
    ],
    isLoading: false,
    error: false
  }))
}));

const file = (over: Partial<ContentDetailFile> & { fileIndex: number }): ContentDetailFile => ({
  fileName: `file${over.fileIndex}.jpg`,
  length: null,
  fileSize: null,
  ...over
});

function renderList(over: {
  files?: ContentDetailFile[];
  progress?: ContentDetailProgress[];
  contentTypeId?: string;
}) {
  return render(
    <DetailFileList
      contentId={1}
      files={over.files as ContentDetailFile[]}
      progress={over.progress as ContentDetailProgress[]}
      contentTypeId={over.contentTypeId ?? 'manga'}
    />
  );
}

describe('DetailFileList — 音声のトラック名', () => {
  it('メタデータの曲名があればファイル名より優先し、実ファイル名は title 属性に残す', () => {
    renderList({
      files: [file({ fileIndex: 0, fileName: 'track01.mp3', trackTitle: '春の歌' })],
      contentTypeId: 'audio'
    });
    const label = screen.getByText('春の歌');
    expect(label).toBeInTheDocument();
    expect(label).toHaveAttribute('title', 'track01.mp3');
  });

  it('音声でメタデータが無ければ拡張子を除いたファイル名を出す', () => {
    renderList({
      files: [file({ fileIndex: 0, fileName: 'track01.mp3' })],
      contentTypeId: 'audio'
    });
    expect(screen.getByText('track01')).toBeInTheDocument();
  });
});

describe('DetailFileList', () => {
  // カードの縁も「ファイルリスト」という見出しも持たない（§7.7.2）。
  // 見出しはタブのラベルが既に同じことを言っている
  it('カードでも見出しでも囲わない', () => {
    const { container } = renderList({
      files: [file({ fileIndex: 0, fileName: 'a.jpg' })]
    });
    expect(screen.queryByText('ファイルリスト')).not.toBeInTheDocument();
    expect(container.querySelector('.bg-card')).toBeNull();
  });

  it('ファイルが無ければ次の一手つきの空状態を出す', () => {
    renderList({ files: [] });
    expect(screen.getByText('ファイルがありません')).toBeInTheDocument();
  });

  it('ファイル一覧が表示される', () => {
    renderList({
      files: [file({ fileIndex: 0, fileName: 'a.jpg' }), file({ fileIndex: 1, fileName: 'b.jpg' })]
    });
    expect(screen.getByText('a.jpg')).toBeInTheDocument();
    expect(screen.getByText('b.jpg')).toBeInTheDocument();
  });

  it('fileIndex+1 が No. カラムに表示される', () => {
    renderList({ files: [file({ fileIndex: 0 }), file({ fileIndex: 11 })] });
    expect(screen.getByText('01')).toBeInTheDocument();
    expect(screen.getByText('12')).toBeInTheDocument();
  });

  it('動画の長さが mm:ss でフォーマットされる', () => {
    renderList({ files: [file({ fileIndex: 0, length: 125000 })], contentTypeId: 'video' });
    expect(screen.getByText('2:05')).toBeInTheDocument();
  });

  it('漫画では長さ（ページ数）が表示されない', () => {
    renderList({ files: [file({ fileIndex: 0, length: 120 })] });
    expect(screen.queryByText('0:00')).not.toBeInTheDocument();
    expect(screen.queryByText('120')).not.toBeInTheDocument();
  });

  it('ファイルが空の場合にメッセージが表示される', () => {
    renderList({ files: [] });
    expect(screen.getByText('ファイルがありません')).toBeInTheDocument();
  });

  it('files が undefined でもクラッシュせずメッセージが表示される', () => {
    renderList({});
    expect(screen.getByText('ファイルがありません')).toBeInTheDocument();
  });

  it('progress が undefined でもクラッシュしない', () => {
    renderList({ files: [file({ fileIndex: 0, fileName: 'a.jpg' })] });
    expect(screen.getByText('a.jpg')).toBeInTheDocument();
  });
});

// 進捗は「2行目の全幅バー」をやめ、行の高さを変えない下端の帯にした（§7.7-2 行高固定）
describe('DetailFileList — 進捗の帯', () => {
  const withProgress = (p: Partial<ContentDetailProgress>) =>
    renderList({
      files: [file({ fileIndex: 0, fileName: 'a.mp4', length: 1000 })],
      progress: [{ fileIndex: 0, position: 0, isFinished: false, ...p } as ContentDetailProgress],
      contentTypeId: 'video'
    });

  it('完了なら 100% まで伸びる', () => {
    withProgress({ isFinished: true });
    expect(screen.getByTestId('file-row-progress')).toHaveStyle({ width: '100%' });
  });

  it('進行中は位置に応じた幅になる', () => {
    withProgress({ position: 250 });
    expect(screen.getByTestId('file-row-progress')).toHaveStyle({ width: '25%' });
  });

  // 完了 = foreground / 進行中 = アクセント（§1.3）。色数を増やさない
  it('完了と進行中で色が分かれる', () => {
    const { unmount } = withProgress({ isFinished: true });
    expect(screen.getByTestId('file-row-progress').className).toContain('bg-foreground');
    unmount();
    withProgress({ position: 250 });
    expect(screen.getByTestId('file-row-progress').className).toContain('bg-primary');
  });

  it('進捗が無ければ帯を出さない', () => {
    renderList({ files: [file({ fileIndex: 0 })] });
    expect(screen.queryByTestId('file-row-progress')).not.toBeInTheDocument();
  });
});

// 旧実装は cbz の中身を親リストへ展開しており、248ファイル × 各128エントリで
// DOM が約29万要素になっていた（§7.7-3「階層は展開せずドリルダウン」）
describe('DetailFileList — アーカイブのドリルダウン', () => {
  const archive = file({ fileIndex: 0, fileName: 'chapter01.cbz' });

  it('アーカイブの中身を親リストへ展開しない', () => {
    renderList({ files: [archive] });
    expect(screen.queryByText('page001.jpg')).not.toBeInTheDocument();
  });

  it('アーカイブ行を押すと中身のパネルが開く', async () => {
    renderList({ files: [archive] });
    await userEvent.click(screen.getByText('chapter01.cbz'));
    expect(screen.getByText('page001.jpg')).toBeInTheDocument();
    expect(screen.getByText('page002.jpg')).toBeInTheDocument();
  });

  it('パネルから一覧へ戻れる', async () => {
    renderList({ files: [archive] });
    await userEvent.click(screen.getByText('chapter01.cbz'));
    await userEvent.click(screen.getByText('ファイル一覧へ'));
    expect(screen.getByText('chapter01.cbz')).toBeInTheDocument();
    expect(screen.queryByText('page001.jpg')).not.toBeInTheDocument();
  });

  it('アーカイブでないファイルにはドリルダウンの導線を出さない', () => {
    renderList({ files: [file({ fileIndex: 0, fileName: 'cover.jpg' })] });
    expect(
      screen.queryByRole('button', { name: 'cover.jpg の中身を見る' })
    ).not.toBeInTheDocument();
  });

  it('アーカイブには中身を見る導線が付く', () => {
    renderList({ files: [archive] });
    expect(screen.getByRole('button', { name: 'chapter01.cbz の中身を見る' })).toBeInTheDocument();
  });

  // 読了位置を行の間のマーカーで示すと、その行だけ背が伸びて fixedItemHeight が使えない
  it('読了位置は見出しが数で伝える', async () => {
    renderList({
      files: [archive],
      progress: [{ fileIndex: 0, position: 1, isFinished: false } as ContentDetailProgress]
    });
    await userEvent.click(screen.getByText('chapter01.cbz'));
    expect(screen.getByText(/2 ページ中 1 ページまで読了/)).toBeInTheDocument();
  });
});

describe('DetailFileList — 絞り込みと並べ替え', () => {
  const files = [
    file({ fileIndex: 0, fileName: 'vol10.cbz' }),
    file({ fileIndex: 1, fileName: 'vol2.cbz' }),
    file({ fileIndex: 2, fileName: 'extra.pdf' })
  ];

  it('打った文字で絞り込む', async () => {
    renderList({ files });
    await userEvent.type(screen.getByLabelText('ファイル名で絞り込み'), 'vol');
    expect(screen.getByText('vol10.cbz')).toBeInTheDocument();
    expect(screen.queryByText('extra.pdf')).not.toBeInTheDocument();
  });

  it('一致が無ければその旨を出す', async () => {
    renderList({ files });
    await userEvent.type(screen.getByLabelText('ファイル名で絞り込み'), 'zzz');
    expect(screen.getByText('一致するファイルがありません')).toBeInTheDocument();
  });

  it('名前順に並べ替えると数字を数として比べる（vol2 が vol10 より前）', async () => {
    renderList({ files });
    await userEvent.click(screen.getByRole('button', { name: /名前/ }));
    const names = screen.getAllByTestId(/^file-row-/).map((r) => r.textContent);
    expect(names[0]).toContain('extra.pdf');
    expect(names[1]).toContain('vol2.cbz');
    expect(names[2]).toContain('vol10.cbz');
  });

  it('同じ軸をもう一度押すと降順になる', async () => {
    renderList({ files });
    const btn = screen.getByRole('button', { name: /名前/ });
    await userEvent.click(btn);
    await userEvent.click(btn);
    const names = screen.getAllByTestId(/^file-row-/).map((r) => r.textContent);
    expect(names[0]).toContain('vol10.cbz');
  });

  it('絞り込み中は件数を出す', async () => {
    renderList({ files });
    await userEvent.type(screen.getByLabelText('ファイル名で絞り込み'), 'vol');
    expect(screen.getByText('2 / 3')).toBeInTheDocument();
  });

  // 以前は 420px 固定で、1ファイルの作品でも 420px の空白が残り、
  // 30ファイルの作品でも 420px しか見えなかった
  describe('DetailFileList — リストの高さ', () => {
    it('件数ぶんだけ伸ばし、上限までは下の境界線を持たない', () => {
      renderList({
        files: [
          file({ fileIndex: 0, fileName: 'a.jpg' }),
          file({ fileIndex: 1, fileName: 'b.jpg' })
        ]
      });
      const box = screen.getByTestId('file-list-box');
      expect(box).toHaveStyle({ height: '88px' });
      // 最後の行の罫線が下端になるので二重にしない
      expect([...box.classList]).not.toContain('border-b');
    });

    it('上限を超えたら頭打ちにして下の境界線を出す', () => {
      renderList({
        files: Array.from({ length: 40 }, (_, i) => file({ fileIndex: i, fileName: `f${i}.jpg` }))
      });
      const box = screen.getByTestId('file-list-box');
      expect(box).toHaveStyle({ height: '512px' });
      expect([...box.classList]).toContain('border-b');
    });

    it('絞り込んだ結果の件数で決める', () => {
      renderList({
        files: Array.from({ length: 40 }, (_, i) => file({ fileIndex: i, fileName: `f${i}.jpg` }))
      });
      expect(screen.getByTestId('file-list-box')).toHaveStyle({ height: '512px' });
    });
  });
});
