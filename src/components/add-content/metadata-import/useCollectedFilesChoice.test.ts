import { describe, expect, it } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import type { CollectedDialogFileSet } from '../../../utils/collected/collectedTypes';
import { DEFAULT_COLLECTED_FILES_ENV } from '../../../utils/collected/collectedFilesChoice';
import { useCollectedFilesChoice } from './useCollectedFilesChoice';

const EXT_URL = '/api/inbox/collected/12/thumbnail';
const FILES_URL = '/api/inbox/collected/12/files/0?kind=images';

function set(
  setId: number,
  kind: CollectedDialogFileSet['kind'],
  status: CollectedDialogFileSet['status'] = 'ready'
): CollectedDialogFileSet {
  return { collectedId: 12, setId, kind, fileCount: 3, totalBytes: 300, status };
}

type Over = Partial<Parameters<typeof useCollectedFilesChoice>[0]>;
const params = (over: Over = {}) => ({
  sets: [set(1, 'images'), set(2, 'audio')],
  extensionThumbnailUrl: EXT_URL as string | undefined,
  mainHasLocalFiles: false,
  effectiveContentTypeId: '',
  env: DEFAULT_COLLECTED_FILES_ENV,
  ...over
});
const setup = (over: Over = {}) => renderHook(() => useCollectedFilesChoice(params(over)));

describe('useCollectedFilesChoice - 束の選び方', () => {
  it('既定は全部チェック・優先順の先頭が本体・残りは差分で、extras に計画が載る', () => {
    const { result } = setup();
    expect(result.current.choice.checkedCount).toBe(2);
    expect(result.current.extras.importPlan).toEqual({
      main: 1,
      variants: [{ setId: 2, kind: 'audio', contentTypeId: 'voice' }]
    });
  });

  it('作品形式（effectiveContentTypeId）に合う束が本体になり、変わると追従する', () => {
    const { result, rerender } = renderHook((p: Over) => useCollectedFilesChoice(params(p)), {
      initialProps: { effectiveContentTypeId: 'manga' }
    });
    expect(result.current.extras.importPlan?.main).toBe(1);
    rerender({ effectiveContentTypeId: 'voice' });
    expect(result.current.extras.importPlan?.main).toBe(2);
  });

  it('チェック・本体・差分の作品形式を上書きでき、作品形式が変わっても上書きは残る', () => {
    const { result, rerender } = renderHook((p: Over) => useCollectedFilesChoice(params(p)), {
      initialProps: { effectiveContentTypeId: '' }
    });
    act(() => result.current.setMain(2));
    act(() => result.current.setVariantContentType(1, 'manga'));
    expect(result.current.extras.importPlan).toEqual({
      main: 2,
      variants: [{ setId: 1, kind: 'images', contentTypeId: 'manga' }]
    });
    rerender({ effectiveContentTypeId: 'manga' });
    expect(result.current.extras.importPlan?.main).toBe(2);
    act(() => result.current.setChecked(1, false));
    expect(result.current.extras.importPlan).toEqual({ main: 2, variants: [] });
  });

  it("'none' で本体なし・全部外すと計画なし", () => {
    const { result } = setup();
    act(() => result.current.setMain('none'));
    expect(result.current.extras.importPlan?.main).toBeNull();
    expect(result.current.extras.importPlan?.variants).toHaveLength(2);
    act(() => result.current.setChecked(1, false));
    act(() => result.current.setChecked(2, false));
    expect(result.current.extras.importPlan).toBeUndefined();
    expect(result.current.extras.importPlan).toBeUndefined();
  });

  it('一括操作は全束のチェックを上書きし、本体の上書きを解除する', () => {
    const { result } = setup();
    act(() => result.current.setMain(2));
    act(() => result.current.setAllChecked(false));
    expect(result.current.choice.checkedCount).toBe(0);
    act(() => result.current.setAllChecked(true));
    expect(result.current.choice.checkedCount).toBe(2);
    expect(result.current.extras.importPlan?.main).toBe(1);
  });

  it('メインに手元のファイルがあれば既定は全部 OFF・本体なし。束を本体に選ぶと置き換わる', () => {
    const { result } = setup({ mainHasLocalFiles: true });
    expect(result.current.choice.checkedCount).toBe(0);
    expect(result.current.extras.importPlan).toBeUndefined();
    act(() => result.current.setMain(1));
    expect(result.current.choice.replacesLocalFiles).toBe(true);
    expect(result.current.extras.importPlan?.main).toBe(1);
  });

  it('受信中・取り込み済みは選べない', () => {
    const { result } = setup({
      sets: [set(1, 'images', 'receiving'), set(2, 'audio', 'imported')]
    });
    expect(result.current.choice.checkedCount).toBe(0);
    expect(result.current.extras.importPlan).toBeUndefined();
  });

  it('束が無ければ行も計画も無い', () => {
    const { result } = setup({ sets: undefined });
    expect(result.current.choice.rows).toEqual([]);
    expect(result.current.extras.importPlan).toBeUndefined();
    expect(result.current.extras.importPlan).toBeUndefined();
  });

  it('images の束だけが 1 枚目のプレビュー URL を持つ', () => {
    const { result } = setup();
    expect(result.current.previewUrls).toEqual({ 1: FILES_URL });
  });
});

