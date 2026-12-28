import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useContentRelations } from './useContentRelations';
import { relationsApi } from '../../services/api/relationsApi';
import { createMockContentDetail } from '../../test-utils/mockContentDetail';
import type { ContentDetail } from '../../types/ui';
import type { ContentRelationDto, ContentRelationsPayload } from '../../types/contentRelation';

vi.mock('../../services/api/relationsApi', () => ({
  relationsApi: { addRelation: vi.fn(), updateRelation: vi.fn(), removeRelation: vi.fn() }
}));
vi.mock('../../utils/logger', () => ({ logger: { error: vi.fn() } }));

const api = vi.mocked(relationsApi);

const external = (id: number): ContentRelationDto => ({
  id,
  role: 'related',
  note: null,
  work: null,
  external: { title: `外部${id}`, url: `https://a.test/${id}`, host: 'a.test' }
});
const payload = (...ids: number[]): ContentRelationsPayload => ({
  relations: ids.map(external),
  nextWork: null
});
const ids = (relations: ContentRelationDto[]) => relations.map((r) => r.id);

const detail = (id: number, relationIds: number[] = []) =>
  createMockContentDetail({ id, relations: relationIds.map(external) });

function setup(content: ContentDetail) {
  return renderHook((c: ContentDetail) => useContentRelations(c), { initialProps: content });
}

const input = { role: 'related' as const, partnerContentId: 9 };
const addSubmission = { type: 'add' as const, input, value: external(0) };

function deferred<T>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

beforeEach(() => {
  vi.resetAllMocks();
});

describe('useContentRelations', () => {
  it('selfIds は本体とバリアント、relatedIds は所持の相手すべて', () => {
    const owned = {
      id: 5,
      role: 'sequel',
      note: null,
      work: { id: 40 },
      external: null
    } as ContentRelationDto;
    const content = createMockContentDetail({
      id: 1,
      childVariants: [{ id: 2 }] as ContentDetail['childVariants'],
      relations: [owned, external(6)],
      nextWork: { source: 'relation', relation: owned }
    });
    const { result } = setup(content);
    expect(result.current.selfIds).toEqual([1, 2]);
    expect(result.current.relatedIds).toEqual([40]);
  });

  it('追加の応答でその場の表示を差し替える', async () => {
    api.addRelation.mockResolvedValue(payload(1, 2));
    const { result } = setup(detail(1, [1]));
    act(() => result.current.openAdd());
    await act(() => result.current.submit(addSubmission));
    expect(api.addRelation).toHaveBeenCalledWith(1, input);
    expect(ids(result.current.relations)).toEqual([1, 2]);
  });

  it('編集は開いた行の id へ送る', async () => {
    api.updateRelation.mockResolvedValue(payload(7));
    const { result } = setup(detail(1, [7]));
    act(() => result.current.openEdit(external(7)));
    expect(result.current.dialog.mode).toEqual({ type: 'edit', relation: external(7) });
    await act(() =>
      result.current.submit({ type: 'edit', patch: { note: 'x' }, value: external(7) })
    );
    expect(api.updateRelation).toHaveBeenCalledWith(1, 7, { note: 'x' });
  });

  it('保存の失敗は呼び出し元へ返し、表示は変えない', async () => {
    api.addRelation.mockRejectedValue(new Error('重複'));
    const { result } = setup(detail(1, [1]));
    act(() => result.current.openAdd());
    await expect(act(() => result.current.submit(addSubmission))).rejects.toThrow('重複');
    expect(ids(result.current.relations)).toEqual([1]);
  });

  it('別の作品へ移ったら前の作品の値もダイアログも残さない', async () => {
    api.addRelation.mockResolvedValue(payload(1, 2));
    const { result, rerender } = setup(detail(1, [1]));
    act(() => result.current.openAdd());
    await act(() => result.current.submit(addSubmission));
    rerender(detail(3, [8]));
    expect(ids(result.current.relations)).toEqual([8]);
    expect(result.current.dialog.open).toBe(false);
  });

  it('移った後に届いた応答は反映しない', async () => {
    const pending = deferred<ContentRelationsPayload>();
    api.addRelation.mockReturnValue(pending.promise);
    const { result, rerender } = setup(detail(1));
    act(() => result.current.openAdd());
    let saving!: Promise<void>;
    act(() => {
      saving = result.current.submit(addSubmission);
    });
    rerender(detail(3, [8]));
    await act(async () => {
      pending.resolve(payload(1, 2));
      await saving;
    });
    expect(ids(result.current.relations)).toEqual([8]);
  });

  it('続けて保存しても前の応答を待ってから送り、古い応答で上書きしない', async () => {
    const first = deferred<ContentRelationsPayload>();
    api.addRelation.mockReturnValueOnce(first.promise).mockResolvedValueOnce(payload(1, 2));
    const { result } = setup(detail(1));
    act(() => result.current.openAdd());
    let saving!: Promise<unknown>;
    act(() => {
      saving = Promise.all([
        result.current.submit(addSubmission),
        result.current.submit(addSubmission)
      ]);
    });
    await act(async () => {
      await Promise.resolve();
    });
    expect(api.addRelation).toHaveBeenCalledTimes(1);
    await act(async () => {
      first.resolve(payload(1));
      await saving;
    });
    expect(ids(result.current.relations)).toEqual([1, 2]);
  });

  it('解除は確認した後に送り、二度押しは 1 回だけ', async () => {
    api.removeRelation.mockResolvedValue(payload());
    const { result } = setup(detail(1, [7]));
    act(() => result.current.removal.request(external(7)));
    expect(api.removeRelation).not.toHaveBeenCalled();
    await act(async () => {
      result.current.removal.confirm();
      result.current.removal.confirm();
    });
    expect(api.removeRelation).toHaveBeenCalledTimes(1);
    expect(api.removeRelation).toHaveBeenCalledWith(1, 7);
    expect(result.current.relations).toEqual([]);
    expect(result.current.removal.target).toBeNull();
  });

  it('解除の失敗はエラーを出して行を残す', async () => {
    api.removeRelation.mockRejectedValue(new Error('解除できません'));
    const { result } = setup(detail(1, [7]));
    act(() => result.current.removal.request(external(7)));
    await act(async () => result.current.removal.confirm());
    expect(result.current.removal.error).toBe('解除できません');
    expect(result.current.removal.target).toBeNull();
    expect(ids(result.current.relations)).toEqual([7]);
  });
});
