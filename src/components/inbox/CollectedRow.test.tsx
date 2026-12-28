import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { CollectedRow } from './CollectedRow';
import type { CollectedFileKind } from '../../../server/helpers/inbox/files/collectedFilesSchema';
import type { CollectedItem } from '../../services/api/inboxApi';

// ローカル 2026-09-05 22:44（formatShortDateTime はローカル時刻で組む。formatters.test.ts と同じ作法）
const COLLECTED_AT = new Date(2026, 8, 5, 22, 44).toISOString();

const ITEM: CollectedItem = {
  id: 1,
  platformId: 3,
  platform: 'DLsite',
  platformProvisional: false,
  externalId: 'RJ243414',
  url: 'https://example.test/item/RJ243414',
  payload: { title: '魔女の旅', creators: [], tagNames: [] },
  missing: [],
  articleBodyLength: null,
  hasThumbnail: true,
  thumbnailUrl: '/api/inbox/collected/1/thumbnail',
  linkedContent: null,
  moduleVersion: 1,
  collectedAt: COLLECTED_AT,
  receivedAt: COLLECTED_AT,
  purchased: false,
  fileSetGroups: []
};

function renderRow(
  item: CollectedItem = ITEM,
  selected = false,
  over: Partial<React.ComponentProps<typeof CollectedRow>> = {}
) {
  const onSelect = vi.fn();
  const onToggle = vi.fn();
  render(
    <MemoryRouter>
      <CollectedRow
        item={item}
        selected={selected}
        onSelect={onSelect}
        onToggle={onToggle}
        {...over}
      />
    </MemoryRouter>
  );
  return { onSelect, onToggle, user: userEvent.setup() };
}

