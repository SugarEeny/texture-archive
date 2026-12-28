import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { FilterContentListSection } from './FilterContentListSection';
import {
  resetContentListsStoreForTest,
  seedContentListsForTest
} from '../../../../utils/contentListsStore';
import { api } from '../../../../services/api';
import type { ContentListMeta, ContentListsResponse } from '../../../../services/api';

vi.mock('../../../../services/api', () => ({
  api: { getContentLists: vi.fn() }
}));

const mockApi = vi.mocked(api);

function meta(over: Partial<ContentListMeta> & { id: number }): ContentListMeta {
  return {
    name: `リスト${over.id}`,
    icon: 'list-filter',
    isShared: false,
    isSystem: false,
    isOwner: true,
    ownerName: 'me',
    itemCount: 0,
    ...over
  };
}

const RESPONSE: ContentListsResponse = {
  lists: [
    meta({ id: 1, name: 'お気に入り', isSystem: true }),
    meta({ id: 2, name: '積読' }),
    meta({ id: 3, name: '共有棚', isOwner: false, isShared: true, ownerName: 'other' })
  ],
  items: []
};

beforeEach(() => {
  vi.clearAllMocks();
  resetContentListsStoreForTest();
  mockApi.getContentLists.mockResolvedValue(RESPONSE);
  seedContentListsForTest(RESPONSE);
});

describe('FilterContentListSection', () => {
  it('自分のリストを並べる', () => {
    render(<FilterContentListSection value={null} onChange={vi.fn()} />);

    expect(screen.getByText('お気に入り')).toBeInTheDocument();
    expect(screen.getByText('積読')).toBeInTheDocument();
  });

  // 共有リストも絞り込み対象にできる（閲覧はできるため）。誰のものか分かるようにする
  it('他ユーザーの共有リストは作成者名を添えて出す', () => {
    render(<FilterContentListSection value={null} onChange={vi.fn()} />);
    expect(screen.getByText('共有棚（other）')).toBeInTheDocument();
  });

  it('クリックで選択する', () => {
    const onChange = vi.fn();
    render(<FilterContentListSection value={null} onChange={onChange} />);

    fireEvent.click(screen.getByText('積読'));

    expect(onChange).toHaveBeenCalledWith(2);
  });

  it('選択中のものを押すと解除する（単一選択）', () => {
    const onChange = vi.fn();
    render(<FilterContentListSection value={2} onChange={onChange} />);

    fireEvent.click(screen.getByText('積読'));

    expect(onChange).toHaveBeenCalledWith(null);
  });
});
