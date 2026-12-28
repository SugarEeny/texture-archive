import { describe, it, expect, vi } from 'vitest';
import { render, fireEvent, screen, waitFor } from '@testing-library/react';
import { ViewerSlide } from './ViewerSlide';

// エラーカード（ViewerPageError）が使う API だけ差し替える。getContentPageUrl 等は本物のまま
// （importOriginal 部分モック。丸ごと差し替えると他のテストが使う実装が消える）
vi.mock('../../services/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../services/api')>();
  return {
    ...actual,
    api: {
      ...actual.api,
      describePageLoadFailure: vi.fn().mockResolvedValue('画像が壊れています'),
      preflightDownload: vi.fn()
    }
  };
});

const BASE_PROPS = {
  contentId: 1,
  zoomMode: 'fit' as const,
  imageGap: 8,
  naturalSizes: new Map<number, { width: number; height: number }>(),
  modeScale: 1,
  alignClass: 'items-center',
  justifyClass: 'justify-center',
  marginAutoClass: '',
  imgRef: vi.fn()
};

describe('ViewerSlide', () => {
  describe('single ページ', () => {
    it('img を 1 枚だけ描画する', () => {
      const { getAllByRole } = render(
        <ViewerSlide {...BASE_PROPS} group={{ kind: 'single', page: 5 }} direction='rtl' />
      );
      const imgs = getAllByRole('img');
      expect(imgs).toHaveLength(1);
      expect(imgs[0].getAttribute('alt')).toBe('ページ 5');
    });
  });

  describe('見開きの倍率', () => {
    it('左右でサイズが違っても同じ倍率で描く（max-w-[50%] だと片方だけ縮んでいた）', () => {
      const sizes = new Map([
        [2, { width: 400, height: 600 }],
        [3, { width: 300, height: 600 }]
      ]);
      const { getAllByRole } = render(
        <ViewerSlide
          {...BASE_PROPS}
          naturalSizes={sizes}
          modeScale={0.5}
          group={{ kind: 'pair', right: 2, left: 3 }}
          direction='rtl'
        />
      );
      const imgs = getAllByRole('img') as HTMLImageElement[];
      // 原寸が違うので寸法は違うが、原寸に対する比は両方 0.5
      expect(imgs.map((i) => i.style.width)).toEqual(['150px', '200px']);
      expect(imgs.map((i) => i.style.height)).toEqual(['300px', '300px']);
    });
  });

  describe('pair ページ / rtl（右綴じ・デフォルト）', () => {
    it('左に大きいページ番号（group.left）、右に小さいページ番号（group.right）を描画する', () => {
      const { getAllByRole } = render(
        <ViewerSlide {...BASE_PROPS} group={{ kind: 'pair', right: 2, left: 3 }} direction='rtl' />
      );
      const imgs = getAllByRole('img');
      expect(imgs).toHaveLength(2);
      // DOM 先頭 = 左: group.left（後のページ）
      expect(imgs[0].getAttribute('alt')).toBe('ページ 3');
      // DOM 後 = 右: group.right（若いページ）
      expect(imgs[1].getAttribute('alt')).toBe('ページ 2');
    });
  });

  describe('pair ページ / ltr（左綴じ）', () => {
    it('左に小さいページ番号（group.right）、右に大きいページ番号（group.left）を描画する', () => {
      const { getAllByRole } = render(
        <ViewerSlide {...BASE_PROPS} group={{ kind: 'pair', right: 2, left: 3 }} direction='ltr' />
      );
      const imgs = getAllByRole('img');
      expect(imgs).toHaveLength(2);
      // DOM 先頭 = 左: group.right（若いページ）
      expect(imgs[0].getAttribute('alt')).toBe('ページ 2');
      // DOM 後 = 右: group.left（後のページ）
      expect(imgs[1].getAttribute('alt')).toBe('ページ 3');
    });
  });

  // 補間は img ごとに実測して当てるため、見開きでは左右それぞれに ref が付く必要がある
  describe('補間用の imgRef', () => {
    it('single では img 1 枚に ref を渡す', () => {
      const imgRef = vi.fn();
      render(
        <ViewerSlide
          {...BASE_PROPS}
          imgRef={imgRef}
          group={{ kind: 'single', page: 5 }}
          direction='rtl'
        />
      );
      const attached = imgRef.mock.calls.map(([el]) => el).filter(Boolean);
      expect(attached).toHaveLength(1);
    });

    it('pair では左右 2 枚それぞれに ref を渡す', () => {
      const imgRef = vi.fn();
      render(
        <ViewerSlide
          {...BASE_PROPS}
          imgRef={imgRef}
          group={{ kind: 'pair', right: 2, left: 3 }}
          direction='rtl'
        />
      );
      const attached = imgRef.mock.calls.map(([el]) => el).filter(Boolean);
      expect(attached).toHaveLength(2);
      // 同じ要素に二重に付いていない（要素ごとに独立して測る前提が崩れる）
      expect(new Set(attached).size).toBe(2);
    });
  });

  describe('画像の読み込み失敗', () => {
    it('img が onError になると ViewerPageError（見出し）を表示する', async () => {
      render(<ViewerSlide {...BASE_PROPS} group={{ kind: 'single', page: 5 }} direction='rtl' />);
      fireEvent.error(screen.getByAltText('ページ 5'));
      await waitFor(() => expect(screen.getByText('この画像は表示できません')).toBeInTheDocument());
    });
  });
});
