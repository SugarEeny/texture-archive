import { describe, it, expect, vi, beforeEach } from 'vitest';
import { submitEditContent } from './submitEditContent';
import { CLIENT_ID_HEADER } from '../../types/serverEvents';
import { getClientId } from '../../utils/clientId';

vi.mock('./fetchPreviewBlob', () => ({
  fetchPreviewBlob: vi.fn().mockResolvedValue(null)
}));
vi.mock('../useContentsCache', () => ({
  invalidateCache: vi.fn()
}));

function makeFetch(ok = true, body: unknown = {}) {
  return vi.fn().mockResolvedValue({ ok, text: async () => '', json: async () => body });
}

describe('submitEditContent', () => {
  const enqueueUpload = vi.fn();
  const navigate = vi.fn();

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('PUT が成功すれば navigate が呼ばれる', async () => {
    vi.stubGlobal('fetch', makeFetch(true));
    await submitEditContent({
      contentId: 1,
      body: { title: 'テスト' },
      thumbnailFile: null,
      thumbnailPreview: '',
      deletedVariantIds: [],
      allNewFileSlots: [],
      contentTitle: 'テスト',
      contentTypeId: null,
      enqueueUpload,
      navigate
    });
    expect(navigate).toHaveBeenCalledWith('/contents/1');
  });

  it('PUT が失敗したら例外をスローする', async () => {
    vi.stubGlobal('fetch', makeFetch(false));
    await expect(
      submitEditContent({
        contentId: 1,
        body: {},
        thumbnailFile: null,
        thumbnailPreview: '',
        deletedVariantIds: [],
        allNewFileSlots: [],
        contentTitle: 'テスト',
        contentTypeId: null,
        enqueueUpload,
        navigate
      })
    ).rejects.toThrow('更新に失敗しました');
  });

  // サーバーの 400/409 の理由（作品形式のロック・アップロード中など）を
  // ErrorBanner まで届けるため、レスポンスの error をそのまま投げ直す
  it('サーバーが error を返したらそのメッセージで例外をスローする', async () => {
    vi.stubGlobal(
      'fetch',
      makeFetch(false, { error: 'アップロード済みのため、この作品形式には変更できません' })
    );
    await expect(
      submitEditContent({
        contentId: 1,
        body: {},
        thumbnailFile: null,
        thumbnailPreview: '',
        deletedVariantIds: [],
        allNewFileSlots: [],
        contentTitle: 'テスト',
        contentTypeId: null,
        enqueueUpload,
        navigate
      })
    ).rejects.toThrow('アップロード済みのため、この作品形式には変更できません');
  });

  it('JSON でないレスポンスでも既定メッセージにフォールバックする', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, text: async () => 'boom' }));
    await expect(
      submitEditContent({
        contentId: 1,
        body: {},
        thumbnailFile: null,
        thumbnailPreview: '',
        deletedVariantIds: [],
        allNewFileSlots: [],
        contentTitle: 'テスト',
        contentTypeId: null,
        enqueueUpload,
        navigate
      })
    ).rejects.toThrow('更新に失敗しました');
  });

  it('thumbnailFile がある場合はサムネ POST が呼ばれる', async () => {
    const { fetchPreviewBlob } = await import('./fetchPreviewBlob');
    const mockBlob = new Blob(['img']);
    vi.mocked(fetchPreviewBlob).mockResolvedValue(mockBlob);
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, text: async () => '' });
    vi.stubGlobal('fetch', fetchMock);
    const thumbnailFile = new File(['img'], 'thumb.jpg');
    await submitEditContent({
      contentId: 2,
      body: {},
      thumbnailFile,
      thumbnailPreview: 'blob:http://localhost/xyz',
      deletedVariantIds: [],
      allNewFileSlots: [],
      contentTitle: 'テスト',
      contentTypeId: null,
      enqueueUpload,
      navigate
    });
    const calls = fetchMock.mock.calls;
    const putCall = calls.find((c) => c[1]?.method === 'PUT');
    const postCall = calls.find((c) => c[0].toString().includes('/thumbnail'));
    expect(putCall).toBeTruthy();
    expect(postCall).toBeTruthy();
    // PUT が thumbnail POST より先
    expect(calls.indexOf(putCall!)).toBeLessThan(calls.indexOf(postCall!));
  });

  it('deletedVariantIds 分だけ DELETE が呼ばれる', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, text: async () => '' });
    vi.stubGlobal('fetch', fetchMock);
    await submitEditContent({
      contentId: 3,
      body: {},
      thumbnailFile: null,
      thumbnailPreview: '',
      deletedVariantIds: [10, 11],
      allNewFileSlots: [],
      contentTitle: 'テスト',
      contentTypeId: null,
      enqueueUpload,
      navigate
    });
    const deleteCalls = fetchMock.mock.calls.filter((c) => c[1]?.method === 'DELETE');
    expect(deleteCalls).toHaveLength(2);
    expect(deleteCalls[0][0]).toContain('/10/permanent');
    expect(deleteCalls[1][0]).toContain('/11/permanent');
  });

  it('PUT とバリアントの DELETE に X-Client-Id を付ける', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, text: async () => '' });
    vi.stubGlobal('fetch', fetchMock);
    await submitEditContent({
      contentId: 3,
      body: {},
      thumbnailFile: null,
      thumbnailPreview: '',
      deletedVariantIds: [10],
      allNewFileSlots: [],
      contentTitle: 'テスト',
      contentTypeId: null,
      enqueueUpload,
      navigate
    });
    const writes = fetchMock.mock.calls.filter((c) => ['PUT', 'DELETE'].includes(c[1]?.method));
    expect(writes).toHaveLength(2);
    for (const [, init] of writes) {
      expect(init.headers[CLIENT_ID_HEADER]).toBe(getClientId());
    }
  });

  it('variantThumbnailChanges に thumbnailFile がある場合はバリアントサムネ POST が呼ばれる', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, text: async () => '' });
    vi.stubGlobal('fetch', fetchMock);
    const vtf = new File(['img'], 'v.jpg', { type: 'image/jpeg' });
    await submitEditContent({
      contentId: 5,
      body: {},
      thumbnailFile: null,
      thumbnailPreview: '',
      deletedVariantIds: [],
      allNewFileSlots: [],
      contentTitle: 'テスト',
      contentTypeId: null,
      variantThumbnailChanges: [{ variantId: 99, thumbnailFile: vtf }],
      enqueueUpload,
      navigate
    });
    const variantPost = fetchMock.mock.calls.find(
      (c) => c[0].toString().includes('/99/thumbnail') && c[1]?.method === 'POST'
    );
    expect(variantPost).toBeTruthy();
    expect(variantPost![1].body).toBe(vtf);
  });

  // 編集画面でサムネイルを削除して保存しても消えなかった。消すときは DELETE を送る
  it('thumbnailCleared なら本体のサムネ DELETE が呼ばれる', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, text: async () => '' });
    vi.stubGlobal('fetch', fetchMock);
    await submitEditContent({
      contentId: 5,
      body: {},
      thumbnailFile: null,
      thumbnailPreview: '',
      thumbnailCleared: true,
      deletedVariantIds: [],
      allNewFileSlots: [],
      contentTitle: 'テスト',
      contentTypeId: null,
      enqueueUpload,
      navigate
    });
    const del = fetchMock.mock.calls.find(
      (c) => c[0].toString() === '/api/contents/5/thumbnail' && c[1]?.method === 'DELETE'
    );
    expect(del).toBeTruthy();
  });

  it('thumbnailCleared でなければサムネ DELETE は呼ばれない', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, text: async () => '' });
    vi.stubGlobal('fetch', fetchMock);
    await submitEditContent({
      contentId: 5,
      body: {},
      thumbnailFile: null,
      thumbnailPreview: '',
      deletedVariantIds: [],
      allNewFileSlots: [],
      contentTitle: 'テスト',
      contentTypeId: null,
      enqueueUpload,
      navigate
    });
    const del = fetchMock.mock.calls.find((c) => c[1]?.method === 'DELETE');
    expect(del).toBeUndefined();
  });

  // バリアントの削除は thumbnailFile: null（ページ・フレーム指定なし）で届く
  it('variantThumbnailChanges の thumbnailFile が null ならバリアントのサムネ DELETE が呼ばれる', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, text: async () => '' });
    vi.stubGlobal('fetch', fetchMock);
    await submitEditContent({
      contentId: 5,
      body: {},
      thumbnailFile: null,
      thumbnailPreview: '',
      deletedVariantIds: [],
      allNewFileSlots: [],
      contentTitle: 'テスト',
      contentTypeId: null,
      variantThumbnailChanges: [{ variantId: 99, thumbnailFile: null }],
      enqueueUpload,
      navigate
    });
    const del = fetchMock.mock.calls.find(
      (c) => c[0].toString() === '/api/contents/99/thumbnail' && c[1]?.method === 'DELETE'
    );
    expect(del).toBeTruthy();
  });

  it('thumbnailPageRef がある場合は from-page POST が呼ばれる', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, text: async () => '' });
    vi.stubGlobal('fetch', fetchMock);
    await submitEditContent({
      contentId: 6,
      body: {},
      thumbnailFile: null,
      thumbnailPreview: '/api/contents/6/page/3?q=light',
      thumbnailPageRef: 3,
      deletedVariantIds: [],
      allNewFileSlots: [],
      contentTitle: 'テスト',
      contentTypeId: null,
      enqueueUpload,
      navigate
    });
    const fromPagePost = fetchMock.mock.calls.find(
      (c) => c[0].toString().includes('/6/thumbnail/from-page') && c[1]?.method === 'POST'
    );
    expect(fromPagePost).toBeTruthy();
    expect(JSON.parse(fromPagePost![1].body)).toEqual({ page: 3 });
  });

  it('variantThumbnailChanges に page がある場合はバリアント from-page POST が呼ばれる', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, text: async () => '' });
    vi.stubGlobal('fetch', fetchMock);
    await submitEditContent({
      contentId: 5,
      body: {},
      thumbnailFile: null,
      thumbnailPreview: '',
      deletedVariantIds: [],
      allNewFileSlots: [],
      contentTitle: 'テスト',
      contentTypeId: null,
      variantThumbnailChanges: [{ variantId: 88, thumbnailFile: null, page: 2 }],
      enqueueUpload,
      navigate
    });
    const fromPagePost = fetchMock.mock.calls.find(
      (c) => c[0].toString().includes('/88/thumbnail/from-page') && c[1]?.method === 'POST'
    );
    expect(fromPagePost).toBeTruthy();
    expect(JSON.parse(fromPagePost![1].body)).toEqual({ page: 2 });
  });

  it('新規ファイルがある場合は enqueueUpload が呼ばれる', async () => {
    vi.stubGlobal('fetch', makeFetch(true));
    const file = new File(['data'], 'test.zip');
    const allNewFileSlots = [{ id: 'main', files: [file], label: null }];
    await submitEditContent({
      contentId: 4,
      body: {},
      thumbnailFile: null,
      thumbnailPreview: '',
      deletedVariantIds: [],
      allNewFileSlots,
      contentTitle: 'テスト',
      contentTypeId: 'manga',
      enqueueUpload,
      navigate
    });
    expect(enqueueUpload).toHaveBeenCalledWith(
      expect.objectContaining({ contentId: 4, mode: 'edit' })
    );
  });

  it('variantKeepBySlotId がある場合は enqueueUpload が呼ばれる（ファイルなし・slot0Keep なしでも）', async () => {
    enqueueUpload.mockClear();
    vi.stubGlobal('fetch', makeFetch(true));
    const keep = [{ fileIndex: 0, entryName: 'p001.jpg' }];
    await submitEditContent({
      contentId: 7,
      body: {},
      thumbnailFile: null,
      thumbnailPreview: '',
      deletedVariantIds: [],
      allNewFileSlots: [
        { id: 'main', files: [], label: null },
        { id: 'variant_10', files: [], label: 'v1', type: 'variant', existingContentId: 10 }
      ],
      contentTitle: 'テスト',
      contentTypeId: 'manga',
      variantKeepBySlotId: { variant_10: keep },
      enqueueUpload,
      navigate
    });
    expect(enqueueUpload).toHaveBeenCalledWith(
      expect.objectContaining({ contentId: 7, mode: 'edit' })
    );
    // fileSlots の variant スロットに keep と existingContentId が乗っている
    const call = enqueueUpload.mock.calls[0][0];
    const variantSlot = call.fileSlots.find((s: { id: string }) => s.id === 'variant_10');
    expect(variantSlot.keep).toEqual(keep);
    expect(variantSlot.existingContentId).toBe(10);
  });

  it('新規バリアントに thumbnailFile がある場合、enqueueUpload の fileSlots にサムネが含まれる', async () => {
    enqueueUpload.mockClear();
    vi.stubGlobal('fetch', makeFetch(true));
    const thumbnailFile = new File(['img'], 'thumb.jpg', { type: 'image/jpeg' });
    const variantFile = new File(['data'], 'pages.cbz');
    await submitEditContent({
      contentId: 9,
      body: {},
      thumbnailFile: null,
      thumbnailPreview: '',
      deletedVariantIds: [],
      allNewFileSlots: [
        { id: 'main', files: [], label: null },
        {
          id: 'new-variant-abc',
          files: [variantFile],
          label: '特典版',
          type: 'variant',
          thumbnailFile
        }
      ],
      contentTitle: 'テスト',
      contentTypeId: 'manga',
      enqueueUpload,
      navigate
    });
    expect(enqueueUpload).toHaveBeenCalled();
    const call = enqueueUpload.mock.calls[0][0];
    const variantSlot = call.fileSlots.find((s: { id: string }) => s.id === 'new-variant-abc');
    expect(variantSlot).toBeDefined();
    expect(variantSlot.thumbnailFile).toBe(thumbnailFile);
  });

  it('thumbnailFrameRef がある場合は from-frame POST が呼ばれる', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, text: async () => '' });
    vi.stubGlobal('fetch', fetchMock);
    await submitEditContent({
      contentId: 20,
      body: {},
      thumbnailFile: null,
      thumbnailPreview: '/api/contents/20/video/frame?fileIndex=1&t=3000',
      thumbnailFrameRef: { fileIndex: 1, ms: 3000 },
      deletedVariantIds: [],
      allNewFileSlots: [],
      contentTitle: 'テスト',
      contentTypeId: 'video',
      enqueueUpload,
      navigate
    });
    const fromFramePost = fetchMock.mock.calls.find(
      (c) => c[0].toString().includes('/20/thumbnail/from-frame') && c[1]?.method === 'POST'
    );
    expect(fromFramePost).toBeTruthy();
    expect(JSON.parse(fromFramePost![1].body)).toEqual({ fileIndex: 1, ms: 3000 });
  });

  it('thumbnailPageRef が優先で thumbnailFrameRef より先に from-page が呼ばれる', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, text: async () => '' });
    vi.stubGlobal('fetch', fetchMock);
    await submitEditContent({
      contentId: 21,
      body: {},
      thumbnailFile: null,
      thumbnailPreview: '',
      thumbnailPageRef: 2,
      thumbnailFrameRef: { fileIndex: 0, ms: 1000 },
      deletedVariantIds: [],
      allNewFileSlots: [],
      contentTitle: 'テスト',
      contentTypeId: 'manga',
      enqueueUpload,
      navigate
    });
    const fromPagePost = fetchMock.mock.calls.find(
      (c) => c[0].toString().includes('/thumbnail/from-page') && c[1]?.method === 'POST'
    );
    const fromFramePost = fetchMock.mock.calls.find(
      (c) => c[0].toString().includes('/thumbnail/from-frame') && c[1]?.method === 'POST'
    );
    expect(fromPagePost).toBeTruthy();
    expect(fromFramePost).toBeUndefined();
  });

  it('variantThumbnailChanges に frame がある場合はバリアント from-frame POST が呼ばれる', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, text: async () => '' });
    vi.stubGlobal('fetch', fetchMock);
    await submitEditContent({
      contentId: 22,
      body: {},
      thumbnailFile: null,
      thumbnailPreview: '',
      deletedVariantIds: [],
      allNewFileSlots: [],
      contentTitle: 'テスト',
      contentTypeId: null,
      variantThumbnailChanges: [
        { variantId: 77, thumbnailFile: null, frame: { fileIndex: 0, ms: 500 } }
      ],
      enqueueUpload,
      navigate
    });
    const fromFramePost = fetchMock.mock.calls.find(
      (c) => c[0].toString().includes('/77/thumbnail/from-frame') && c[1]?.method === 'POST'
    );
    expect(fromFramePost).toBeTruthy();
    expect(JSON.parse(fromFramePost![1].body)).toEqual({ fileIndex: 0, ms: 500 });
  });

  it('variantKeepBySlotId も slot0Keep もなく新規ファイルもなければ enqueueUpload は呼ばれない', async () => {
    enqueueUpload.mockClear();
    vi.stubGlobal('fetch', makeFetch(true));
    await submitEditContent({
      contentId: 8,
      body: {},
      thumbnailFile: null,
      thumbnailPreview: '',
      deletedVariantIds: [],
      allNewFileSlots: [],
      contentTitle: 'テスト',
      contentTypeId: 'manga',
      enqueueUpload,
      navigate
    });
    expect(enqueueUpload).not.toHaveBeenCalled();
  });

  // 保存後の副作用（採録の attach → 記事）。作品は保存済みなので、失敗したら詳細へ飛ばず ErrorBanner に残す
  describe('afterSave', () => {
    const base = {
      contentId: 1,
      body: { title: 'テスト' },
      thumbnailFile: null,
      thumbnailPreview: '',
      deletedVariantIds: [],
      allNewFileSlots: [],
      contentTitle: 'テスト',
      contentTypeId: null,
      enqueueUpload
    };

    it('保存が成功したあと、navigate の前に contentId で呼ばれる', async () => {
      vi.stubGlobal('fetch', makeFetch(true));
      const order: string[] = [];
      const afterSave = vi.fn(async (id: number) => {
        order.push(`afterSave:${id}`);
      });
      const nav = vi.fn(() => order.push('navigate'));
      await submitEditContent({ ...base, afterSave, navigate: nav });
      expect(order).toEqual(['afterSave:1', 'navigate']);
    });

    it('reject したら例外が伝わり navigate しない', async () => {
      vi.stubGlobal('fetch', makeFetch(true));
      const nav = vi.fn();
      await expect(
        submitEditContent({
          ...base,
          afterSave: vi.fn().mockRejectedValue(new Error('紐付けに失敗')),
          navigate: nav
        })
      ).rejects.toThrow('紐付けに失敗');
      expect(nav).not.toHaveBeenCalled();
    });
  });

  describe('beforeEnqueue（記事の保存など）', () => {
    const base = {
      contentId: 7,
      body: {},
      thumbnailFile: null,
      thumbnailPreview: '',
      deletedVariantIds: [],
      allNewFileSlots: [],
      contentTitle: 't',
      contentTypeId: null
    };
    const files = [{ id: 'main', files: [new File(['x'], 'a.zip')], label: null }];

    it('PUT → beforeEnqueue → enqueue → afterSave → navigate の順で、contentId を渡す', async () => {
      const order: string[] = [];
      vi.stubGlobal(
        'fetch',
        vi.fn().mockImplementation(async () => {
          order.push('put');
          return { ok: true, json: async () => ({}) };
        })
      );
      const before = vi.fn(async () => void order.push('before'));
      await submitEditContent({
        ...base,
        allNewFileSlots: files,
        enqueueUpload: () => void order.push('enqueue'),
        beforeEnqueue: before,
        afterSave: async () => void order.push('after'),
        navigate: () => void order.push('navigate')
      });
      expect(order).toEqual(['put', 'before', 'enqueue', 'after', 'navigate']);
      expect(before).toHaveBeenCalledWith({ contentId: 7 });
    });

    it('PUT が失敗したら呼ばない', async () => {
      vi.stubGlobal('fetch', makeFetch(false, { error: 'アップロード中です' }));
      const before = vi.fn();
      await expect(
        submitEditContent({ ...base, enqueueUpload, beforeEnqueue: before, navigate })
      ).rejects.toThrow('アップロード中です');
      expect(before).not.toHaveBeenCalled();
    });

    it('ファイルも keep も無くても呼ぶ（enqueue はしない）', async () => {
      vi.stubGlobal('fetch', makeFetch(true));
      const enqueue = vi.fn();
      const before = vi.fn();
      await submitEditContent({ ...base, enqueueUpload: enqueue, beforeEnqueue: before, navigate });
      expect(before).toHaveBeenCalledTimes(1);
      expect(enqueue).not.toHaveBeenCalled();
    });

    it('例外なら enqueue も afterSave も navigate もせず伝わる', async () => {
      vi.stubGlobal('fetch', makeFetch(true));
      const enqueue = vi.fn();
      const after = vi.fn();
      const nav = vi.fn();
      await expect(
        submitEditContent({
          ...base,
          allNewFileSlots: files,
          enqueueUpload: enqueue,
          beforeEnqueue: vi.fn().mockRejectedValue(new Error('記事NG')),
          afterSave: after,
          navigate: nav
        })
      ).rejects.toThrow('記事NG');
      expect(enqueue).not.toHaveBeenCalled();
      expect(after).not.toHaveBeenCalled();
      expect(nav).not.toHaveBeenCalled();
    });

    it('未登録でも従来どおり動く', async () => {
      vi.stubGlobal('fetch', makeFetch(true));
      const enqueue = vi.fn();
      const nav = vi.fn();
      await submitEditContent({
        ...base,
        allNewFileSlots: files,
        enqueueUpload: enqueue,
        navigate: nav
      });
      expect(enqueue).toHaveBeenCalledTimes(1);
      expect(nav).toHaveBeenCalledWith('/contents/7');
    });
  });
});
