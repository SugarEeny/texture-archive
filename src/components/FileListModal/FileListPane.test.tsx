import { forwardRef, useImperativeHandle } from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { FileListPane, type FileListPaneActions } from './FileListPane';
import { buildPickerRows } from './buildPickerRows';
import type { PickerArchiveRow, PickerSource } from './pickerTypes';

const scrollIntoView = vi.fn();
// jsdom は高さを測れず 0 件しか描かないため素のリストにする（DetailFileList.test.tsx と同じ作法）
vi.mock('react-virtuoso', () => ({
  Virtuoso: forwardRef(function V(
    {
      data,
      itemContent,
      context,
      components
    }: {
      data: unknown[];
      itemContent: (i: number, item: unknown, ctx: unknown) => React.ReactNode;
      context: unknown;
      components: { List: React.ComponentType<{ children: React.ReactNode }> };
    },
    ref
  ) {
    useImperativeHandle(ref, () => ({ scrollIntoView }));
    const List = components.List;
    return (
      <List>
        {data.map((item, i) => (
          <div key={i}>{itemContent(i, item, context)}</div>
        ))}
      </List>
    );
  })
}));
vi.mock('../../services/api', () => ({
  api: { getVideoFrameUrl: vi.fn(() => '/f'), getContentPageUrl: vi.fn(() => '/p') }
}));

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal('URL', { createObjectURL: vi.fn(() => 'blob:x'), revokeObjectURL: vi.fn() });
});

const file = (name: string) => new File(['x'], name);
const source = (o: Partial<PickerSource> = {}): PickerSource => ({
  slotId: 's',
  localFiles: [],
  zipContents: new Map(),
  ...o
});
const makeActions = (): FileListPaneActions => ({
  onSelect: vi.fn(),
  onEnter: vi.fn(),
  onExit: vi.fn(),
  onQuery: vi.fn(),
  onDoubleClick: vi.fn(),
  onRemove: vi.fn(),
  onKeyDown: vi.fn()
});

function setup(src: PickerSource, over: Partial<React.ComponentProps<typeof FileListPane>> = {}) {
  const actions = makeActions();
  const rows = buildPickerRows(src, null, '');
  const utils = render(
    <FileListPane
      rows={rows}
      container={null}
      query=''
      selectedKey={null}
      slotId='s'
      removable={false}
      actions={actions}
      {...over}
    />
  );
  return { actions, rows, ...utils };
}

describe('FileListPane', () => {
  it('行を並べ、絞り込み欄の入力を onQuery へ渡す', async () => {
    const { actions } = setup(source({ localFiles: [file('a.jpg'), file('b.jpg')] }));
    expect(screen.getAllByRole('option')).toHaveLength(2);
    await userEvent.type(screen.getByLabelText('ファイル名で絞り込み'), 'b');
    expect(actions.onQuery).toHaveBeenCalledWith('b');
  });

  it('行のクリックは onSelect(key)', async () => {
    const { actions, rows } = setup(source({ localFiles: [file('a.jpg')] }));
    await userEvent.click(screen.getByRole('option'));
    expect(actions.onSelect).toHaveBeenCalledWith(rows[0].key);
  });

  it('選択行だけ aria-selected', () => {
    const src = source({ localFiles: [file('a.jpg'), file('b.jpg')] });
    const rows = buildPickerRows(src, null, '');
    setup(src, { selectedKey: rows[1].key });
    const [a, b] = screen.getAllByRole('option');
    expect(a).toHaveAttribute('aria-selected', 'false');
    expect(b).toHaveAttribute('aria-selected', 'true');
  });

  it('current の行に「現在のサムネイル」・markLocalAsNew で「新規」', () => {
    const f = file('a.jpg');
    setup(source({ localFiles: [f] }), { current: { file: f }, markLocalAsNew: true });
    expect(screen.getByText('現在のサムネイル')).toBeInTheDocument();
    expect(screen.getByText('新規')).toBeInTheDocument();
  });

  it('previewUrls の URL を画像行のサムネに使う', () => {
    const f = new File(['x'], 'a.jpg');
    const previewUrls = new Map([[`s_a.jpg_${f.size}`, 'blob:known']]);
    setup(source({ localFiles: [f] }), { previewUrls });
    expect(document.querySelector('img')).toHaveAttribute('src', 'blob:known');
  });

  it('書庫の中: 「‹ 戻る / 書庫名 / 件数」の見出しを出し、戻るで onExit', async () => {
    const src = source({
      serverArchives: [
        {
          contentId: 1,
          fileName: 'book.cbz',
          entries: [
            { name: 'p1.jpg', size: 1, page: 1 },
            { name: 'p2.jpg', size: 1, page: 2 }
          ]
        }
      ]
    });
    const container = buildPickerRows(src, null, '')[0] as PickerArchiveRow;
    const { actions } = setup(src, {
      container,
      rows: buildPickerRows(src, container.key, '')
    });
    expect(screen.getByText('book.cbz')).toBeInTheDocument();
    expect(screen.getByText('2 件')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /戻る/ }));
    expect(actions.onExit).toHaveBeenCalled();
  });

  it('最上位には戻る見出しが無い', () => {
    setup(source({ localFiles: [file('a.jpg')] }));
    expect(screen.queryByRole('button', { name: /戻る/ })).not.toBeInTheDocument();
  });

  it('キー操作は onKeyDown へ（絞り込み欄からも届く）', async () => {
    const { actions } = setup(source({ localFiles: [file('a.jpg')] }));
    await userEvent.type(screen.getByLabelText('ファイル名で絞り込み'), '{ArrowDown}');
    expect(actions.onKeyDown).toHaveBeenCalled();
  });

  it('選択行が変わると scrollIntoView でその行へ寄せる', () => {
    const src = source({ localFiles: [file('a.jpg'), file('b.jpg')] });
    const rows = buildPickerRows(src, null, '');
    const { rerender, actions } = setup(src, { selectedKey: rows[0].key });
    scrollIntoView.mockClear();
    rerender(
      <FileListPane
        rows={rows}
        container={null}
        query=''
        selectedKey={rows[1].key}
        slotId='s'
        removable={false}
        actions={actions}
      />
    );
    expect(scrollIntoView).toHaveBeenCalledWith({ index: 1 });
  });

  it('空: 絞り込み中は「一致するファイルがありません」', () => {
    setup(source(), { query: 'zzz' });
    expect(screen.getByText('一致するファイルがありません')).toBeInTheDocument();
  });

  it('SP 用の注記「行をタップでプレビュー」は sm 以上で隠す', () => {
    setup(source({ localFiles: [file('a.jpg')] }));
    expect(screen.getByText('行をタップでプレビュー').className).toContain('sm:hidden');
  });
});
