import { useEffect } from 'react';
import { describe, it, expect, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import { ArticleDraftsProvider } from './ArticleDraftsProvider';
import {
  useArticleDraftEditor,
  useArticleDraftsList,
  type ArticleDraftsActions
} from './ArticleDraftsContext';

const listRenders = vi.fn();
const childRenders = vi.fn();
let actionsRef: ArticleDraftsActions;

function ListConsumer() {
  const { items, actions } = useArticleDraftsList();
  listRenders();
  useEffect(() => {
    actionsRef = actions;
  }, [actions]);
  return <div data-testid='list'>{items.map((i) => i.heading).join('|')}</div>;
}

function Editor() {
  const { form, setField, bodyRef } = useArticleDraftEditor();
  const { actions } = useArticleDraftsList();
  return (
    <div>
      <textarea
        data-testid='body'
        ref={bodyRef}
        value={form?.body ?? ''}
        onChange={(e) => setField('body', e.target.value)}
      />
      <button onClick={() => actions.insertSnippet('![a](ta:page/1)')}>insert</button>
    </div>
  );
}

/** Context を読まない子。打鍵で再レンダーされてはいけない */
function PlainChild() {
  childRenders();
  return <span>plain</span>;
}

function setup() {
  listRenders.mockClear();
  childRenders.mockClear();
  render(
    <ArticleDraftsProvider>
      <PlainChild />
      <ListConsumer />
      <Editor />
    </ArticleDraftsProvider>
  );
  act(() => {
    actionsRef.add();
  });
}

const type = (value: string) =>
  act(() => {
    const key = actionsRef.getDrafts()[0].key;
    actionsRef.edit(key, { body: value });
  });

describe('ArticleDraftsProvider', () => {
  it('見出しが変わらない打鍵では一覧の消費者も children も再レンダーしない', () => {
    setup();
    type('あ'.repeat(45));
    listRenders.mockClear();
    childRenders.mockClear();
    type('あ'.repeat(46));
    type('あ'.repeat(47));
    expect(listRenders).not.toHaveBeenCalled();
    expect(childRenders).not.toHaveBeenCalled();
  });

  it('見出しが変わる打鍵では一覧が更新される', () => {
    setup();
    type('ab');
    expect(screen.getByTestId('list').textContent).toBe('ab');
  });

  it('getDrafts() は打鍵直後の最新を返す', () => {
    setup();
    type('最新');
    expect(actionsRef.getDrafts()[0].form?.body).toBe('最新');
  });

  it('insertSnippet はキャレット位置へ入る', async () => {
    setup();
    type('前後');
    const ta = screen.getByTestId('body') as HTMLTextAreaElement;
    ta.setSelectionRange(1, 1);
    await act(async () => {
      screen.getByText('insert').click();
      await Promise.resolve();
    });
    expect(ta.value).toBe('前\n\n![a](ta:page/1)\n\n後');
    expect(ta.selectionStart).toBe('前\n\n![a](ta:page/1)'.length);
  });

  it('restored は初回だけ効く（再レンダーで渡し直しても入れ替わらない）', () => {
    const state = (key: string) => ({
      drafts: [
        {
          key,
          articleId: null,
          origin: 'manual' as const,
          collectedId: null,
          form: null,
          initial: null,
          target: 'child' as const,
          summary: { kind: 'article' as const, label: key },
          removed: false
        }
      ],
      activeKey: null
    });
    const { rerender } = render(
      <ArticleDraftsProvider restored={state('first')}>
        <ListConsumer />
      </ArticleDraftsProvider>
    );
    rerender(
      <ArticleDraftsProvider restored={state('second')}>
        <ListConsumer />
      </ArticleDraftsProvider>
    );
    expect(screen.getByTestId('list').textContent).toBe('first');
  });

  it('持ち越された下書きの key と重ならない key で追加する', () => {
    // 持ち越し先のカウンタは 0 から始まるので、避けないと前のページの draft-1 と同じ key になる
    const carried = {
      drafts: [
        {
          key: 'draft-1',
          articleId: null,
          origin: 'manual' as const,
          collectedId: null,
          form: null,
          initial: null,
          target: 'child' as const,
          summary: { kind: 'article' as const, label: '持ち越し' },
          removed: false
        }
      ],
      activeKey: null
    };
    render(
      <ArticleDraftsProvider restored={carried}>
        <ListConsumer />
      </ArticleDraftsProvider>
    );
    let added = '';
    act(() => {
      added = actionsRef.add();
    });
    expect(added).not.toBe('draft-1');
    expect(actionsRef.getDrafts().map((d) => d.key)).toEqual(['draft-1', added]);
  });
});
