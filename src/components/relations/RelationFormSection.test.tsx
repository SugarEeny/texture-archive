import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { RelationFormSection } from './RelationFormSection';
import { useRelationDrafts } from '../../hooks/relations/useRelationDrafts';
import { externalDto, ownedDto } from '../../hooks/relations/relationDraftFixtures';
import { api } from '../../services/api';
import { relationsApi } from '../../services/api/relationsApi';
import { createMockPurchaseContent } from '../../test-utils/mockContent';
import { useEffect } from 'react';
import type { ContentRelationDto } from '../../types/contentRelation';

vi.mock('../../services/api', () => ({ api: { getContents: vi.fn() } }));
vi.mock('../../services/api/relationsApi', () => ({
  relationsApi: { findUrlMatches: vi.fn() }
}));

beforeEach(() => {
  vi.mocked(api.getContents)
    .mockReset()
    .mockResolvedValue({
      items: [createMockPurchaseContent({ id: 10, title: '挿絵集' })],
      totalCount: 1,
      page: 1,
      pageSize: 20,
      totalPages: 1
    });
  vi.mocked(relationsApi.findUrlMatches).mockReset().mockResolvedValue([]);
});

function Harness({ initial, variant }: { initial?: ContentRelationDto[]; variant?: boolean }) {
  const drafts = useRelationDrafts();
  const { init } = drafts;
  useEffect(() => {
    if (initial) init(initial);
  }, [init, initial]);
  return (
    <>
      <RelationFormSection
        drafts={drafts}
        selfIds={[1]}
        revertible={!!initial}
        attachesToMain={variant}
      />
      <output data-testid='changes'>{JSON.stringify(drafts.changes ?? null)}</output>
    </>
  );
}

const both = [ownedDto, externalDto];
const rows = () => screen.queryAllByTestId('relation-row');
const changes = () => JSON.parse(screen.getByTestId('changes').textContent!);
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const type = (label: string, v: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value: v } });

function addExternal(title: string, url: string) {
  click('関連付けを追加');
  fireEvent.click(screen.getByRole('tab', { name: 'URL で登録（未所持）' }));
  type('題名', title);
  type('URL', url);
  click('追加');
}

describe('RelationFormSection', () => {
  it('追加した相手が行になり、まとめて結ぶ旨を添える', async () => {
    render(<Harness />);
    expect(screen.getByText('作品を保存するときに、まとめて結びます')).toBeInTheDocument();
    addExternal('第二話', 'https://example.com/2');
    await waitFor(() => expect(rows()).toHaveLength(1));
    expect(changes().add).toHaveLength(1);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('× で行を解除する', () => {
    render(<Harness initial={both} />);
    click('「挿絵集」の関連付けを解除');
    expect(rows()).toHaveLength(1);
    expect(changes()).toEqual({ remove: [1] });
  });

  it('鉛筆で種類とメモを編集する', async () => {
    render(<Harness initial={both} />);
    click('「挿絵集」の関連付けを編集');
    type('メモ（任意）', '差し替え');
    click('保存');
    await waitFor(() => expect(changes()).toEqual({ update: [{ id: 1, note: '差し替え' }] }));
  });

  it('置き換えの入口は未所持の行だけにある', () => {
    render(<Harness initial={both} />);
    const [owned, external] = rows();
    const label = /登録済みの作品に置き換える/;
    expect(within(owned!).queryByRole('button', { name: label })).not.toBeInTheDocument();
    fireEvent.click(within(external!).getByRole('button', { name: label }));
    expect(screen.getByRole('heading', { name: '登録済みの作品に置き換える' })).toBeInTheDocument();
  });

  it('結び済みの相手は選べない', async () => {
    render(<Harness initial={both} />);
    click('関連付けを追加');
    expect(await screen.findByRole('button', { name: /挿絵集.*関連付け済み/ })).toBeDisabled();
  });

  it('同じ URL の未所持は 2 回結べず、ダイアログに理由を出す', async () => {
    render(<Harness initial={both} />);
    addExternal('別名', 'http://www.example.com/2/');
    expect(await screen.findByRole('alert')).toHaveTextContent('この URL はすでに関連付けています');
    expect(rows()).toHaveLength(2);
  });

  it('編集画面では変更を元に戻せる', () => {
    render(<Harness initial={both} />);
    expect(screen.queryByRole('button', { name: '関連付けを元に戻す' })).not.toBeInTheDocument();
    click('「挿絵集」の関連付けを解除');
    click('関連付けを元に戻す');
    expect(rows()).toHaveLength(2);
  });

  it('バリアントを開いているときは本体に付くことを知らせる', () => {
    render(<Harness variant />);
    expect(screen.getByText('関連付けは本体の作品に付きます')).toBeInTheDocument();
  });
});
