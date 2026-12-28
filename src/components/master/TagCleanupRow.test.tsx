import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { TagCleanupRow } from './TagCleanupRow';
import type { TagDetail } from '../../services/api';
import type { CleanupTarget } from '../../pages/MasterTagCleanupPage/tagCleanupPlan';

const fromTag: TagDetail = {
  id: 1,
  name: '佐藤太郎(制服)',
  categoryId: null,
  adult: false,
  primaryParentId: null,
  primaryParentTitle: null,
  parentIds: [],
  usageCount: 3,
  aliases: []
};

const targets: CleanupTarget[] = [
  { id: 2, name: '佐藤太郎' },
  { id: null, name: '制服' }
];

const options = [
  { id: 2, name: '佐藤太郎', primaryParentTitle: null },
  { id: 5, name: '私服', primaryParentTitle: null }
];

const onToggle = vi.fn();
const onChangeTargets = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
});

function renderRow(override: Partial<React.ComponentProps<typeof TagCleanupRow>> = {}) {
  render(
    <TagCleanupRow
      tag={fromTag}
      targets={targets}
      checked={false}
      options={options}
      onToggle={onToggle}
      onChangeTargets={onChangeTargets}
      {...override}
    />
  );
}

describe('TagCleanupRow', () => {
  it('元タグ名と分割先を表示する', () => {
    renderRow();
    expect(screen.getByText('佐藤太郎(制服)')).toBeInTheDocument();
    expect(screen.getByText('佐藤太郎')).toBeInTheDocument();
    expect(screen.getByText('制服')).toBeInTheDocument();
  });

  it('未存在の分割先には新規であることを示す', () => {
    renderRow();
    expect(screen.getByText('新規')).toBeInTheDocument();
  });

  // マスタのタグ一覧と同じく、行の件数はゴミ箱・バリアントを除いた作品数
  it('使用件数はゴミ箱を除いた作品数（contentCount）を表示する', () => {
    renderRow({ tag: { ...fromTag, usageCount: 3, contentCount: 2, trashedCount: 1 } });
    expect(screen.getByText('2件')).toBeInTheDocument();
    expect(screen.queryByText('3件')).not.toBeInTheDocument();
  });

  it('チェックボックスを押すと元タグの id で通知する', async () => {
    const user = userEvent.setup();
    renderRow();
    await user.click(screen.getByRole('checkbox', { name: '佐藤太郎(制服) を選択' }));
    expect(onToggle).toHaveBeenCalledWith(1);
  });

  it('分割先を外せる', async () => {
    const user = userEvent.setup();
    renderRow();
    await user.click(screen.getByRole('button', { name: '制服 を分割先から外す' }));
    expect(onChangeTargets).toHaveBeenCalledWith(1, [{ id: 2, name: '佐藤太郎' }]);
  });

  it('入力して Enter で未存在の分割先を足せる', async () => {
    const user = userEvent.setup();
    renderRow();
    await user.type(screen.getByRole('textbox', { name: '佐藤太郎(制服) の分割先を追加' }), '眼鏡');
    await user.keyboard('{Enter}');
    expect(onChangeTargets).toHaveBeenCalledWith(1, [...targets, { id: null, name: '眼鏡' }]);
  });

  it('既存タグと同じ名前を入力したら既存タグの id が入る（＝統合になる）', async () => {
    const user = userEvent.setup();
    renderRow();
    await user.type(screen.getByRole('textbox', { name: '佐藤太郎(制服) の分割先を追加' }), '私服');
    await user.keyboard('{Enter}');
    expect(onChangeTargets).toHaveBeenCalledWith(1, [...targets, { id: 5, name: '私服' }]);
  });

  it('入力すると既存タグの候補が出て、押すと分割先に入る', async () => {
    const user = userEvent.setup();
    renderRow();
    await user.type(screen.getByRole('textbox', { name: '佐藤太郎(制服) の分割先を追加' }), '私');
    await user.click(screen.getByRole('button', { name: '私服 を分割先に追加' }));
    expect(onChangeTargets).toHaveBeenCalledWith(1, [...targets, { id: 5, name: '私服' }]);
  });

  it('すでに分割先にあるタグは候補に出さない', async () => {
    const user = userEvent.setup();
    renderRow();
    await user.type(screen.getByRole('textbox', { name: '佐藤太郎(制服) の分割先を追加' }), '佐藤');
    expect(
      screen.queryByRole('button', { name: '佐藤太郎 を分割先に追加' })
    ).not.toBeInTheDocument();
  });

  it('分割先が空の行は選択できない', () => {
    renderRow({ targets: [] });
    expect(screen.getByRole('checkbox', { name: '佐藤太郎(制服) を選択' })).toBeDisabled();
  });
});
