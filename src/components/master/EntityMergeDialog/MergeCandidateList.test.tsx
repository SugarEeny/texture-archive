import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MergeCandidateList } from './MergeCandidateList';
import { rankMergeCandidates, type MergeCandidateEntity } from '@/utils/entityMerge';

function entity(overrides: Partial<MergeCandidateEntity> & { id: number; name: string }) {
  return { usageCount: 0, aliases: [], ...overrides };
}

const YAMADA_ILLUST = entity({
  id: 1,
  name: '山田太郎',
  usageCount: 24,
  distinguishingText: 'イラストレーター'
});
const YAMADA_VOICE = entity({
  id: 2,
  name: '山田太郎',
  usageCount: 5,
  distinguishingText: '声優'
});
const TARO = entity({ id: 3, name: 'Taro Yamada', usageCount: 1, distinguishingText: null });

function rank(entities: MergeCandidateEntity[], query = '') {
  return rankMergeCandidates(entities, query, 99);
}

function renderList(overrides: Partial<Parameters<typeof MergeCandidateList>[0]> = {}) {
  const selectTarget = vi.fn();
  const setSearchText = vi.fn();
  render(
    <MergeCandidateList
      kind='creator'
      searchText=''
      setSearchText={setSearchText}
      rankedCandidates={rank([YAMADA_ILLUST, YAMADA_VOICE, TARO])}
      selectedToId={null}
      selectTarget={selectTarget}
      {...overrides}
    />
  );
  return { selectTarget, setSearchText };
}

describe('MergeCandidateList', () => {
  it('検索欄に placeholder「名前で検索」が出る', () => {
    renderList();
    expect(screen.getByPlaceholderText('名前で検索')).toBeInTheDocument();
  });

  it('検索欄の入力で setSearchText が呼ばれる', async () => {
    const { setSearchText } = renderList();
    await userEvent.type(screen.getByPlaceholderText('名前で検索'), '山');
    expect(setSearchText).toHaveBeenCalled();
  });

  // getByText の既定ノーマライザーは \s+ を1つの空白に畳むため、全角スペース区切りの
  // 判定は元の文字列のまま比較する（normalizer を素通しにする）
  const exact = { normalizer: (text: string) => text };

  it('区別用テキストと件数を2行目に表示する', () => {
    renderList();
    expect(screen.getByText('イラストレーター　24件', exact)).toBeInTheDocument();
    expect(screen.getByText('声優　5件', exact)).toBeInTheDocument();
  });

  it('区別用テキストが無ければ「-」を表示する', () => {
    renderList();
    expect(screen.getByText('-　1件', exact)).toBeInTheDocument();
  });

  it('同じ名前の候補を両方とも別行として表示する（同名別人）', () => {
    renderList();
    expect(screen.getAllByText('山田太郎')).toHaveLength(2);
  });

  it('選択中の行のラジオがチェックされている', () => {
    renderList({ selectedToId: YAMADA_VOICE.id });
    expect(screen.getByRole('radio', { name: '山田太郎', checked: true })).toBeInTheDocument();
  });

  it('行のラジオをクリックすると selectTarget が呼ばれる', async () => {
    const { selectTarget } = renderList();
    await userEvent.click(screen.getByRole('radio', { name: 'Taro Yamada' }));
    expect(selectTarget).toHaveBeenCalledWith(TARO.id);
  });

  it('候補が0件なら空状態の文言を出す', () => {
    renderList({ rankedCandidates: [] });
    expect(screen.getByText('該当する候補がありません')).toBeInTheDocument();
    expect(screen.queryByRole('radio')).not.toBeInTheDocument();
  });

  it('シリーズは頭文字アバターの角丸を弱める（rounded-sm）', () => {
    renderList({ kind: 'series' });
    // PeopleAvatar は iconPath 無しなので頭文字表示になる（先頭の「山」が2つ、「T」が1つ）
    const initials = screen.getAllByText(/^[山T]$/);
    expect(initials.length).toBeGreaterThan(0);
    expect(initials[0].className).toContain('rounded-sm');
  });

  it('iconPath を持つ候補は頭文字ではなく実アイコンの img を表示する', () => {
    const withIcon = entity({ id: 4, name: '田中一郎', iconPath: 'creators/4/icon.png' });
    renderList({ rankedCandidates: rank([withIcon]) });
    const img = screen.getByRole('img', { name: '田中一郎' });
    expect(img).toHaveAttribute('src', '/api/media/creators/4/icon?v=icon.png');
  });

  it('provisional の候補にだけ「仮登録」の印が出る', () => {
    renderList({
      kind: 'platform',
      rankedCandidates: rank([
        entity({ id: 10, name: '仮のサイト', provisional: true }),
        entity({ id: 11, name: '確認済みのサイト', provisional: false })
      ])
    });
    expect(screen.getAllByText('仮登録')).toHaveLength(1);
    expect(screen.getByRole('radio', { name: '仮のサイト' }).closest('label')).toHaveTextContent(
      '仮登録'
    );
  });

  it('provisional を持たない種別（クリエイター）には印が出ない', () => {
    renderList();
    expect(screen.queryByText('仮登録')).not.toBeInTheDocument();
  });
});
