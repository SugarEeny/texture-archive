import { describe, expect, it, vi } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { useFileMetadataImport } from './useFileMetadataImport';
import type { ExtractedMetadata } from '../../utils/fileMetadata/types';

const METADATA: ExtractedMetadata = {
  source: 'comicinfo',
  title: '魔女の旅',
  creators: [],
  tagNames: []
};

const file = (name: string, size = 10) =>
  new File([new Uint8Array(size)], name, { type: 'application/zip' });

const slot = (id: string, files: File[], contentTypeId = 'manga') => ({
  id,
  files,
  contentTypeId
});

/** 解析役を差し替えて呼ぶ（実ファイル I/O を切り離す） */
function setup(
  slots: ReturnType<typeof slot>[],
  extract = vi.fn(async () => METADATA as ExtractedMetadata | null),
  shouldAutoOpen: (m: ExtractedMetadata | null, s: { contentTypeId: string }) => boolean = () =>
    true
) {
  const view = renderHook(
    ({ current }: { current: ReturnType<typeof slot>[] }) =>
      useFileMetadataImport({ slots: current, extract, shouldAutoOpen }),
    { initialProps: { current: slots } }
  );
  return { ...view, extract };
}

describe('useFileMetadataImport', () => {
  it('ファイルのあるスロットを解析し、結果を取り出せる', async () => {
    const { result, extract } = setup([slot('main', [file('a.cbz')])]);

    await waitFor(() => expect(result.current.resultFor('main')).toEqual(METADATA));
    expect(extract).toHaveBeenCalledTimes(1);
  });

  it('ファイルが無いスロットは解析しない', async () => {
    const { result, extract } = setup([slot('main', [])]);

    await act(async () => {});
    expect(extract).not.toHaveBeenCalled();
    expect(result.current.resultFor('main')).toBeNull();
  });

  it('解析できたら自動でそのスロットを開く', async () => {
    const { result } = setup([slot('main', [file('a.cbz')])]);

    await waitFor(() => expect(result.current.openSlotId).toBe('main'));
    expect(result.current.metadata).toEqual(METADATA);
  });

  // 解析できないファイル（ただの画像など）でも、作品形式や必須項目は聞く必要がある
  it('解析結果が無くても判定が真なら開く', async () => {
    const { result } = setup(
      [slot('main', [file('a.cbz')])],
      vi.fn(async () => null)
    );

    await waitFor(() => expect(result.current.openSlotId).toBe('main'));
    expect(result.current.metadata).toBeNull();
  });

  it('取り込む価値が無いと判断されたら開かない', async () => {
    const { result } = setup(
      [slot('main', [file('a.cbz')])],
      vi.fn(async () => METADATA as ExtractedMetadata | null),
      () => false
    );

    await waitFor(() => expect(result.current.resultFor('main')).toEqual(METADATA));
    expect(result.current.openSlotId).toBeNull();
  });

  it('一度閉じたら同じファイル構成では自動で開き直さない', async () => {
    const { result, rerender } = setup([slot('main', [file('a.cbz')])]);
    await waitFor(() => expect(result.current.openSlotId).toBe('main'));

    act(() => result.current.close());
    expect(result.current.openSlotId).toBeNull();

    // 別スロットの追加など、無関係な再レンダーが起きても開き直さない
    rerender({ current: [slot('main', [file('a.cbz')]), slot('v1', [])] });
    await act(async () => {});
    expect(result.current.openSlotId).toBeNull();
  });

  // main と同じファイルを差分スロットへ入れる運用があるため、構成だけで既出判定してはいけない
  it('別スロットに同じファイル構成が入ったらそのスロットでも自動で開く', async () => {
    const { result, rerender } = setup([slot('main', [file('a.cbz')])]);
    await waitFor(() => expect(result.current.openSlotId).toBe('main'));
    act(() => result.current.close());

    rerender({ current: [slot('main', [file('a.cbz')]), slot('v1', [file('a.cbz')])] });

    await waitFor(() => expect(result.current.openSlotId).toBe('v1'));
  });

  it('閉じたあとでも手動で開き直せる', async () => {
    const { result } = setup([slot('main', [file('a.cbz')])]);
    await waitFor(() => expect(result.current.openSlotId).toBe('main'));
    act(() => result.current.close());

    act(() => result.current.openFor('main'));
    expect(result.current.openSlotId).toBe('main');
    expect(result.current.metadata).toEqual(METADATA);
  });

  it('同じファイル構成なら再レンダーしても解析し直さない', async () => {
    const { result, rerender, extract } = setup([slot('main', [file('a.cbz')])]);
    await waitFor(() => expect(result.current.resultFor('main')).toEqual(METADATA));

    // 新しい File インスタンスでも名前とサイズが同じなら同一構成とみなす
    rerender({ current: [slot('main', [file('a.cbz')])] });
    await act(async () => {});

    expect(extract).toHaveBeenCalledTimes(1);
  });

  // 少しずつファイルを足す使い方で何度も出ると邪魔になる
  it('ファイルが変わったら解析はし直すが自動では開き直さない', async () => {
    const { result, rerender, extract } = setup([slot('main', [file('a.cbz')])]);
    await waitFor(() => expect(result.current.openSlotId).toBe('main'));
    act(() => result.current.close());

    rerender({ current: [slot('main', [file('a.cbz'), file('b.cbz')])] });

    await waitFor(() => expect(extract).toHaveBeenCalledTimes(2));
    expect(result.current.openSlotId).toBeNull();
  });

  // 形式を変えるたびに出ると、その間は画面の他の操作（案内バナーのボタンなど）が塞がれる。
  // 役割を見直したい時は手動で開ける（ユーザー判断 2026-11-23）
  it('一度自動で開いたら、作品形式が変わっても開き直さない', async () => {
    const { result, rerender } = setup([slot('main', [file('a.cbz')], 'audio')]);
    await waitFor(() => expect(result.current.openSlotId).toBe('main'));
    act(() => result.current.close());

    rerender({ current: [slot('main', [file('a.cbz')], 'voice')] });
    await act(async () => {});

    expect(result.current.openSlotId).toBeNull();
  });

  // 聞くことが無くて開かなかったスロットは、形式が変わって聞くことが出てきたら開く
  it('まだ自動で開いていないスロットは、作品形式が変わって判定が真になれば開く', async () => {
    const shouldAutoOpen = vi.fn(
      (_m: ExtractedMetadata | null, s: { contentTypeId: string }) => s.contentTypeId === 'voice'
    );
    const { result, rerender } = setup(
      [slot('main', [file('a.cbz')], 'audio')],
      vi.fn(async () => METADATA as ExtractedMetadata | null),
      shouldAutoOpen
    );
    await waitFor(() => expect(result.current.resultFor('main')).toEqual(METADATA));
    expect(result.current.openSlotId).toBeNull();

    rerender({ current: [slot('main', [file('a.cbz')], 'voice')] });

    await waitFor(() => expect(result.current.openSlotId).toBe('main'));
  });

  // 役割は解析結果から後段で導出できるので、形式のためにファイルを読み直す必要はない
  it('作品形式が変わっても解析はし直さない', async () => {
    const { result, rerender, extract } = setup([slot('main', [file('a.cbz')], 'audio')]);
    await waitFor(() => expect(result.current.resultFor('main')).toEqual(METADATA));

    rerender({ current: [slot('main', [file('a.cbz')], 'voice')] });
    await act(async () => {});

    expect(extract).toHaveBeenCalledTimes(1);
  });

  // 推測が後から確定しただけ。開き直すとユーザーには二度出たようにしか見えない
  it('未確定だった作品形式が確定しただけでは開き直さない', async () => {
    const { result, rerender } = setup([slot('main', [file('a.cbz')], '')]);
    await waitFor(() => expect(result.current.openSlotId).toBe('main'));
    act(() => result.current.close());

    rerender({ current: [slot('main', [file('a.cbz')], 'audio')] });
    await act(async () => {});

    expect(result.current.openSlotId).toBeNull();
  });

  // ダイアログ自身が形式を変えるので、確定を伝えないと閉じた直後に開き直してしまう
  it('確定を伝えた形式では開き直さない', async () => {
    const { result, rerender } = setup([slot('main', [file('a.cbz')], 'voice')]);
    await waitFor(() => expect(result.current.openSlotId).toBe('main'));

    act(() => {
      result.current.acknowledge('main', 'audio');
      result.current.close();
    });
    rerender({ current: [slot('main', [file('a.cbz')], 'audio')] });
    await act(async () => {});

    expect(result.current.openSlotId).toBeNull();
  });

  it('スロットを空にして入れ直すとまた自動で開く', async () => {
    const { result, rerender } = setup([slot('main', [file('a.cbz')])]);
    await waitFor(() => expect(result.current.openSlotId).toBe('main'));
    act(() => result.current.close());

    rerender({ current: [slot('main', [])] });
    await act(async () => {});
    rerender({ current: [slot('main', [file('a.cbz')])] });

    await waitFor(() => expect(result.current.openSlotId).toBe('main'));
  });
});
