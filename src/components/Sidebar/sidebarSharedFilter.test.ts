import { describe, it, expect } from 'vitest';
import { filterSharedForSidebar } from './sidebarSharedFilter';
import { createMockBookmarkList } from '../../test-utils/mockBookmarkListDetail';

const mine = createMockBookmarkList({ id: 1 });
const theirs = createMockBookmarkList({ id: 2, isOwner: false, ownerName: 'mika' });

describe('filterSharedForSidebar', () => {
  it('未取得（null）の間は自分の分だけ', () => {
    expect(filterSharedForSidebar([mine, theirs], null)).toEqual([mine]);
  });
  it('オフなら自分の分だけ', () => {
    expect(filterSharedForSidebar([mine, theirs], false)).toEqual([mine]);
  });
  it('オンなら他人の分も出す（順序は保つ）', () => {
    expect(filterSharedForSidebar([theirs, mine], true)).toEqual([theirs, mine]);
  });
});
