import { describe, expect, it, vi } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { useMetadataImportWiring, type MetadataImportFormBridge } from './useMetadataImportWiring';
import type { FileSlot } from '../../utils/fileUtils';
import type { ExtractedMetadata } from '../../utils/fileMetadata/types';

/** 音声から取れるのは代表アーティストだけ、という最小構成 */
const AUDIO_METADATA: ExtractedMetadata = {
  source: 'audio',
  primaryCreator: 'サークルA',
  creators: [],
  tagNames: []
};

const mainSlot: FileSlot = {
  id: 'main',
  type: 'main',
  files: [new File([new Uint8Array(10)], '01.mp3', { type: 'audio/mpeg' })],
  label: 'メイン',
  contentTypeId: 'audio'
};

/** 3ページ共通の最小契約ぶんだけ持つフォーム。ページ固有欄は overrides で足す */
function formBridge(overrides: Partial<MetadataImportFormBridge> = {}): MetadataImportFormBridge {
  return {
    title: '',
    setTitle: vi.fn(),
    releaseDate: '',
    setReleaseDate: vi.fn(),
    creators: [],
    setCreators: vi.fn(),
    tags: [],
    setTags: vi.fn(),
    allTags: [],
    openNewTagDialog: vi.fn(),
    contentTypeId: 'audio',
    setContentTypeId: vi.fn(),
    ...overrides
  };
}

function setup(
  form: MetadataImportFormBridge,
  metadata: ExtractedMetadata = AUDIO_METADATA,
  releaseDateLabel = '発売日'
) {
  return renderHook(() =>
    useMetadataImportWiring({
      form,
      fileSlots: [mainSlot],
      compatibleContentTypes: [{ id: 'audio', name: '音楽' }],
      creatorTypes: [{ id: 'music', name: '音楽' }],
      masterData: null,
      updateSlot: vi.fn(),
      releaseDateLabel,
      extract: vi.fn(async () => metadata)
    })
  );
}

