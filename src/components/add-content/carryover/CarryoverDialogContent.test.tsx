import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { CarryoverCandidate } from '../../../services/api/carryoverApi';
import type { CarryoverRow } from '../../../utils/carryover/carryoverTypes';
import { CarryoverDialogContent } from './CarryoverDialogContent';

const CANDIDATE: CarryoverCandidate = {
  contentId: 1,
  title: 'ダンジョン飯 4巻',
  thumbnailUrl: null,
  score: 1,
  values: {
    creators: [],
    tags: [],
    seriesName: null,
    publisher: null,
    author: null,
    contentTypeId: 'manga',
    maturityRatingId: null,
    platform: null
  }
};

const ROWS: CarryoverRow[] = [
  {
    field: 'creators',
    label: 'クレジット',
    nextLabel: '九井諒子（作者）',
    currentLabel: '',
    defaultChecked: true
  },
  {
    field: 'tags',
    label: 'タグ',
    nextLabel: 'ファンタジー, 冒険',
    currentLabel: '',
    defaultChecked: true
  },
  {
    field: 'seriesName',
    label: 'シリーズ',
    nextLabel: 'ダンジョン飯',
    currentLabel: '既に入れたシリーズ',
    defaultChecked: false
  }
];

function renderContent(rows: CarryoverRow[] = ROWS) {
  const onCancel = vi.fn();
  const onConfirm = vi.fn();
  render(
    <CarryoverDialogContent
      candidate={CANDIDATE}
      rows={rows}
      onCancel={onCancel}
      onConfirm={onConfirm}
    />
  );
  return { onCancel, onConfirm };
}

describe('CarryoverDialogContent', () => {
  // 既にユーザーが入力した欄を勝手に上書きしないための既定
  it('現在値が空の行だけ初期チェックを入れる', () => {
    renderContent();

    expect(screen.getByRole('checkbox', { name: 'クレジット' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'タグ' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'シリーズ' })).not.toBeChecked();
  });

  it('主ボタンでチェック済みの field を Set で返す', async () => {
    const user = userEvent.setup();
    const { onConfirm } = renderContent();

    await user.click(screen.getByRole('button', { name: '2項目を反映' }));

    expect(onConfirm).toHaveBeenCalledWith(new Set(['creators', 'tags']));
  });

  it('チェックを付け外しすると主ボタンの件数が追随する', async () => {
    const user = userEvent.setup();
    const { onConfirm } = renderContent();

    await user.click(screen.getByRole('checkbox', { name: 'タグ' }));
    expect(screen.getByRole('button', { name: '1項目を反映' })).toBeInTheDocument();

    await user.click(screen.getByRole('checkbox', { name: 'シリーズ' }));
    await user.click(screen.getByRole('button', { name: '2項目を反映' }));

    expect(onConfirm).toHaveBeenCalledWith(new Set(['creators', 'seriesName']));
  });

  // 0件で押せると「何も起きないボタン」になる
  it('チェックを全て外すと主ボタンを押せない', async () => {
    const user = userEvent.setup();
    renderContent();

    await user.click(screen.getByRole('checkbox', { name: 'クレジット' }));
    await user.click(screen.getByRole('checkbox', { name: 'タグ' }));

    expect(screen.getByRole('button', { name: '0項目を反映' })).toBeDisabled();
  });

  // 受け取れる欄が1つも無い候補（全部フォームに無い欄 / マスタ外）でも空のまま開いてしまう
  it('引き継げる行が無ければその旨を出し、主ボタンを押せない', () => {
    renderContent([]);

    expect(screen.getByText('引き継げる項目がありません')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '0項目を反映' })).toBeDisabled();
  });

  it('キャンセルでは反映しない', async () => {
    const user = userEvent.setup();
    const { onCancel, onConfirm } = renderContent();

    await user.click(screen.getByRole('button', { name: 'キャンセル' }));

    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  // 上書きされる値を見せないと、チェックを外す判断ができない（表示は MetadataScalarRow 任せ）
  it('引き継ぎ元のタイトルと、上書きされる現在値を見せる', () => {
    renderContent();

    expect(screen.getByText('「ダンジョン飯 4巻」から引き継ぐ')).toBeInTheDocument();
    expect(screen.getByText('既に入れたシリーズ')).toBeInTheDocument();
    expect(screen.getByText('ダンジョン飯')).toBeInTheDocument();
  });

  it('持ち主の入れ替えの注記を警告色で出す（チェックは既定 OFF のまま）', () => {
    renderContent([
      {
        field: 'author',
        label: '作者',
        nextLabel: 'Mika Aoyama',
        currentLabel: '',
        defaultChecked: false,
        note: '選ぶとサークル ねこみみ工房 を外して作者にします'
      }
    ]);

    expect(screen.getByRole('checkbox', { name: '作者' })).not.toBeChecked();
    const note = screen.getByText('選ぶとサークル ねこみみ工房 を外して作者にします');
    expect(note.className).toContain('text-warning');
  });
});
