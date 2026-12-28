import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';

vi.mock('../../services/api', () => ({
  api: { getCarryoverCandidates: vi.fn() }
}));

import { api, type CarryoverCandidate, type MasterData } from '../../services/api';
import { useTitleCarryoverWiring, type CarryoverFormBridge } from './useTitleCarryoverWiring';

const mockGet = vi.mocked(api.getCarryoverCandidates);

const masterData: MasterData = {
  contentTypes: [{ id: 'manga', name: 'マンガ' }],
  archiveTypes: [],
  archiveTypeAssignments: [],
  maturityRatings: [{ id: 'all', name: '全年齢' }],
  creatorTypes: [{ id: 'author', name: '作者' }],
  platforms: [{ id: '7', name: 'DMM', type: 'purchase' }],
  creatorsWithId: []
};

function candidate(): CarryoverCandidate {
  return {
    contentId: 1,
    title: 'ダンジョン飯 4巻',
    thumbnailUrl: null,
    score: 1,
    values: {
      creators: [{ id: 9, name: '九井諒子', roleId: 'author' }],
      tags: [{ id: 3, name: 'ファンタジー', primaryParentTitle: null }],
      seriesName: 'ダンジョン飯',
      publisher: { id: 5, name: 'KADOKAWA' },
      author: null,
      contentTypeId: 'manga',
      maturityRatingId: 'all',
      platform: { id: 7, type: 'purchase' }
    }
  };
}

function makeForm(): CarryoverFormBridge & {
  setPublisherName: ReturnType<typeof vi.fn>;
} {
  return {
    title: 'ダンジョン飯 5巻',
    contentTypeId: '',
    setContentTypeId: vi.fn(),
    maturityRatingId: '',
    setMaturityRatingId: vi.fn(),
    platformId: '',
    setPlatformId: vi.fn(),
    creators: [],
    setCreators: vi.fn(),
    tags: [],
    setTags: vi.fn(),
    seriesName: '',
    setSeriesName: vi.fn(),
    publisherName: '',
    selectPublisher: vi.fn(),
    // 契約には無いが、誤って呼ばれていないことを確かめるために生やす
    setPublisherName: vi.fn()
  };
}

function renderWiring(form: CarryoverFormBridge) {
  return renderHook(() =>
    useTitleCarryoverWiring({
      form,
      platformKind: 'purchase',
      masterData,
      compatibleContentTypes: [{ id: 'manga', name: 'マンガ' }]
    })
  );
}

beforeEach(() => {
  vi.useFakeTimers();
  mockGet.mockReset();
  mockGet.mockResolvedValue({ candidates: [candidate()] });
});

afterEach(() => {
  vi.useRealTimers();
});

describe('useTitleCarryoverWiring', () => {
  it('出版社は selectPublisher で入れる（setPublisherName は使わない）', async () => {
    const form = makeForm();
    const { result } = renderWiring(form);

    await act(async () => {
      vi.advanceTimersByTime(300);
    });
    await act(async () => {
      result.current.listProps.onPick(candidate());
    });
    await act(async () => {
      const rows = result.current.dialogProps.rows;
      result.current.dialogProps.onConfirm(new Set(rows.map((r) => r.field)));
    });

    // 名前だけの setter を使うと id が null に落ち、同名別人へ化ける
    expect(form.selectPublisher).toHaveBeenCalledWith({ id: 5, name: 'KADOKAWA' });
    expect(form.setPublisherName).not.toHaveBeenCalled();
  });

  it('チェックした項目をまとめてフォームへ流す', async () => {
    const form = makeForm();
    const { result } = renderWiring(form);

    await act(async () => {
      vi.advanceTimersByTime(300);
    });
    await act(async () => {
      result.current.listProps.onPick(candidate());
    });
    await act(async () => {
      const rows = result.current.dialogProps.rows;
      result.current.dialogProps.onConfirm(new Set(rows.map((r) => r.field)));
    });

    expect(form.setCreators).toHaveBeenCalledWith([{ id: 9, name: '九井諒子', roleId: 'author' }]);
    expect(form.setTags).toHaveBeenCalledWith([
      { id: 3, name: 'ファンタジー', primaryParentTitle: null }
    ]);
    expect(form.setSeriesName).toHaveBeenCalledWith('ダンジョン飯');
    expect(form.setContentTypeId).toHaveBeenCalledWith('manga');
    expect(form.setMaturityRatingId).toHaveBeenCalledWith('all');
    expect(form.setPlatformId).toHaveBeenCalledWith(7);
  });

  it('反映するとモーダルは閉じるが、候補カードは残る', async () => {
    const form = makeForm();
    const { result } = renderWiring(form);

    await act(async () => {
      vi.advanceTimersByTime(300);
    });
    await act(async () => {
      result.current.listProps.onPick(candidate());
    });
    expect(result.current.dialogProps.candidate).not.toBeNull();

    await act(async () => {
      result.current.dialogProps.onConfirm(new Set(['tags']));
    });

    expect(result.current.dialogProps.candidate).toBeNull();
    expect(result.current.listProps.items).toHaveLength(1);
  });

  it('候補を閉じるとカードが消える', async () => {
    const form = makeForm();
    const { result } = renderWiring(form);

    await act(async () => {
      vi.advanceTimersByTime(300);
    });
    expect(result.current.listProps.items).toHaveLength(1);

    await act(async () => {
      result.current.listProps.onDismiss();
    });

    expect(result.current.listProps.items).toHaveLength(0);
  });

  describe('購入ページの作者', () => {
    const authorCandidate = (): CarryoverCandidate => {
      const base = candidate();
      return {
        ...base,
        values: { ...base.values, publisher: null, author: { id: 3, name: 'Mika' } }
      };
    };

    it('作者は selectPurchaseAuthor で入れる（selectPublisher は使わない）', async () => {
      mockGet.mockResolvedValue({ candidates: [authorCandidate()] });
      const form = {
        ...makeForm(),
        purchaseOwnerKind: 'publisher' as const,
        purchaseAuthorName: '',
        selectPurchaseAuthor: vi.fn()
      };
      const { result } = renderWiring(form);

      await act(async () => {
        vi.advanceTimersByTime(300);
      });
      await act(async () => {
        result.current.listProps.onPick(authorCandidate());
      });
      await act(async () => {
        const rows = result.current.dialogProps.rows;
        result.current.dialogProps.onConfirm(new Set(rows.map((r) => r.field)));
      });

      expect(form.selectPurchaseAuthor).toHaveBeenCalledWith({ id: 3, name: 'Mika' });
      expect(form.selectPublisher).not.toHaveBeenCalled();
    });

    it('今がサークルで値があれば、作者の行は既定 OFF で注記が付く', async () => {
      const form = {
        ...makeForm(),
        publisherName: 'ねこみみ工房',
        purchaseOwnerKind: 'publisher' as const,
        selectPurchaseAuthor: vi.fn()
      };
      const { result } = renderWiring(form);

      await act(async () => {
        result.current.listProps.onPick(authorCandidate());
      });

      const row = result.current.dialogProps.rows.find((r) => r.field === 'author');
      expect(row).toMatchObject({
        defaultChecked: false,
        note: '選ぶとパブリッシャー ねこみみ工房 を外して作者にします'
      });
    });
  });
});