describe('useMetadataImportWiring', () => {
  it('購入ページでは代表者をサークル欄へ入れる', async () => {
    const setPublisherName = vi.fn();
    const form = formBridge({ publisherName: '', setPublisherName });
    const { result } = setup(form);

    await waitFor(() => expect(result.current.dialogProps.open).toBe(true));
    await act(async () => {
      result.current.dialogProps.onConfirm({ primaryCreatorName: 'サークルA' });
    });

    expect(setPublisherName).toHaveBeenCalledWith('サークルA');
  });

  // 定期購読 / SNS は publisher 欄を持たず、必須項目が「作者」になる
  it('作者欄しか無いページでは代表者を作者欄へ入れる', async () => {
    const setAuthorName = vi.fn();
    const form = formBridge({ authorName: '', setAuthorName });
    const { result } = setup(form);

    await waitFor(() => expect(result.current.dialogProps.open).toBe(true));
    await act(async () => {
      result.current.dialogProps.onConfirm({ primaryCreatorName: 'サークルA' });
    });

    expect(setAuthorName).toHaveBeenCalledWith('サークルA');
  });

  // 必須欄が埋まっているケース（＝既定チェックが付かず自動オープンしない）でも
  // ダイアログに渡すラベルと現在値はページに応じて決まっている
  it('必須欄のラベルと現在値をページに合わせて渡す', async () => {
    const purchase = setup(
      formBridge({ publisherName: '既存サークル', setPublisherName: vi.fn() })
    );
    await act(async () => {});

    expect(purchase.result.current.dialogProps.primaryCreatorLabel).toBe('パブリッシャー');
    expect(purchase.result.current.dialogProps.current.primaryCreatorName).toBe('既存サークル');

    const subscription = setup(formBridge({ authorName: '既存作者', setAuthorName: vi.fn() }));
    await act(async () => {});

    expect(subscription.result.current.dialogProps.primaryCreatorLabel).toBe('作者');
    expect(subscription.result.current.dialogProps.current.primaryCreatorName).toBe('既存作者');
  });

  // 代表者を持たない ComicInfo / epub 用のフォールバック
  it('代表者が無ければ取り込んだクレジットの代表で作者欄を埋める', async () => {
    const setAuthorName = vi.fn();
    const form = formBridge({ authorName: '', setAuthorName });
    const { result } = setup(form, {
      source: 'comicinfo',
      title: '魔女の旅',
      creators: [],
      tagNames: []
    });

    await waitFor(() => expect(result.current.dialogProps.open).toBe(true));
    await act(async () => {
      result.current.dialogProps.onConfirm({
        creators: [{ id: null, name: '山田太郎', roleId: 'author' }]
      });
    });

    expect(setAuthorName).toHaveBeenCalledWith('山田太郎');
  });

  // 名前だけ渡すと同名別人に化けるので、候補から選んだときは id ごと確定させる
  it('必須欄で候補から選んだ代表者は id ごと確定させる', async () => {
    const selectPublisher = vi.fn();
    const setPublisherName = vi.fn();
    const form = formBridge({ publisherName: '', setPublisherName, selectPublisher });
    const { result } = setup(form);

    await waitFor(() => expect(result.current.dialogProps.open).toBe(true));
    await act(async () => {
      result.current.dialogProps.onConfirm({
        primaryEntity: { id: 7, name: 'さんぷる社' }
      });
    });

    expect(selectPublisher).toHaveBeenCalledWith({ id: 7, name: 'さんぷる社' });
  });

  it('必須欄に手で打った代表者は名前だけ渡す', async () => {
    const selectPublisher = vi.fn();
    const setPublisherName = vi.fn();
    const form = formBridge({ publisherName: '', setPublisherName, selectPublisher });
    const { result } = setup(form);

    await waitFor(() => expect(result.current.dialogProps.open).toBe(true));
    await act(async () => {
      result.current.dialogProps.onConfirm({
        primaryEntity: { id: null, name: '知らない社' }
      });
    });

    expect(selectPublisher).not.toHaveBeenCalled();
    expect(setPublisherName).toHaveBeenCalledWith('知らない社');
  });

  it('確定した作品形式をフォームへ入れる', async () => {
    const setContentTypeId = vi.fn();
    const form = formBridge({ publisherName: '', setPublisherName: vi.fn(), setContentTypeId });
    const { result } = setup(form);

    await waitFor(() => expect(result.current.dialogProps.open).toBe(true));
    await act(async () => {
      result.current.dialogProps.onConfirm({ contentTypeId: 'voice' });
    });

    expect(setContentTypeId).toHaveBeenCalledWith('voice');
  });

  // 解析できないファイルでも、必須項目が空なら聞く必要がある
  it('取り込む値が無くても必須が未入力なら開く', async () => {
    const form = formBridge({ publisherName: '', setPublisherName: vi.fn() });
    const { result } = renderHook(() =>
      useMetadataImportWiring({
        form,
        fileSlots: [mainSlot],
        compatibleContentTypes: [{ id: 'audio', name: '音楽' }],
        creatorTypes: [{ id: 'music', name: '音楽' }],
        masterData: null,
        updateSlot: vi.fn(),
        releaseDateLabel: '発売日',
        extract: vi.fn(async () => null)
      })
    );

    await waitFor(() => expect(result.current.dialogProps.open).toBe(true));
    expect(result.current.dialogProps.metadata).toBeNull();
  });

  it('聞くことが何も無ければ開かない', async () => {
    const form = formBridge({
      title: '魔女の旅',
      publisherName: 'さんぷる社',
      setPublisherName: vi.fn()
    });
    const { result } = renderHook(() =>
      useMetadataImportWiring({
        form,
        fileSlots: [mainSlot],
        compatibleContentTypes: [{ id: 'audio', name: '音楽' }],
        creatorTypes: [{ id: 'music', name: '音楽' }],
        masterData: null,
        updateSlot: vi.fn(),
        releaseDateLabel: '発売日',
        extract: vi.fn(async () => null)
      })
    );

    await act(async () => {});
    expect(result.current.dialogProps.open).toBe(false);
    expect(result.current.canOpenImportDialog('main')).toBe(false);
  });

  it('メタデータがあれば手動でも開ける', async () => {
    const form = formBridge({
      title: '魔女の旅',
      publisherName: 'さんぷる社',
      setPublisherName: vi.fn()
    });
    const { result } = setup(form);

    await waitFor(() => expect(result.current.canOpenImportDialog('main')).toBe(true));
  });

  // 呼び名の計算自体は releaseDateLabelOf の責務。ここでは呼び出し側が渡した文字列が
  // そのまま dialogProps へ届くことだけを確認する（SNS ページを想定して投稿日で検算）
  it('呼び出し側が渡した日付欄の呼び名をそのまま dialogProps へ渡す', async () => {
    const form = formBridge({ authorName: '', setAuthorName: vi.fn() });
    const { result } = setup(form, AUDIO_METADATA, '投稿日');

    await waitFor(() => expect(result.current.dialogProps.open).toBe(true));
    expect(result.current.dialogProps.releaseDateLabel).toBe('投稿日');
  });

  it('ファイルの無いスロットは開けない', async () => {
    const form = formBridge({ publisherName: '', setPublisherName: vi.fn() });
    const { result } = setup(form);

    await act(async () => {});
    expect(result.current.canOpenImportDialog('v1')).toBe(false);
  });
});
