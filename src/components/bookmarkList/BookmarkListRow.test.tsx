import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { BookmarkListRow } from './BookmarkListRow';
import { buildBookmarkListEntries } from './bookmarkListEntry';
import {
  createMockBookmarkListDetail,
  createMockBookmarkListItem,
  createMockListContent
} from '../../test-utils/mockBookmarkListDetail';

function entryOf(overrides: Parameters<typeof createMockBookmarkListItem>[0] = {}, type = 'video') {
  const detail = createMockBookmarkListDetail({
    contents: [createMockListContent(1, type, '映画')],
    items: [createMockBookmarkListItem({ positionStart: 1000, comment: 'いい場面', ...overrides })]
  });
  return buildBookmarkListEntries(detail)[0];
}

const renderRow = (
  entry = entryOf(),
  props: { sortable?: boolean; selected?: boolean; readOnly?: boolean } = {}
) => {
  const onSelect = vi.fn();
  render(
    <ul>
      <BookmarkListRow
        entry={entry}
        selected={props.selected ?? false}
        sortable={props.sortable ?? true}
        readOnly={props.readOnly}
        onSelect={onSelect}
      />
    </ul>
  );
  return onSelect;
};

describe('BookmarkListRow', () => {
  it('作品名・位置・コメントを出し、押すと id で選択する', async () => {
    const onSelect = renderRow();
    expect(screen.getByText('映画')).toBeInTheDocument();
    expect(screen.getByText('0:01.00')).toBeInTheDocument();
    expect(screen.getByText('· いい場面')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: '映画 0:01.00 を選ぶ' }));
    expect(onSelect).toHaveBeenCalledWith(1);
  });

  it('選択中は aria-pressed と選択色', () => {
    renderRow(entryOf(), { selected: true });
    expect(screen.getByRole('button', { name: /を選ぶ/ })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('listitem')).toHaveAttribute('data-selected', 'true');
  });

  it('並べ替え不可のときは把手が無効', () => {
    renderRow(entryOf(), { sortable: false });
    expect(screen.getByRole('button', { name: 'ドラッグして並べ替え' })).toBeDisabled();
  });

  it('並べ替え可のときは把手が有効', () => {
    renderRow();
    expect(screen.getByRole('button', { name: 'ドラッグして並べ替え' })).toBeEnabled();
  });

  it('欠番は理由の文言で出し、サムネの代わりに破線の枠', () => {
    renderRow(entryOf({ unavailable: 'deleted' }));
    expect(screen.getByText('作品が削除されました')).toBeInTheDocument();
    expect(document.querySelector('img')).toBeNull();
  });

  it('表示できない作品の文言', () => {
    renderRow(entryOf({ unavailable: 'hidden' }));
    expect(screen.getByText('表示できない作品です')).toBeInTheDocument();
  });

  it('曲単体は位置の文字が無く、印だけ', () => {
    renderRow(entryOf({ kind: 'file' }, 'audio'));
    expect(screen.getByRole('img', { name: '曲' })).toBeInTheDocument();
  });

  it('閲覧専用では把手を出さず、コメントは残る', () => {
    renderRow(entryOf(), { readOnly: true });
    expect(screen.queryByRole('button', { name: 'ドラッグして並べ替え' })).toBeNull();
    expect(screen.getByText('· いい場面')).toBeInTheDocument();
  });
});