describe('useCollectedFilesChoice - サムネイル候補', () => {
  it('拡張と images の 1 枚目があれば 2 候補・既定は拡張', () => {
    const { result } = setup();
    expect(result.current.candidates.candidates).toEqual([
      { source: 'extension', url: EXT_URL },
      { source: 'files', url: FILES_URL }
    ]);
    expect(result.current.thumbnailSource).toBe('extension');
    expect(result.current.thumbnailUrl).toBe(EXT_URL);
    expect(result.current.extras.thumbnailSource).toBe('extension');
  });

  it('拡張が無ければ images の 1 枚目だけが候補（既定もそちら）', () => {
    const { result } = setup({ extensionThumbnailUrl: undefined });
    expect(result.current.candidates.candidates).toEqual([{ source: 'files', url: FILES_URL }]);
    expect(result.current.thumbnailSource).toBe('files');
    expect(result.current.thumbnailUrl).toBe(FILES_URL);
  });

  // toExtractedMetadata が拡張の穴を 1 枚目で埋めるので、同じ値で渡ってくることがある
  it('extensionThumbnailUrl が 1 枚目と同じなら本当は無い扱いで 1 候補', () => {
    const { result } = setup({ extensionThumbnailUrl: FILES_URL });
    expect(result.current.candidates.candidates).toEqual([{ source: 'files', url: FILES_URL }]);
  });

  it('images の束が無ければ拡張だけが候補', () => {
    const { result } = setup({ sets: [set(2, 'audio')] });
    expect(result.current.candidates.candidates).toEqual([{ source: 'extension', url: EXT_URL }]);
    expect(result.current.thumbnailUrl).toBe(EXT_URL);
  });

  it('files を選ぶと thumbnailUrl も extras も切り替わる', () => {
    const { result } = setup();
    act(() => result.current.setThumbnailSource('files'));
    expect(result.current.thumbnailUrl).toBe(FILES_URL);
    expect(result.current.extras.thumbnailSource).toBe('files');
  });
});

describe('useCollectedFilesChoice - 記事本文を本体にする', () => {
  const article = { available: true, checked: true };

  it('setMain("article") で importPlan.main が null・articleAsMain が true・束は全部差分', () => {
    const { result } = setup({ effectiveContentTypeId: 'manga', article });
    expect(result.current.extras.articleAsMain).toBe(false);
    act(() => result.current.setMain('article'));
    expect(result.current.extras.articleAsMain).toBe(true);
    expect(result.current.extras.importPlan?.main).toBeNull();
    expect(result.current.extras.importPlan?.variants.map((v) => v.setId)).toEqual([1, 2]);
  });

  it('作品形式が記事 + カードにチェックなら既定で記事が本体、カードを外すと戻る', () => {
    const { result, rerender } = renderHook((p: Over) => useCollectedFilesChoice(params(p)), {
      initialProps: { effectiveContentTypeId: 'article', article }
    });
    expect(result.current.extras.articleAsMain).toBe(true);
    rerender({ effectiveContentTypeId: 'article', article: { available: true, checked: false } });
    expect(result.current.extras.articleAsMain).toBe(false);
  });

  it('束が無いときは articleAsMain は false（従来の判定に任せる）', () => {
    const { result } = setup({ sets: [], effectiveContentTypeId: 'article', article });
    expect(result.current.extras.articleAsMain).toBe(false);
  });
});
