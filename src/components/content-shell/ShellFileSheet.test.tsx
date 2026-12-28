import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ArticleDraftsProvider } from '../../contexts/ArticleDraftsProvider';
import type { InsertSection } from '../../utils/articleDrafts/insertSources';
import { ShellFileSheet } from './ShellFileSheet';

const sections: InsertSection[] = [
  { kind: 'local', slotKey: 'main', label: '本体', mode: 'pages', files: [] }
];

function setup(props: Partial<React.ComponentProps<typeof ShellFileSheet>> = {}) {
  render(
    <ArticleDraftsProvider>
      <ShellFileSheet open onOpenChange={vi.fn()} {...props}>
        <div>ファイルの中身</div>
      </ShellFileSheet>
    </ArticleDraftsProvider>
  );
}

describe('ShellFileSheet', () => {
  it('本体・差分のタブ: 見出しの行に取り込みの口を置き、中身は children', () => {
    setup({ importAction: <button type='button'>メタデータを取り込む</button> });
    expect(screen.getByRole('heading', { name: 'ファイル' })).toBeInTheDocument();
    expect(screen.getByText('ファイルの中身')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'メタデータを取り込む' })).toBeInTheDocument();
  });

  it('取り込みの口が無ければ何も出さない', () => {
    setup();
    expect(screen.queryByRole('button', { name: /取り込む/ })).toBeNull();
  });

  it('記事のタブ: 挿入元のシートになり、children と取り込みの口は出さない', () => {
    setup({
      articleSections: sections,
      importAction: <button type='button'>採録から取り込む</button>
    });
    expect(screen.getByRole('heading', { name: '画像・ファイルを挿入' })).toBeInTheDocument();
    expect(screen.queryByText('ファイルの中身')).toBeNull();
    expect(screen.queryByRole('button', { name: '採録から取り込む' })).toBeNull();
  });

  it('記事のタブで挿入元が空なら「差分を追加」を出し、押すと渡された処理を呼ぶ', async () => {
    const onAddVariant = vi.fn();
    setup({ articleSections: [], onAddVariant });
    await userEvent.click(screen.getByRole('button', { name: '差分を追加' }));
    expect(onAddVariant).toHaveBeenCalledTimes(1);
  });

  it('閉じていれば何も描かない', () => {
    setup({ open: false });
    expect(screen.queryByText('ファイルの中身')).toBeNull();
  });
});
