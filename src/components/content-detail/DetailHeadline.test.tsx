import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const mockNavigate = vi.fn();
vi.mock('react-router-dom', () => ({
  useNavigate: () => mockNavigate
}));

import { DetailHeadline } from './DetailHeadline';
import { createMockContentDetail } from '../../test-utils/mockContentDetail';
import type { ContentDetail } from '../../types/ui';

function renderHeadline(
  over: Partial<ContentDetail> = {},
  onEdit?: () => void,
  onShowComicInfo?: () => void,
  onChangeKind?: () => void
) {
  const content = createMockContentDetail({
    id: 1,
    title: '冒険者の物語 Vol.1',
    contentTypeId: 'manga',
    contentTypeName: '漫画',
    maturityRatingLabel: '全年齢',
    publisherName: '星空工房',
    publisherId: 5,
    releaseDate: '2024-03-08T00:00:00.000Z',
    volNumber: 1,
    accessedAt: '2026-08-22T00:00:00.000Z',
    score: 80,
    ...over
  });
  return render(
    <DetailHeadline
      content={content}
      onEdit={onEdit}
      onShowComicInfo={onShowComicInfo}
      onChangeKind={onChangeKind}
    />
  );
}

describe('DetailHeadline', () => {
  beforeEach(() => {
    mockNavigate.mockClear();
  });

  it('作品名を h1 で出す（詳細ページの display はここだけ）', () => {
    renderHeadline();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('冒険者の物語 Vol.1');
  });

  it('種別と年齢区分をチップで出す', () => {
    renderHeadline();
    expect(screen.getByText('漫画')).toBeInTheDocument();
    expect(screen.getByText('全年齢')).toBeInTheDocument();
  });

  describe('名前の下の1行', () => {
    it('レーベル · 発売日 · 巻数 の順に並ぶ', () => {
      renderHeadline({ platformType: 'purchase' });
      expect(screen.getByText('星空工房')).toBeInTheDocument();
      expect(screen.getByText('発売日 2024/03/08')).toBeInTheDocument();
      expect(screen.getByText('第1巻')).toBeInTheDocument();
    });

    describe('世に出た日時', () => {
      afterEach(() => vi.unstubAllEnvs());

      it('日時があれば端末の TZ で、値が持つ秒まで出す', () => {
        vi.stubEnv('TZ', 'Asia/Tokyo');
        renderHeadline({
          platformType: 'social_media',
          releaseDate: '2023-10-17T00:00:00.000Z',
          releasedAt: '2023-10-17T14:52:41.000Z'
        });
        expect(screen.getByText('投稿日 2023/10/17 23:52:41')).toBeInTheDocument();
      });

      // 日付だけの値は暦の日付。端末の TZ で読むと西の端末で前日になる
      it('日時が無ければ日付だけ。西の端末でも同じ日付', () => {
        vi.stubEnv('TZ', 'America/Los_Angeles');
        renderHeadline({ platformType: 'purchase', releasedAt: null });
        expect(screen.getByText('発売日 2024/03/08')).toBeInTheDocument();
      });
    });

    // 投稿サイトの作品には発売という概念が無い。日付の呼び名を作品の種別で変える
    it('日付には種別の呼び名を添える（SNS は投稿日、種別が無ければ中立語）', () => {
      const { unmount } = renderHeadline({ platformType: 'social_media' });
      expect(screen.getByText('投稿日 2024/03/08')).toBeInTheDocument();
      unmount();
      renderHeadline({ platformType: 'other' });
      expect(screen.getByText('リリース日 2024/03/08')).toBeInTheDocument();
    });

    it('レーベルは押すとその一覧へ飛ぶ', async () => {
      renderHeadline();
      await userEvent.click(screen.getByRole('button', { name: '星空工房' }));
      expect(mockNavigate).toHaveBeenCalledWith('/publishers/5');
    });

    it('publisherId が無ければ押せない', () => {
      renderHeadline({ publisherId: null });
      expect(screen.queryByRole('button', { name: '星空工房' })).not.toBeInTheDocument();
      expect(screen.getByText('星空工房')).toBeInTheDocument();
    });

    // volNumber は Float?（1.5 巻がありうる）ので整数へ丸めない
    it('小数の巻数をそのまま出す', () => {
      renderHeadline({ volNumber: 1.5 });
      expect(screen.getByText('第1.5巻')).toBeInTheDocument();
    });

    // レーベルを持たないプラットフォームでは著者名がその位置に来る
    it('レーベルが無ければ著者名を先頭に置く', () => {
      renderHeadline({ publisherName: '', publisherId: null, authorName: '東雲いつき' });
      expect(screen.getByText('東雲いつき')).toBeInTheDocument();
    });

    // 作者から買った作品はサークルの代わりに購入の作者が先頭に来て、作者のページへ飛べる
    it('作者から買った作品は購入の作者を先頭に置き、押すと作者のページへ飛ぶ', async () => {
      renderHeadline({
        publisherName: '',
        publisherId: null,
        purchaseAuthorName: '東雲いつき',
        purchaseAuthorId: 9
      });
      await userEvent.click(screen.getByRole('button', { name: '東雲いつき' }));
      expect(mockNavigate).toHaveBeenCalledWith('/creators/9');
    });

    it('無い項目は詰める（区切りだけ残さない）', () => {
      renderHeadline({ publisherName: '', publisherId: null, releaseDate: null, volNumber: null });
      expect(screen.queryByText('·')).not.toBeInTheDocument();
    });
  });

  // ビューアーを開いた時だけでなくメタデータ編集でも更新されるので「最後に読んだ」とは書かない
  it('最終アクセスを右上に出す', () => {
    renderHeadline();
    expect(screen.getByText('最終アクセス 2026/08/22')).toBeInTheDocument();
  });

  it('一度も触っていなければ最終アクセスを出さない', () => {
    renderHeadline({ accessedAt: null });
    expect(screen.queryByText(/最終アクセス/)).not.toBeInTheDocument();
  });

  // 一覧カードには出ていたのに詳細に無かった（API は score を返している）
  it('評価があれば星と数値を出す', () => {
    renderHeadline();
    expect(screen.getByTestId('detail-score')).toHaveTextContent('80.0');
  });

  it('評価が無ければ星ごと出さない', () => {
    renderHeadline({ score: null });
    expect(screen.queryByTestId('detail-score')).not.toBeInTheDocument();
  });

  describe('操作', () => {
    it('お気に入りはアイコンだけで置く', () => {
      renderHeadline();
      expect(screen.getByRole('button', { name: 'お気に入り' })).toBeInTheDocument();
    });

    // AppHeaderCenter は作品一覧ページ専用なので per-page のアクションを差せない。
    // DetailB がアプリバーに置いている ⋮ の代わりが見出しの右端
    it('編集できるならメニューから編集へ行ける', async () => {
      const onEdit = vi.fn();
      renderHeadline({}, onEdit);
      await userEvent.click(screen.getByRole('button', { name: 'この作品の操作' }));
      await userEvent.click(await screen.findByRole('menuitem', { name: '編集' }));
      expect(onEdit).toHaveBeenCalledOnce();
    });

    // 書き出しの対象（cbz を 1 つ持つ漫画 / CG 集）でだけ渡される。編集できない作品でも出る
    it('ComicInfo を表示できるならメニューから開ける', async () => {
      const onShowComicInfo = vi.fn();
      renderHeadline({}, undefined, onShowComicInfo);
      await userEvent.click(screen.getByRole('button', { name: 'この作品の操作' }));
      await userEvent.click(await screen.findByRole('menuitem', { name: 'ComicInfo.xml を表示' }));
      expect(onShowComicInfo).toHaveBeenCalledOnce();
      expect(screen.queryByRole('menuitem', { name: '編集' })).not.toBeInTheDocument();
    });

    it('onChangeKind があるときだけ「作品の種類を変える」が「編集」の直下に出る', async () => {
      const onChangeKind = vi.fn();
      renderHeadline({}, vi.fn(), vi.fn(), onChangeKind);
      await userEvent.click(screen.getByRole('button', { name: 'この作品の操作' }));
      const items = (await screen.findAllByRole('menuitem')).map((el) => el.textContent);
      expect(items).toEqual(['編集', '作品の種類を変える', 'ComicInfo.xml を表示']);
      await userEvent.click(screen.getByRole('menuitem', { name: '作品の種類を変える' }));
      expect(onChangeKind).toHaveBeenCalledOnce();
    });

    it('onChangeKind が無ければ「作品の種類を変える」は出ない', async () => {
      renderHeadline({}, vi.fn());
      await userEvent.click(screen.getByRole('button', { name: 'この作品の操作' }));
      await screen.findByRole('menuitem', { name: '編集' });
      expect(
        screen.queryByRole('menuitem', { name: '作品の種類を変える' })
      ).not.toBeInTheDocument();
    });

    it('編集も ComicInfo も無ければメニューごと出さない', () => {
      renderHeadline();
      expect(screen.queryByRole('button', { name: 'この作品の操作' })).not.toBeInTheDocument();
    });
  });
});
