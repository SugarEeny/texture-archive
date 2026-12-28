import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { EditRelationSection } from './EditRelationSection';
import { RelationFormSection } from './RelationFormSection';
import type { RelationDraftsApi } from '../../hooks/relations/useRelationDrafts';

vi.mock('./RelationFormSection', () => ({ RelationFormSection: vi.fn(() => null) }));

const drafts = {} as RelationDraftsApi;
const lastProps = () => vi.mocked(RelationFormSection).mock.calls.at(-1)![0];

describe('EditRelationSection', () => {
  it('本体: 本体とバリアントを自分自身として扱う', () => {
    render(
      <EditRelationSection
        drafts={drafts}
        content={{ id: 1, parentContent: null, variantGroup: [{ id: 1 }, { id: 2 }] }}
      />
    );
    expect(lastProps()).toMatchObject({ revertible: true, attachesToMain: false });
    expect([...new Set(lastProps().selfIds)]).toEqual([1, 2]);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('バリアント: 本体に付くことを知らせ、本体も除外する', () => {
    render(
      <EditRelationSection
        drafts={drafts}
        content={{ id: 2, parentContent: { id: 1, title: '本体' }, variantGroup: [] }}
      />
    );
    expect(lastProps().attachesToMain).toBe(true);
    expect(lastProps().selfIds).toEqual(expect.arrayContaining([1, 2]));
  });
});
