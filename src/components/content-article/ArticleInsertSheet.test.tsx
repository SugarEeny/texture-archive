import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect } from 'react';
import { ArticleDraftsProvider } from '../../contexts/ArticleDraftsProvider';
import { useArticleDraftEditor, useArticleDraftsList } from '../../contexts/ArticleDraftsContext';
import type { InsertSection } from '../../utils/articleDrafts/insertSources';
import { ArticleInsertSheet } from './ArticleInsertSheet';

const local = (names: string[]): InsertSection => ({
  kind: 'local',
  slotKey: 'main',
  label: '本体',
  mode: 'pages',
  files: names.map((n) => new File(['x'], n))
});

/** 下書きを 1 件作って選び、本文を見せる */
function Body() {
  const { form } = useArticleDraftEditor();
  const { actions } = useArticleDraftsList();
  useEffect(() => {
    actions.select(actions.add());
  }, [actions]);
  return <pre data-testid='body'>{form?.body ?? ''}</pre>;
}

function setup(open: boolean, sections: InsertSection[], onOpenChange = vi.fn()) {
  render(
    <ArticleDraftsProvider>
      <Body />
      <ArticleInsertSheet open={open} onOpenChange={onOpenChange} sections={sections} />
    </ArticleDraftsProvider>
  );
  return onOpenChange;
}

beforeEach(() => {
  vi.stubGlobal(
    'URL',
    Object.assign(URL, { createObjectURL: () => 'blob:x', revokeObjectURL: vi.fn() })
  );
});
afterEach(() => vi.unstubAllGlobals());

describe('ArticleInsertSheet', () => {
  it('閉じているときは何も描かない', () => {
    setup(false, [local(['a.png'])]);
    expect(screen.queryByText('画像・ファイルを挿入')).toBeNull();
  });

  it('開くと見出しと挿入元（手元のファイルがあれば未アップロードの注記）を出す', async () => {
    setup(true, [local(['a.png'])]);
    expect(screen.getByRole('heading', { name: '画像・ファイルを挿入' })).toBeInTheDocument();
    expect(screen.getByText('挿入元')).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'a.png' })).toBeInTheDocument();
    expect(screen.getByText(/アップロード前のファイルです/)).toBeInTheDocument();
  });

  it('1 枚挿したら本文に入り、シートを閉じる（onOpenChange(false)）', async () => {
    const onOpenChange = setup(true, [local(['a.png', 'b.png'])]);
    await act(async () => {});
    await userEvent.click(await screen.findByRole('button', { name: 'b.png' }));
    expect(screen.getByTestId('body').textContent).toBe('![b.png](ta:pending/main/f/b.png)');
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('記事が選ばれていなければ押しても挿さず、閉じない', async () => {
    const onOpenChange = vi.fn();
    render(
      <ArticleDraftsProvider>
        <ArticleInsertSheet open onOpenChange={onOpenChange} sections={[local(['a.png'])]} />
      </ArticleDraftsProvider>
    );
    const tile = await screen.findByRole('button', { name: 'a.png' });
    expect(tile).toBeDisabled();
    expect(screen.getByText('記事を選ぶと挿入できます')).toBeInTheDocument();
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it('空状態の「差分を追加」で処理を呼び、シートを閉じる', async () => {
    const onOpenChange = vi.fn();
    const onAddVariant = vi.fn();
    render(
      <ArticleDraftsProvider>
        <ArticleInsertSheet
          open
          onOpenChange={onOpenChange}
          sections={[]}
          onAddVariant={onAddVariant}
        />
      </ArticleDraftsProvider>
    );
    await userEvent.click(screen.getByRole('button', { name: '差分を追加' }));
    expect(onAddVariant).toHaveBeenCalledTimes(1);
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});