describe('CollectedRow', () => {
  it('題名・メタ（プラットフォーム・ID・日時の短い形）・サムネイルを出す', () => {
    renderRow();
    const row = screen.getByRole('option');
    expect(row).toHaveTextContent('魔女の旅');
    expect(row).toHaveTextContent('DLsite · RJ243414 · 09/05 22:44');
    expect(screen.getByRole('img')).toHaveAttribute('src', '/api/inbox/collected/1/thumbnail');
  });

  const completeOf = (kind: CollectedFileKind, setId: number, fileCount: number) => ({
    setId,
    kind,
    fileCount,
    totalBytes: 1024,
    completedAt: '2026-09-24T10:45:00.000Z',
    imported: null
  });

  it('作品ファイルのバッジ（完了）は CollectedStatusBadge より前に出す', () => {
    renderRow({
      ...ITEM,
      fileSetGroups: [{ kind: 'images', complete: completeOf('images', 1, 40), pending: null }]
    });
    expect(screen.getByLabelText('画像40')).toBeInTheDocument();
  });

  it('4 種そろった行は種類ごとのバッジを表示の順に 4 つ出し、行は @container になる', () => {
    renderRow({
      ...ITEM,
      fileSetGroups: [
        { kind: 'images', complete: completeOf('images', 1, 12), pending: null },
        { kind: 'video', complete: completeOf('video', 2, 1), pending: null },
        { kind: 'audio', complete: completeOf('audio', 3, 2), pending: null },
        { kind: 'other', complete: completeOf('other', 4, 1), pending: null }
      ]
    });
    expect(screen.getAllByTestId('file-badge').map((e) => e.getAttribute('aria-label'))).toEqual([
      '画像12',
      '動画1',
      '音声2',
      'その他1'
    ]);
    expect(screen.getByRole('option')).toHaveClass('@container');
  });

  it('取り込み済みだけの種類のバッジは出さない', () => {
    renderRow({
      ...ITEM,
      fileSetGroups: [
        {
          kind: 'images',
          complete: { ...completeOf('images', 1, 12), imported: { contentId: 1, at: 'T' } },
          pending: null
        },
        { kind: 'audio', complete: completeOf('audio', 3, 2), pending: null }
      ]
    });
    expect(screen.getAllByTestId('file-badge')).toHaveLength(1);
    expect(screen.getByLabelText('音声2')).toBeInTheDocument();
  });

  it('作品ファイルが受信中(active)ならバッジに「受信中」を出す', () => {
    renderRow({
      ...ITEM,
      fileSetGroups: [
        {
          kind: 'images',
          complete: null,
          pending: {
            setId: 2,
            kind: 'images',
            fileCount: 40,
            totalBytes: 1024,
            createdAt: '2026-09-24T10:45:00.000Z',
            active: true,
            stale: false
          }
        }
      ]
    });
    expect(screen.getByText('受信中')).toBeInTheDocument();
  });

  it('作品ファイルが無ければバッジを出さない', () => {
    renderRow();
    expect(screen.queryByText(/画像|本文|受信中|受信待ち|放置/)).not.toBeInTheDocument();
  });

  it('仮登録のプラットフォームなら「仮登録」の印を出し、確認済みなら出さない', () => {
    renderRow({ ...ITEM, platformProvisional: true });
    expect(screen.getByText('仮登録')).toBeInTheDocument();
  });

  it('確認済みのプラットフォームに「仮登録」は出ない', () => {
    renderRow();
    expect(screen.queryByText('仮登録')).not.toBeInTheDocument();
  });

  it('紐付け済みの pill は作品へのリンク', () => {
    renderRow({ ...ITEM, linkedContent: { id: 9, title: '既存の作品', deletedAt: null } });
    expect(screen.getByRole('link', { name: '紐付け済み' })).toHaveAttribute('href', '/contents/9');
  });

  it('壊れている採録は警告の枠の pill を出す', () => {
    renderRow({ ...ITEM, missing: ['title'] });
    expect(screen.getByText('壊れている')).toHaveClass('border-warning');
  });

  it('紐付け済みかつ壊れているなら両方の pill を出す', () => {
    renderRow({
      ...ITEM,
      missing: ['title'],
      linkedContent: { id: 9, title: '既存の作品', deletedAt: null }
    });
    expect(screen.getByRole('link', { name: '紐付け済み' })).toBeInTheDocument();
    expect(screen.getByText('壊れている')).toBeInTheDocument();
  });

  it('未紐付け（missing も linkedContent も無い）は pill を出さない', () => {
    renderRow();
    expect(screen.queryByText('紐付け済み')).not.toBeInTheDocument();
    expect(screen.queryByText('壊れている')).not.toBeInTheDocument();
  });

  it('クリックで onSelect(item) を呼ぶ', async () => {
    const { onSelect, user } = renderRow(ITEM, false);
    await user.click(screen.getByRole('option'));
    expect(onSelect).toHaveBeenCalledWith(ITEM);
  });

  it('selected=true では面 bg-primary-soft + 題名が primary になる', () => {
    renderRow(ITEM, true);
    const row = screen.getByRole('option');
    expect(row).toHaveClass('bg-primary-soft');
    expect(row).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText('魔女の旅')).toHaveClass('text-primary');
  });

  it('selectionActive=false（既定）ではチェックボックスを出さない', () => {
    renderRow();
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
  });

  it('selectionActive=true でチェックボックスを出す', () => {
    renderRow(ITEM, false, { selectionActive: true });
    expect(screen.getByRole('checkbox')).toBeInTheDocument();
  });

  it('checked=true ならチェック状態で描く', () => {
    renderRow(ITEM, false, { selectionActive: true, checked: true });
    expect(screen.getByRole('checkbox')).toBeChecked();
  });

  it('チェックボックスのクリックは onToggle(item) を呼び、onSelect は呼ばない（行への伝播を止める）', async () => {
    const { onSelect, onToggle, user } = renderRow(ITEM, false, { selectionActive: true });
    await user.click(screen.getByRole('checkbox'));
    expect(onToggle).toHaveBeenCalledWith(ITEM);
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('showChevron 既定 false では › を出さない', () => {
    renderRow();
    expect(document.querySelector('svg.lucide-chevron-right')).not.toBeInTheDocument();
  });

  it('showChevron=true で末尾に › を出す（aria-hidden）', () => {
    renderRow(ITEM, false, { showChevron: true });
    const chevron = document.querySelector('svg.lucide-chevron-right');
    expect(chevron).toBeInTheDocument();
    expect(chevron).toHaveAttribute('aria-hidden', 'true');
    expect(chevron).toHaveClass('text-muted-foreground');
  });

  it('showChevron=true かつ selected=true では › が text-primary になる', () => {
    renderRow(ITEM, true, { showChevron: true });
    const chevron = document.querySelector('svg.lucide-chevron-right');
    expect(chevron).toHaveClass('text-primary');
  });

  it('選択中でもカレント行のクラス（bg-primary-soft）は増えない', () => {
    const { unmount } = render(
      <MemoryRouter>
        <CollectedRow item={ITEM} selected onSelect={vi.fn()} />
      </MemoryRouter>
    );
    const baseline = screen.getByRole('option').className;
    unmount();

    render(
      <MemoryRouter>
        <CollectedRow
          item={ITEM}
          selected
          onSelect={vi.fn()}
          selectionActive
          checked
          onToggle={vi.fn()}
        />
      </MemoryRouter>
    );
    expect(screen.getByRole('option').className).toBe(baseline);
  });
});
