import { describe, it, expect, vi } from 'vitest';
vi.mock('crypto', () => ({ randomUUID: () => 'test-uuid' }));
import { renderHook, act } from '@testing-library/react';
import { useEditFileSlots } from './useEditFileSlots';
import type { ContentDetail } from '../types/ui';
import type { MasterData } from '../services/api';

// validateFileDrop 統合テスト・selectedVariantCompatibleContentTypes テスト用マスタデータ
const testMasterData: MasterData = {
  contentTypes: [
    { id: 'manga', name: '漫画' },
    { id: 'video', name: '動画' },
    { id: 'voice', name: '音声' },
    { id: 'files', name: 'その他' }
  ],
  archiveTypes: [],
  archiveTypeAssignments: [
    { contentTypeId: 'manga', archiveTypeId: 'cbz', isDefault: true },
    { contentTypeId: 'manga', archiveTypeId: 'jpg', isDefault: false },
    { contentTypeId: 'manga', archiveTypeId: 'pdf', isDefault: false },
    { contentTypeId: 'video', archiveTypeId: 'mp4', isDefault: true },
    { contentTypeId: 'voice', archiveTypeId: 'mp3', isDefault: true },
    { contentTypeId: 'files', archiveTypeId: 'as-is', isDefault: true }
  ],
  maturityRatings: [],
  creatorTypes: [],
  platforms: [],
  creatorsWithId: []
};

const baseContent: Pick<ContentDetail, 'files' | 'childVariants' | 'label'> = {
  label: 'メインスロット',
  files: [{ fileIndex: 0, fileName: 'main.cbz', length: null, fileSize: null }],
  childVariants: [
    {
      id: 10,
      title: 'コンテンツ',
      label: 'DLC1',
      score: null,
      contentType: 'manga',
      contentTypeId: 'manga',
      maturityRatingId: 'all',
      creators: [],
      tags: [],
      files: [],
      thumbnailUrl: null
    },
    {
      id: 20,
      title: 'コンテンツ',
      label: 'DLC2',
      score: 3,
      contentType: 'manga',
      contentTypeId: 'manga',
      maturityRatingId: 'all',
      creators: [],
      tags: [],
      files: [],
      thumbnailUrl: null
    }
  ]
};

describe('useEditFileSlots', () => {
  it('初期化: メインスロット + バリアントスロットを生成する', () => {
    const { result } = renderHook(() => useEditFileSlots(baseContent));
    expect(result.current.existingSlots).toHaveLength(3);
    expect(result.current.existingSlots[0].kind).toBe('existing-main');
    expect(result.current.existingSlots[0].id).toBe('main');
    expect(result.current.existingSlots[1].kind).toBe('existing-variant');
    expect(result.current.existingSlots[1].contentId).toBe(10);
    expect(result.current.existingSlots[2].contentId).toBe(20);
  });

  it('初期状態: 削除マークなし・変更なし', () => {
    const { result } = renderHook(() => useEditFileSlots(baseContent));
    expect(result.current.existingSlots.every((s) => !s.markedForDeletion)).toBe(true);
    expect(result.current.hasSlotChanges).toBe(false);
    expect(result.current.deletedVariantIds).toHaveLength(0);
  });

  it('markForDeletion でバリアントに削除マークが付く', () => {
    const { result } = renderHook(() => useEditFileSlots(baseContent));
    act(() => result.current.markForDeletion(10));
    const slot = result.current.existingSlots.find((s) => s.contentId === 10);
    expect(slot?.markedForDeletion).toBe(true);
    expect(result.current.hasSlotChanges).toBe(true);
    expect(result.current.deletedVariantIds).toEqual([10]);
  });

  it('restoreVariant で削除マークを解除する', () => {
    const { result } = renderHook(() => useEditFileSlots(baseContent));
    act(() => result.current.markForDeletion(10));
    act(() => result.current.restoreVariant(10));
    const slot = result.current.existingSlots.find((s) => s.contentId === 10);
    expect(slot?.markedForDeletion).toBe(false);
    expect(result.current.hasSlotChanges).toBe(false);
  });

  it('メインスロットに markForDeletion を呼んでも何も変わらない', () => {
    const { result } = renderHook(() => useEditFileSlots(baseContent));
    // main には contentId がないので markForDeletion(undefined) は無視される
    act(() => result.current.markForDeletion(undefined as unknown as number));
    expect(result.current.existingSlots[0].markedForDeletion).toBe(false);
  });

  it('複数バリアントを削除マーク → deletedVariantIds に全て含まれる', () => {
    const { result } = renderHook(() => useEditFileSlots(baseContent));
    act(() => {
      result.current.markForDeletion(10);
      result.current.markForDeletion(20);
    });
    expect(result.current.deletedVariantIds).toContain(10);
    expect(result.current.deletedVariantIds).toContain(20);
  });

  it('バリアントなしのコンテンツでも初期化できる', () => {
    const content = { ...baseContent, childVariants: [] };
    const { result } = renderHook(() => useEditFileSlots(content));
    expect(result.current.existingSlots).toHaveLength(1);
    expect(result.current.existingSlots[0].kind).toBe('existing-main');
  });
});

const mockFile = (name: string) => new File(['x'], name, { type: 'text/plain' });

describe('useEditFileSlots - 新規ファイル追加', () => {
  it('addFilesToExistingSlot でメインスロットに新規ファイルが追加される', () => {
    const { result } = renderHook(() => useEditFileSlots(baseContent));
    act(() => result.current.addFilesToExistingSlot('main', [mockFile('new.zip')]));
    expect(result.current.newFilesPerSlot['main']).toHaveLength(1);
    expect(result.current.newFilesPerSlot['main'][0].name).toBe('new.zip');
  });

  it('addFilesToExistingSlot は複数回呼ぶと追記される', () => {
    const { result } = renderHook(() => useEditFileSlots(baseContent));
    act(() => result.current.addFilesToExistingSlot('main', [mockFile('a.zip')]));
    act(() => result.current.addFilesToExistingSlot('main', [mockFile('b.zip')]));
    expect(result.current.newFilesPerSlot['main']).toHaveLength(2);
  });

  it('removeNewFileFromExistingSlot で新規ファイルを削除できる', () => {
    const { result } = renderHook(() => useEditFileSlots(baseContent));
    act(() =>
      result.current.addFilesToExistingSlot('main', [mockFile('a.zip'), mockFile('b.zip')])
    );
    act(() => result.current.removeNewFileFromExistingSlot('main', 0));
    expect(result.current.newFilesPerSlot['main']).toHaveLength(1);
    expect(result.current.newFilesPerSlot['main'][0].name).toBe('b.zip');
  });

  it('resetExistingSlotChanges で削除マーク + 新規ファイルをリセットする', () => {
    const { result } = renderHook(() => useEditFileSlots(baseContent));
    act(() => result.current.markForDeletion(10));
    act(() => result.current.addFilesToExistingSlot('variant_10', [mockFile('x.zip')]));
    act(() => result.current.resetExistingSlotChanges('variant_10'));
    expect(result.current.existingSlots.find((s) => s.contentId === 10)?.markedForDeletion).toBe(
      false
    );
    expect(result.current.newFilesPerSlot['variant_10'] ?? []).toHaveLength(0);
  });

  it('hasFileChanges: 新規ファイルがあれば true', () => {
    const { result } = renderHook(() => useEditFileSlots(baseContent));
    act(() => result.current.addFilesToExistingSlot('main', [mockFile('new.zip')]));
    expect(result.current.hasFileChanges).toBe(true);
  });

  it('hasFileChanges: 削除マークがあれば true', () => {
    const { result } = renderHook(() => useEditFileSlots(baseContent));
    act(() => result.current.markForDeletion(10));
    expect(result.current.hasFileChanges).toBe(true);
  });

  it('hasFileChanges: 変更なしなら false', () => {
    const { result } = renderHook(() => useEditFileSlots(baseContent));
    expect(result.current.hasFileChanges).toBe(false);
  });

  describe('hasRebuildChanges（ページ番号が変わる = 既存スロットのファイルが変わる時だけ）', () => {
    it('既存スロットへのファイル追加で true', () => {
      const { result } = renderHook(() => useEditFileSlots(baseContent));
      act(() => result.current.addFilesToExistingSlot('main', [mockFile('new.zip')]));
      expect(result.current.hasRebuildChanges).toBe(true);
    });

    it('既存ファイルの削除で true', () => {
      const { result } = renderHook(() => useEditFileSlots(baseContent));
      act(() => result.current.deleteExistingFile('main', 0));
      expect(result.current.hasRebuildChanges).toBe(true);
    });

    it('バリアントの削除だけでは false（hasFileChanges は true）', () => {
      const { result } = renderHook(() => useEditFileSlots(baseContent));
      act(() => result.current.markForDeletion(10));
      expect(result.current.hasFileChanges).toBe(true);
      expect(result.current.hasRebuildChanges).toBe(false);
    });

    it('変更なしなら false', () => {
      const { result } = renderHook(() => useEditFileSlots(baseContent));
      expect(result.current.hasRebuildChanges).toBe(false);
    });
  });

  it('hasFileChanges: deleteExistingFile 後は true', () => {
    const { result } = renderHook(() => useEditFileSlots(baseContent));
    act(() => result.current.deleteExistingFile('main', 0));
    expect(result.current.hasFileChanges).toBe(true);
  });

  it('hasFileChanges: deleteExistingFile 後に restoreExistingFile で false に戻る', () => {
    const { result } = renderHook(() => useEditFileSlots(baseContent));
    act(() => result.current.deleteExistingFile('main', 0));
    act(() => result.current.restoreExistingFile('main', 0));
    expect(result.current.hasFileChanges).toBe(false);
  });

  it('hasFileChanges: deleteExistingEntry 後は true', () => {
    const { result } = renderHook(() => useEditFileSlots(baseContent));
    act(() => result.current.deleteExistingEntry('main', 0, '0001.jpg'));
    expect(result.current.hasFileChanges).toBe(true);
  });

  it('hasFileChanges: deleteExistingEntry 後に restoreExistingEntry で false に戻る', () => {
    const { result } = renderHook(() => useEditFileSlots(baseContent));
    act(() => result.current.deleteExistingEntry('main', 0, '0001.jpg'));
    act(() => result.current.restoreExistingEntry('main', 0, '0001.jpg'));
    expect(result.current.hasFileChanges).toBe(false);
  });
});

describe('useEditFileSlots - 新規バリアントスロット', () => {
  it('addNewVariantSlot で新規バリアントスロットが追加される', () => {
    const { result } = renderHook(() => useEditFileSlots(baseContent));
    act(() => result.current.addNewVariantSlot());
    expect(result.current.newVariantSlots).toHaveLength(1);
  });

  it('removeNewVariantSlot で新規バリアントスロットを削除できる', () => {
    const { result } = renderHook(() => useEditFileSlots(baseContent));
    act(() => result.current.addNewVariantSlot());
    const slotId = result.current.newVariantSlots[0].id;
    act(() => result.current.removeNewVariantSlot(slotId));
    expect(result.current.newVariantSlots).toHaveLength(0);
  });

  it('addFilesToNewVariant で新規バリアントにファイルを追加できる', () => {
    const { result } = renderHook(() => useEditFileSlots(baseContent));
    act(() => result.current.addNewVariantSlot());
    const slotId = result.current.newVariantSlots[0].id;
    act(() => result.current.addFilesToNewVariant(slotId, [mockFile('v.zip')]));
    expect(result.current.newVariantSlots[0].files).toHaveLength(1);
  });

  it('updateNewVariantLabel でラベルを変更できる', () => {
    const { result } = renderHook(() => useEditFileSlots(baseContent));
    act(() => result.current.addNewVariantSlot());
    const slotId = result.current.newVariantSlots[0].id;
    act(() => result.current.updateNewVariantLabel(slotId, '特典版'));
    expect(result.current.newVariantSlots[0].label).toBe('特典版');
  });

  it('allNewFileSlots: main に新規ファイルあり → index 0 に含まれる', () => {
    const { result } = renderHook(() => useEditFileSlots(baseContent));
    act(() => result.current.addFilesToExistingSlot('main', [mockFile('new.zip')]));
    expect(result.current.allNewFileSlots[0].type).toBe('main');
    expect(result.current.allNewFileSlots[0].files).toHaveLength(1);
  });

  it('allNewFileSlots: 新規バリアントのみ → index 0 は空 main, index 1 がバリアント', () => {
    const { result } = renderHook(() => useEditFileSlots(baseContent));
    act(() => result.current.addNewVariantSlot());
    const slotId = result.current.newVariantSlots[0].id;
    act(() => result.current.addFilesToNewVariant(slotId, [mockFile('v.zip')]));
    expect(result.current.allNewFileSlots[0].type).toBe('main');
    expect(result.current.allNewFileSlots[0].files).toHaveLength(0);
    expect(result.current.allNewFileSlots[1].type).toBe('variant');
    expect(result.current.allNewFileSlots[1].files).toHaveLength(1);
  });

  it('allNewFileSlots: 既存バリアントにファイル追加 → allNewFileSlots に existingContentId 付きで含まれる（Issue 3）', () => {
    const { result } = renderHook(() => useEditFileSlots(baseContent));
    const f = mockFile('page2.jpg');
    act(() => result.current.addFilesToExistingSlot('variant_10', [f]));
    const variantSlot = result.current.allNewFileSlots.find((s) => s.id === 'variant_10');
    expect(variantSlot).toBeDefined();
    expect(variantSlot?.files).toHaveLength(1);
    expect(variantSlot?.files[0]).toBe(f);
    expect((variantSlot as { existingContentId?: number })?.existingContentId).toBe(10);
  });

  it('allNewFileSlots: 既存バリアントの削除のみ（ファイル追加なし）でも含まれる', () => {
    const contentWithFiles = {
      ...baseContent,
      childVariants: [
        {
          ...baseContent.childVariants[0],
          files: [{ fileIndex: 0, fileName: '1.cbz', length: 3, fileSize: 1024 }]
        },
        ...baseContent.childVariants.slice(1)
      ]
    };
    const { result } = renderHook(() => useEditFileSlots(contentWithFiles));
    act(() => result.current.deleteExistingFile('variant_10', 0));
    const variantSlot = result.current.allNewFileSlots.find((s) => s.id === 'variant_10');
    expect(variantSlot).toBeDefined();
    expect(variantSlot?.files).toHaveLength(0); // 新規追加ファイルはないが含まれる
    expect((variantSlot as { existingContentId?: number })?.existingContentId).toBe(10);
  });

  it('allNewFileSlots: 変更のない既存バリアントは含まれない', () => {
    const { result } = renderHook(() => useEditFileSlots(baseContent));
    const variantSlot = result.current.allNewFileSlots.find((s) => s.id === 'variant_10');
    expect(variantSlot).toBeUndefined();
  });
});

describe('useEditFileSlots - updateExistingSlotLabel', () => {
  it('メインスロットのラベルを更新できる', () => {
    const { result } = renderHook(() => useEditFileSlots(baseContent));
    act(() => result.current.updateExistingSlotLabel('main', 'new-label'));
    expect(result.current.existingSlots[0].label).toBe('new-label');
  });

  it('バリアントスロットのラベルを更新できる', () => {
    const { result } = renderHook(() => useEditFileSlots(baseContent));
    act(() => result.current.updateExistingSlotLabel('variant_10', 'dlc1'));
    const variant = result.current.existingSlots.find((s) => s.id === 'variant_10');
    expect(variant?.label).toBe('dlc1');
  });
});

describe('useEditFileSlots - deleteExistingFile / restoreExistingFile', () => {
  it('deleteExistingFile でインデックスが deletedExistingFilesPerSlot に記録される', () => {
    const { result } = renderHook(() => useEditFileSlots(baseContent));
    act(() => result.current.deleteExistingFile('main', 0));
    expect(result.current.deletedExistingFilesPerSlot['main']?.has(0)).toBe(true);
  });

  it('restoreExistingFile で削除マークが解除される', () => {
    const { result } = renderHook(() => useEditFileSlots(baseContent));
    act(() => result.current.deleteExistingFile('main', 0));
    act(() => result.current.restoreExistingFile('main', 0));
    expect(result.current.deletedExistingFilesPerSlot['main']?.has(0)).toBe(false);
  });
});

describe('useEditFileSlots - hasDeletedExistingFiles', () => {
  it('初期状態は false', () => {
    const { result } = renderHook(() => useEditFileSlots(baseContent));
    expect(result.current.hasDeletedExistingFiles).toBe(false);
  });

  it('deleteExistingFile 後は true', () => {
    const { result } = renderHook(() => useEditFileSlots(baseContent));
    act(() => result.current.deleteExistingFile('main', 1));
    expect(result.current.hasDeletedExistingFiles).toBe(true);
  });
});

describe('useEditFileSlots - resetExistingSlotChanges と deletedExistingFiles', () => {
  it('resetExistingSlotChanges を呼ぶと deletedExistingFilesPerSlot もリセットされる', () => {
    const { result } = renderHook(() => useEditFileSlots(baseContent));
    act(() => result.current.deleteExistingFile('main', 0));
    act(() => result.current.resetExistingSlotChanges('main'));
    expect(result.current.deletedExistingFilesPerSlot['main']?.size ?? 0).toBe(0);
  });
});

describe('useEditFileSlots - selectedSlotId', () => {
  it('初期状態: selectedSlotId は main スロットの id', () => {
    const { result } = renderHook(() => useEditFileSlots(baseContent));
    expect(result.current.selectedSlotId).toBe('main');
  });

  it('setSelectedSlotId で selectedSlotId を変更できる', () => {
    const { result } = renderHook(() => useEditFileSlots(baseContent));
    act(() => result.current.setSelectedSlotId('variant_10'));
    expect(result.current.selectedSlotId).toBe('variant_10');
  });

  it('selectedVariantFileSlot: main 選択時は null', () => {
    const { result } = renderHook(() => useEditFileSlots(baseContent));
    expect(result.current.selectedVariantFileSlot).toBeNull();
  });

  it('selectedVariantFileSlot: 既存バリアント選択時は FileSlot を返す', () => {
    const { result } = renderHook(() => useEditFileSlots(baseContent));
    act(() => result.current.setSelectedSlotId('variant_10'));
    const slot = result.current.selectedVariantFileSlot;
    expect(slot).not.toBeNull();
    expect(slot?.type).toBe('variant');
    expect(slot?.id).toBe('variant_10');
    expect(slot?.contentTypeId).toBe('manga');
  });

  it('selectedVariantFileSlot: 削除マーク済みバリアント選択時は null', () => {
    const { result } = renderHook(() => useEditFileSlots(baseContent));
    act(() => result.current.markForDeletion(10));
    act(() => result.current.setSelectedSlotId('variant_10'));
    expect(result.current.selectedVariantFileSlot).toBeNull();
  });

  it('selectedVariantFileSlot: 新規バリアント選択時は FileSlot を返す', () => {
    const { result } = renderHook(() => useEditFileSlots(baseContent));
    act(() => result.current.addNewVariantSlot());
    const newSlotId = result.current.newVariantSlots[0].id;
    act(() => result.current.setSelectedSlotId(newSlotId));
    const slot = result.current.selectedVariantFileSlot;
    expect(slot?.type).toBe('variant');
    expect(slot?.id).toBe(newSlotId);
  });

  it('新規バリアント追加時に selectedSlotId が自動的に新しいスロットに切り替わる', async () => {
    const { result } = renderHook(() => useEditFileSlots(baseContent));
    act(() => result.current.addNewVariantSlot());
    const newSlotId = result.current.newVariantSlots[0].id;
    expect(result.current.selectedSlotId).toBe(newSlotId);
  });
});

describe('useEditFileSlots - updateExistingVariantSlot / updateNewVariantSlot', () => {
  it('updateExistingVariantSlot で既存バリアントの contentTypeId を更新できる', () => {
    const { result } = renderHook(() => useEditFileSlots(baseContent));
    act(() => result.current.updateExistingVariantSlot('variant_10', { contentTypeId: 'video' }));
    const slot = result.current.existingSlots.find((s) => s.id === 'variant_10');
    expect(slot?.contentTypeId).toBe('video');
  });

  it('updateExistingVariantSlot で既存バリアントの maturityRatingId を更新できる', () => {
    const { result } = renderHook(() => useEditFileSlots(baseContent));
    act(() => result.current.updateExistingVariantSlot('variant_10', { maturityRatingId: 'r18' }));
    const slot = result.current.existingSlots.find((s) => s.id === 'variant_10');
    expect(slot?.maturityRatingId).toBe('r18');
  });

  it('updateNewVariantSlot で新規バリアントの contentTypeId を更新できる', () => {
    const { result } = renderHook(() => useEditFileSlots(baseContent));
    act(() => result.current.addNewVariantSlot());
    const slotId = result.current.newVariantSlots[0].id;
    act(() => result.current.updateNewVariantSlot(slotId, { contentTypeId: 'audio' }));
    expect(result.current.newVariantSlots[0].contentTypeId).toBe('audio');
  });

  it('allNewFileSlots: 新規バリアントのメタデータ (maturityRatingId) を含む', () => {
    const { result } = renderHook(() => useEditFileSlots(baseContent));
    act(() => result.current.addNewVariantSlot());
    const slotId = result.current.newVariantSlots[0].id;
    act(() =>
      result.current.updateNewVariantSlot(slotId, {
        contentTypeId: 'manga',
        maturityRatingId: 'r18'
      })
    );
    const variantSlot = result.current.allNewFileSlots.find((s) => s.id === slotId);
    expect(variantSlot?.maturityRatingId).toBe('r18');
  });
});

describe('useEditFileSlots - initialVariantFileSlot', () => {
  it('main 選択時は null', () => {
    const { result } = renderHook(() => useEditFileSlots(baseContent));
    expect(result.current.initialVariantFileSlot).toBeNull();
  });

  it('既存バリアント選択時は初期値の FileSlot を返す', () => {
    const content = {
      ...baseContent,
      childVariants: [
        {
          id: 10,
          title: 'コンテンツ',
          label: 'DLC1',
          score: null,
          contentType: 'manga',
          contentTypeId: 'manga',
          maturityRatingId: 'r18',
          creators: [{ id: 1, name: '作者A', roleId: 'writer' }],
          tags: [{ id: 5, name: 'タグA', primaryParentTitle: null }],
          files: [],
          thumbnailUrl: null
        }
      ]
    };
    const { result } = renderHook(() => useEditFileSlots(content));
    act(() => result.current.setSelectedSlotId('variant_10'));
    const slot = result.current.initialVariantFileSlot;
    expect(slot).not.toBeNull();
    expect(slot?.id).toBe('variant_10');
    expect(slot?.contentTypeId).toBe('manga');
    expect(slot?.maturityRatingId).toBe('r18');
    expect(slot?.creators).toEqual([{ id: 1, name: '作者A', roleId: 'writer' }]);
    expect(slot?.tags).toEqual([{ id: 5, name: 'タグA', primaryParentTitle: null }]);
  });

  it('updateExistingVariantSlot で値を変更しても initialVariantFileSlot は変わらない', () => {
    const { result } = renderHook(() => useEditFileSlots(baseContent));
    act(() => result.current.setSelectedSlotId('variant_10'));
    act(() => result.current.updateExistingVariantSlot('variant_10', { contentTypeId: 'audio' }));
    expect(result.current.initialVariantFileSlot?.contentTypeId).toBe('manga');
  });

  it('新規バリアント選択時は null（初期値なし）', () => {
    const { result } = renderHook(() => useEditFileSlots(baseContent));
    act(() => result.current.addNewVariantSlot());
    const newSlotId = result.current.newVariantSlots[0].id;
    act(() => result.current.setSelectedSlotId(newSlotId));
    expect(result.current.initialVariantFileSlot).toBeNull();
  });
});

describe('useEditFileSlots - hasSlotLabelChanges', () => {
  it('初期状態は false', () => {
    const { result } = renderHook(() => useEditFileSlots(baseContent));
    expect(result.current.hasSlotLabelChanges).toBe(false);
  });

  it('メインスロットのラベルを変更すると true', () => {
    const { result } = renderHook(() => useEditFileSlots(baseContent));
    act(() => result.current.updateExistingSlotLabel('main', '変更後ラベル'));
    expect(result.current.hasSlotLabelChanges).toBe(true);
  });

  it('バリアントスロットのラベルを変更すると true', () => {
    const { result } = renderHook(() => useEditFileSlots(baseContent));
    act(() => result.current.updateExistingSlotLabel('variant_10', '変更後'));
    expect(result.current.hasSlotLabelChanges).toBe(true);
  });

  it('変更後に元の値に戻すと false', () => {
    const { result } = renderHook(() => useEditFileSlots(baseContent));
    act(() => result.current.updateExistingSlotLabel('main', '変更後'));
    act(() => result.current.updateExistingSlotLabel('main', 'メインスロット'));
    expect(result.current.hasSlotLabelChanges).toBe(false);
  });

  it('バリアントなしコンテンツでもメインラベル変更を検知する', () => {
    const content = { ...baseContent, childVariants: [] };
    const { result } = renderHook(() => useEditFileSlots(content));
    act(() => result.current.updateExistingSlotLabel('main', '変更'));
    expect(result.current.hasSlotLabelChanges).toBe(true);
  });
});

describe('useEditFileSlots - hasVariantMetaChanges', () => {
  it('初期状態は false', () => {
    const { result } = renderHook(() => useEditFileSlots(baseContent));
    expect(result.current.hasVariantMetaChanges).toBe(false);
  });

  it('contentTypeId を変更すると true', () => {
    const { result } = renderHook(() => useEditFileSlots(baseContent));
    act(() => result.current.updateExistingVariantSlot('variant_10', { contentTypeId: 'video' }));
    expect(result.current.hasVariantMetaChanges).toBe(true);
  });

  it('maturityRatingId を変更すると true', () => {
    const { result } = renderHook(() => useEditFileSlots(baseContent));
    act(() => result.current.updateExistingVariantSlot('variant_10', { maturityRatingId: 'r18' }));
    expect(result.current.hasVariantMetaChanges).toBe(true);
  });

  it('creators を追加すると true', () => {
    const { result } = renderHook(() => useEditFileSlots(baseContent));
    act(() =>
      result.current.updateExistingVariantSlot('variant_10', {
        creators: [{ id: 1, name: '作者A', roleId: 'author' }]
      })
    );
    expect(result.current.hasVariantMetaChanges).toBe(true);
  });

  it('tags を追加すると true', () => {
    const { result } = renderHook(() => useEditFileSlots(baseContent));
    act(() =>
      result.current.updateExistingVariantSlot('variant_10', { tags: [{ id: 5, name: 'タグA' }] })
    );
    expect(result.current.hasVariantMetaChanges).toBe(true);
  });

  it('変更後に元の値に戻すと false', () => {
    const { result } = renderHook(() => useEditFileSlots(baseContent));
    act(() => result.current.updateExistingVariantSlot('variant_10', { contentTypeId: 'video' }));
    act(() => result.current.updateExistingVariantSlot('variant_10', { contentTypeId: 'manga' }));
    expect(result.current.hasVariantMetaChanges).toBe(false);
  });

  it('バリアントなしコンテンツでは常に false', () => {
    const content = { ...baseContent, childVariants: [] };
    const { result } = renderHook(() => useEditFileSlots(content));
    expect(result.current.hasVariantMetaChanges).toBe(false);
  });

  it('setVariantThumbnail（ファイル指定）で true になる', () => {
    const { result } = renderHook(() => useEditFileSlots(baseContent));
    act(() => {
      result.current.setVariantThumbnail('variant_10', new File(['img'], 'thumb.jpg'), 'blob:img');
    });
    expect(result.current.hasVariantMetaChanges).toBe(true);
  });

  it('setVariantThumbnailFromPage（ページ指定）で true になる（Issue 2）', () => {
    const { result } = renderHook(() => useEditFileSlots(baseContent));
    expect(result.current.hasVariantMetaChanges).toBe(false);
    act(() => {
      result.current.setVariantThumbnailFromPage(
        'variant_10',
        2,
        '/api/contents/10/page/2?q=light'
      );
    });
    // thumbnailFile=undefined / thumbnailPageRef=2 → dirty と見なす
    expect(result.current.hasVariantMetaChanges).toBe(true);
  });
});

describe('useEditFileSlots - isSlotLabelModified', () => {
  it('初期状態は false（main スロット）', () => {
    const { result } = renderHook(() => useEditFileSlots(baseContent));
    expect(result.current.isSlotLabelModified('main')).toBe(false);
  });

  it('メインスロットのラベルを変更すると true', () => {
    const { result } = renderHook(() => useEditFileSlots(baseContent));
    act(() => result.current.updateExistingSlotLabel('main', '変更後ラベル'));
    expect(result.current.isSlotLabelModified('main')).toBe(true);
  });

  it('バリアントスロットのラベルを変更すると true', () => {
    const { result } = renderHook(() => useEditFileSlots(baseContent));
    act(() => result.current.updateExistingSlotLabel('variant_10', '変更後'));
    expect(result.current.isSlotLabelModified('variant_10')).toBe(true);
  });

  it('変更後に元の値に戻すと false', () => {
    const { result } = renderHook(() => useEditFileSlots(baseContent));
    act(() => result.current.updateExistingSlotLabel('main', '変更後'));
    act(() => result.current.updateExistingSlotLabel('main', 'メインスロット'));
    expect(result.current.isSlotLabelModified('main')).toBe(false);
  });

  it('存在しないスロット ID は false', () => {
    const { result } = renderHook(() => useEditFileSlots(baseContent));
    expect(result.current.isSlotLabelModified('nonexistent')).toBe(false);
  });
});

describe('useEditFileSlots - resetExistingSlotLabel', () => {
  it('ラベルを初期値に戻す', () => {
    const { result } = renderHook(() => useEditFileSlots(baseContent));
    act(() => result.current.updateExistingSlotLabel('main', '変更後'));
    act(() => result.current.resetExistingSlotLabel('main'));
    expect(result.current.existingSlots[0].label).toBe('メインスロット');
  });

  it('ラベルリセット後は isSlotLabelModified が false', () => {
    const { result } = renderHook(() => useEditFileSlots(baseContent));
    act(() => result.current.updateExistingSlotLabel('main', '変更後'));
    act(() => result.current.resetExistingSlotLabel('main'));
    expect(result.current.isSlotLabelModified('main')).toBe(false);
  });

  it('ラベルのみリセット（新規ファイルは保持される）', () => {
    const { result } = renderHook(() => useEditFileSlots(baseContent));
    const file = new File([''], 'test.zip');
    act(() => result.current.addFilesToExistingSlot('main', [file]));
    act(() => result.current.updateExistingSlotLabel('main', '変更後'));
    act(() => result.current.resetExistingSlotLabel('main'));
    expect(result.current.existingSlots[0].label).toBe('メインスロット');
    expect(result.current.newFilesPerSlot['main']).toHaveLength(1);
  });
});

describe('useEditFileSlots - resetExistingSlotChanges label リセット', () => {
  it('resetExistingSlotChanges はラベルをリセットしない', () => {
    const { result } = renderHook(() => useEditFileSlots(baseContent));
    act(() => result.current.updateExistingSlotLabel('main', '変更後'));
    act(() => result.current.resetExistingSlotChanges('main'));
    expect(result.current.existingSlots[0].label).toBe('変更後');
    expect(result.current.isSlotLabelModified('main')).toBe(true);
  });
});

const mangaContent: Pick<typeof baseContent, 'label' | 'files' | 'childVariants'> = {
  label: 'テスト',
  files: [{ fileIndex: 0, fileName: 'book.cbz', length: null, fileSize: null }],
  childVariants: []
};

describe('useEditFileSlots - addFilesToExistingSlot バリデーション', () => {
  it('manga スロットに既存アーカイブがあるとき新規アーカイブ追加でエラー', () => {
    const setError = vi.fn();
    const { result } = renderHook(() =>
      useEditFileSlots(mangaContent, { contentTypeId: 'manga', setError })
    );
    const archive = new File(['data'], 'new.cbz', { type: 'application/zip' });
    act(() => result.current.addFilesToExistingSlot('main', [archive]));
    expect(setError).toHaveBeenCalledWith(
      'アーカイブファイルが既にセットされています。追加はできません'
    );
    expect(result.current.newFilesPerSlot['main'] ?? []).toHaveLength(0);
  });

  it('manga スロットに新規アーカイブ追加済みのとき2つ目でエラー', () => {
    const setError = vi.fn();
    const noArchiveContent = { label: null, files: [], childVariants: [] };
    const { result } = renderHook(() =>
      useEditFileSlots(noArchiveContent, { contentTypeId: 'manga', setError })
    );
    const first = new File(['data'], 'first.cbz');
    const second = new File(['data'], 'second.cbz');
    act(() => result.current.addFilesToExistingSlot('main', [first]));
    act(() => result.current.addFilesToExistingSlot('main', [second]));
    expect(setError).toHaveBeenLastCalledWith(
      'アーカイブファイルが既にセットされています。追加はできません'
    );
    expect(result.current.newFilesPerSlot['main']).toHaveLength(1);
  });

  it('files（書庫を複数持てる形式）では既にアーカイブがあってもアーカイブを追加できる', () => {
    const setError = vi.fn();
    const { result } = renderHook(() =>
      useEditFileSlots(mangaContent, { contentTypeId: 'files', setError })
    );
    const file = new File(['data'], 'audio.cbz');
    act(() => result.current.addFilesToExistingSlot('main', [file]));
    expect(setError).not.toHaveBeenCalledWith(expect.any(String));
    expect(result.current.newFilesPerSlot['main']).toHaveLength(1);
  });
});

describe('useEditFileSlots - 新規バリアントのサムネイル', () => {
  it('setNewVariantThumbnail で thumbnailFile / thumbnailPreview がセットされる', () => {
    const { result } = renderHook(() => useEditFileSlots(baseContent));
    act(() => result.current.addNewVariantSlot());
    const slotId = result.current.newVariantSlots[0].id;
    const file = new File(['img'], 'thumb.jpg', { type: 'image/jpeg' });
    act(() => result.current.setNewVariantThumbnail!(slotId, file, 'blob:preview'));
    const slot = result.current.newVariantSlots[0];
    expect(slot.thumbnailFile).toBe(file);
    expect(slot.thumbnailPreview).toBe('blob:preview');
  });

  it('setNewVariantThumbnail でエントリ名も保存される', () => {
    const { result } = renderHook(() => useEditFileSlots(baseContent));
    act(() => result.current.addNewVariantSlot());
    const slotId = result.current.newVariantSlots[0].id;
    const file = new File(['img'], 'entry.jpg');
    act(() => result.current.setNewVariantThumbnail!(slotId, file, 'blob:x', 'archive/entry.jpg'));
    expect(result.current.newVariantSlots[0].thumbnailEntryName).toBe('archive/entry.jpg');
  });

  it('clearNewVariantThumbnail でサムネがクリアされる', () => {
    const { result } = renderHook(() => useEditFileSlots(baseContent));
    act(() => result.current.addNewVariantSlot());
    const slotId = result.current.newVariantSlots[0].id;
    const file = new File(['img'], 'thumb.jpg');
    act(() => result.current.setNewVariantThumbnail!(slotId, file, 'blob:preview'));
    act(() => result.current.clearNewVariantThumbnail!(slotId));
    const slot = result.current.newVariantSlots[0];
    expect(slot.thumbnailFile).toBeNull();
    expect(slot.thumbnailPreview).toBeUndefined();
  });

  it('resetNewVariantThumbnail でサムネが undefined にリセットされる', () => {
    const { result } = renderHook(() => useEditFileSlots(baseContent));
    act(() => result.current.addNewVariantSlot());
    const slotId = result.current.newVariantSlots[0].id;
    const file = new File(['img'], 'thumb.jpg');
    act(() => result.current.setNewVariantThumbnail!(slotId, file, 'blob:preview'));
    act(() => result.current.resetNewVariantThumbnail!(slotId));
    expect(result.current.newVariantSlots[0].thumbnailFile).toBeUndefined();
  });

  it('removeFileFromNewVariant でサムネ元ファイルを削除するとサムネがクリアされる', () => {
    const { result } = renderHook(() => useEditFileSlots(baseContent));
    act(() => result.current.addNewVariantSlot());
    const slotId = result.current.newVariantSlots[0].id;
    const imgFile = new File(['img'], 'photo.jpg', { type: 'image/jpeg' });
    act(() => result.current.addFilesToNewVariant(slotId, [imgFile]));
    act(() => result.current.setNewVariantThumbnail!(slotId, imgFile, 'blob:preview'));
    act(() => result.current.removeFileFromNewVariant(slotId, 0));
    const slot = result.current.newVariantSlots[0];
    expect(slot.thumbnailFile).toBeNull();
    expect(slot.thumbnailPreview).toBeUndefined();
  });

  it('removeFileFromNewVariant でサムネと無関係のファイルを削除してもサムネは保持される', () => {
    const { result } = renderHook(() => useEditFileSlots(baseContent));
    act(() => result.current.addNewVariantSlot());
    const slotId = result.current.newVariantSlots[0].id;
    const thumb = new File(['img'], 'thumb.jpg');
    const other = new File(['x'], 'other.jpg');
    act(() => result.current.addFilesToNewVariant(slotId, [thumb, other]));
    act(() => result.current.setNewVariantThumbnail!(slotId, thumb, 'blob:preview'));
    act(() => result.current.removeFileFromNewVariant(slotId, 1)); // other を削除
    expect(result.current.newVariantSlots[0].thumbnailFile).toBe(thumb);
  });

  it('allNewFileSlots の新規バリアント要素が thumbnailFile を含む', () => {
    const { result } = renderHook(() => useEditFileSlots(baseContent));
    act(() => result.current.addNewVariantSlot());
    const slotId = result.current.newVariantSlots[0].id;
    const imgFile = new File(['img'], 'photo.jpg');
    const thumb = new File(['img'], 'thumb.jpg');
    act(() => result.current.addFilesToNewVariant(slotId, [imgFile]));
    act(() => result.current.setNewVariantThumbnail!(slotId, thumb, 'blob:preview'));
    const variantSlot = result.current.allNewFileSlots.find((s) => s.id === slotId);
    expect(variantSlot?.thumbnailFile).toBe(thumb);
  });

  it('selectedVariantFileSlot (新規バリアント選択時) が thumbnailPreview を返す', () => {
    const { result } = renderHook(() => useEditFileSlots(baseContent));
    act(() => result.current.addNewVariantSlot());
    const slotId = result.current.newVariantSlots[0].id;
    const file = new File(['img'], 'thumb.jpg');
    act(() => result.current.setNewVariantThumbnail!(slotId, file, 'blob:preview'));
    const slot = result.current.selectedVariantFileSlot;
    expect(slot?.id).toBe(slotId);
    expect(slot?.thumbnailPreview).toBe('blob:preview');
    expect(slot?.thumbnailFile).toBe(file);
  });
});

describe('useEditFileSlots - addFilesToNewVariant バリデーション', () => {
  const noArchiveContent = { label: null, files: [], childVariants: [] };

  it('新規バリアント (contentTypeId=空) + 親 manga のとき、アーカイブ2つ同時ドロップは拒否される', () => {
    const setError = vi.fn();
    const { result } = renderHook(() =>
      useEditFileSlots(noArchiveContent, {
        contentTypeId: 'manga',
        masterData: testMasterData,
        setError
      })
    );
    act(() => result.current.addNewVariantSlot());
    const slotId = result.current.newVariantSlots[0].id;
    const first = new File(['data'], 'first.cbz');
    const second = new File(['data'], 'second.cbz');
    act(() => result.current.addFilesToNewVariant(slotId, [first, second]));
    expect(setError).toHaveBeenCalledWith('アーカイブファイルは1つだけ追加できます');
    expect(result.current.newVariantSlots[0].files).toHaveLength(0);
  });

  it('新規バリアント (contentTypeId=空) + 親 manga のとき、アーカイブ追加済み状態で追加はエラー', () => {
    const setError = vi.fn();
    const { result } = renderHook(() =>
      useEditFileSlots(noArchiveContent, {
        contentTypeId: 'manga',
        masterData: testMasterData,
        setError
      })
    );
    act(() => result.current.addNewVariantSlot());
    const slotId = result.current.newVariantSlots[0].id;
    const first = new File(['data'], 'first.cbz');
    const second = new File(['data'], 'second.cbz');
    act(() => result.current.addFilesToNewVariant(slotId, [first]));
    act(() => result.current.addFilesToNewVariant(slotId, [second]));
    // 親フォールバックなし（空 contentType ブランチ）で判定するため追加ページと同じメッセージになる
    expect(setError).toHaveBeenLastCalledWith('アーカイブファイルは1つだけ追加できます');
    expect(result.current.newVariantSlots[0].files).toHaveLength(1);
  });

  it('新規バリアント (contentTypeId=空) + 親 video のとき、画像ファイルを追加できる', () => {
    // 退行確認: 親 video にフォールバックすると jpg が拒否される
    const setError = vi.fn();
    const { result } = renderHook(() =>
      useEditFileSlots(noArchiveContent, {
        contentTypeId: 'video',
        masterData: testMasterData,
        setError
      })
    );
    act(() => result.current.addNewVariantSlot());
    const slotId = result.current.newVariantSlots[0].id;
    const jpg = new File(['data'], 'cover.jpg');
    act(() => result.current.addFilesToNewVariant(slotId, [jpg]));
    expect(setError).not.toHaveBeenCalledWith(expect.any(String));
    expect(result.current.newVariantSlots[0].files).toHaveLength(1);
  });

  it('新規バリアント (contentTypeId=空) + 親 video のとき、cbz を追加できる', () => {
    // 退行確認: 親 video にフォールバックすると cbz が拒否される
    const setError = vi.fn();
    const { result } = renderHook(() =>
      useEditFileSlots(noArchiveContent, {
        contentTypeId: 'video',
        masterData: testMasterData,
        setError
      })
    );
    act(() => result.current.addNewVariantSlot());
    const slotId = result.current.newVariantSlots[0].id;
    const cbz = new File(['data'], 'book.cbz');
    act(() => result.current.addFilesToNewVariant(slotId, [cbz]));
    expect(setError).not.toHaveBeenCalledWith(expect.any(String));
    expect(result.current.newVariantSlots[0].files).toHaveLength(1);
  });

  it('バリアント固有の contentTypeId が優先される (親 manga / バリアント files ならアーカイブ2つ許可)', () => {
    const setError = vi.fn();
    const { result } = renderHook(() =>
      useEditFileSlots(noArchiveContent, { contentTypeId: 'manga', setError })
    );
    act(() => result.current.addNewVariantSlot());
    const slotId = result.current.newVariantSlots[0].id;
    act(() => result.current.updateNewVariantSlot(slotId, { contentTypeId: 'files' }));
    const first = new File(['data'], 'a.zip');
    const second = new File(['data'], 'b.zip');
    act(() => result.current.addFilesToNewVariant(slotId, [first, second]));
    expect(setError).not.toHaveBeenCalledWith(expect.any(String));
    expect(result.current.newVariantSlots[0].files).toHaveLength(2);
  });
});

describe('useEditFileSlots - addFilesToExistingSlot: validateFileDrop 統合（masterData あり）', () => {
  const emptyContent = { label: null, files: [], childVariants: [] };

  it('video スロットに PDF をドロップすると拒否される', () => {
    const setError = vi.fn();
    const { result } = renderHook(() =>
      useEditFileSlots(emptyContent, {
        contentTypeId: 'video',
        masterData: testMasterData,
        setError
      })
    );
    const pdf = new File(['data'], 'movie.pdf', { type: 'application/pdf' });
    act(() => result.current.addFilesToExistingSlot('main', [pdf]));
    expect(setError).toHaveBeenCalledWith(expect.stringContaining('この作品形式では'));
    expect(result.current.newFilesPerSlot['main'] ?? []).toHaveLength(0);
  });

  it('video スロットに cbz をドロップすると拒否される', () => {
    const setError = vi.fn();
    const { result } = renderHook(() =>
      useEditFileSlots(emptyContent, {
        contentTypeId: 'video',
        masterData: testMasterData,
        setError
      })
    );
    const cbz = new File(['data'], 'book.cbz');
    act(() => result.current.addFilesToExistingSlot('main', [cbz]));
    expect(setError).toHaveBeenCalledWith(expect.stringContaining('この作品形式では'));
    expect(result.current.newFilesPerSlot['main'] ?? []).toHaveLength(0);
  });

  it('video スロットに mp4 をドロップすると追加される', () => {
    const setError = vi.fn();
    const { result } = renderHook(() =>
      useEditFileSlots(emptyContent, {
        contentTypeId: 'video',
        masterData: testMasterData,
        setError
      })
    );
    const mp4 = new File(['data'], 'movie.mp4', { type: 'video/mp4' });
    act(() => result.current.addFilesToExistingSlot('main', [mp4]));
    expect(setError).not.toHaveBeenCalledWith(expect.any(String));
    expect(result.current.newFilesPerSlot['main']).toHaveLength(1);
  });

  it('既存バリアントのファイルを全削除後は、親 video でも cbz を追加できる（再用途化）', () => {
    // 退行確認: 全削除後に親 contentTypeId へフォールバックすると cbz が弾かれる
    const setError = vi.fn();
    const variantWithCbz = {
      label: null,
      files: [],
      childVariants: [
        {
          id: 10,
          title: 'T',
          label: 'V1',
          score: null,
          contentType: 'manga',
          contentTypeId: 'manga',
          maturityRatingId: 'all',
          creators: [],
          tags: [],
          files: [{ fileIndex: 0, fileName: 'book.cbz', length: null, fileSize: null }],
          thumbnailUrl: null
        }
      ]
    };
    const { result } = renderHook(() =>
      useEditFileSlots(variantWithCbz, {
        contentTypeId: 'video',
        masterData: testMasterData,
        setError
      })
    );
    // 既存 cbz を削除マーク（スロットが実質空になる）
    act(() => result.current.deleteExistingFile('variant_10', 0));
    // 全削除後に新しい cbz を追加できること（再用途化・制約なし）
    const newCbz = new File(['data'], 'new.cbz');
    act(() => result.current.addFilesToExistingSlot('variant_10', [newCbz]));
    expect(setError).not.toHaveBeenCalledWith(expect.any(String));
    expect(result.current.newFilesPerSlot['variant_10']).toHaveLength(1);
  });

  it('既存 mp4 スロットに pdf をドロップすると拒否される（種別混在）', () => {
    const setError = vi.fn();
    const mp4Content = {
      label: null,
      files: [{ fileIndex: 0, fileName: 'movie.mp4', length: null, fileSize: null }],
      childVariants: []
    };
    const { result } = renderHook(() =>
      useEditFileSlots(mp4Content, { contentTypeId: 'video', masterData: testMasterData, setError })
    );
    const pdf = new File(['data'], 'doc.pdf');
    act(() => result.current.addFilesToExistingSlot('main', [pdf]));
    expect(setError).toHaveBeenCalledWith(expect.any(String));
    expect(result.current.newFilesPerSlot['main'] ?? []).toHaveLength(0);
  });
});

describe('useEditFileSlots - addFilesToNewVariant: validateFileDrop 統合（masterData あり）', () => {
  const emptyContent = { label: null, files: [], childVariants: [] };

  it('video バリアントに PDF をドロップすると拒否される', () => {
    const setError = vi.fn();
    const { result } = renderHook(() =>
      useEditFileSlots(emptyContent, { masterData: testMasterData, setError })
    );
    act(() => result.current.addNewVariantSlot());
    const slotId = result.current.newVariantSlots[0].id;
    act(() => result.current.updateNewVariantSlot(slotId, { contentTypeId: 'video' }));
    const pdf = new File(['data'], 'doc.pdf');
    act(() => result.current.addFilesToNewVariant(slotId, [pdf]));
    expect(setError).toHaveBeenCalledWith(expect.stringContaining('この作品形式では'));
    expect(result.current.newVariantSlots[0].files).toHaveLength(0);
  });

  it('voice バリアントに mp4 をドロップすると拒否される', () => {
    const setError = vi.fn();
    const { result } = renderHook(() =>
      useEditFileSlots(emptyContent, { masterData: testMasterData, setError })
    );
    act(() => result.current.addNewVariantSlot());
    const slotId = result.current.newVariantSlots[0].id;
    act(() => result.current.updateNewVariantSlot(slotId, { contentTypeId: 'voice' }));
    const mp4 = new File(['data'], 'movie.mp4');
    act(() => result.current.addFilesToNewVariant(slotId, [mp4]));
    expect(setError).toHaveBeenCalledWith(expect.stringContaining('この作品形式では'));
    expect(result.current.newVariantSlots[0].files).toHaveLength(0);
  });
});

describe('useEditFileSlots - selectedVariantCompatibleContentTypes', () => {
  const contentWithVariantFiles = {
    label: 'main',
    files: [],
    childVariants: [
      {
        id: 10,
        title: 'DLC',
        label: 'DLC1',
        score: null,
        contentType: 'manga',
        contentTypeId: 'manga',
        maturityRatingId: 'all',
        creators: [],
        tags: [],
        files: [{ fileIndex: 0, fileName: 'book.cbz', length: null, fileSize: null }],
        thumbnailUrl: null
      }
    ]
  };

  it('masterData 未指定のとき undefined を返す', () => {
    const { result } = renderHook(() => useEditFileSlots(contentWithVariantFiles));
    act(() => result.current.setSelectedSlotId('variant_10'));
    expect(result.current.selectedVariantCompatibleContentTypes).toBeUndefined();
  });

  it('main 選択時は undefined を返す', () => {
    const { result } = renderHook(() =>
      useEditFileSlots(contentWithVariantFiles, { masterData: testMasterData })
    );
    // デフォルトは main
    expect(result.current.selectedVariantCompatibleContentTypes).toBeUndefined();
  });

  it('既存バリアント選択時: cbz ファイルから manga と files を返す', () => {
    const { result } = renderHook(() =>
      useEditFileSlots(contentWithVariantFiles, { masterData: testMasterData })
    );
    act(() => result.current.setSelectedSlotId('variant_10'));
    const ids = result.current.selectedVariantCompatibleContentTypes?.map((c) => c.id);
    expect(ids).toContain('manga');
    expect(ids).toContain('files');
    expect(ids).not.toContain('video');
    expect(ids).not.toContain('voice');
  });

  it('既存バリアント: cbz 削除 + 新規 mp4 追加後は video と files を返す', () => {
    const { result } = renderHook(() =>
      useEditFileSlots(contentWithVariantFiles, { masterData: testMasterData })
    );
    act(() => result.current.setSelectedSlotId('variant_10'));
    // cbz (fileIndex=0) を削除マーク
    act(() => result.current.deleteExistingFile('variant_10', 0));
    // mp4 を新規追加
    const mp4 = new File(['data'], 'movie.mp4');
    act(() => result.current.addFilesToExistingSlot('variant_10', [mp4]));
    const ids = result.current.selectedVariantCompatibleContentTypes?.map((c) => c.id);
    expect(ids).toContain('video');
    expect(ids).toContain('files');
    expect(ids).not.toContain('manga');
  });

  it('既存バリアント: ファイルなし → 全作品形式を返す', () => {
    const noFileContent = {
      label: 'main',
      files: [],
      childVariants: [
        {
          id: 10,
          title: 'DLC',
          label: 'DLC1',
          score: null,
          contentType: 'manga',
          contentTypeId: 'manga',
          maturityRatingId: 'all',
          creators: [],
          tags: [],
          files: [],
          thumbnailUrl: null
        }
      ]
    };
    const { result } = renderHook(() =>
      useEditFileSlots(noFileContent, { masterData: testMasterData })
    );
    act(() => result.current.setSelectedSlotId('variant_10'));
    expect(result.current.selectedVariantCompatibleContentTypes).toEqual(
      testMasterData.contentTypes
    );
  });

  it('新規バリアント選択時は undefined を返す（slot.files から VariantBasicFields が算出）', () => {
    const { result } = renderHook(() =>
      useEditFileSlots(contentWithVariantFiles, { masterData: testMasterData })
    );
    act(() => result.current.addNewVariantSlot());
    const newSlotId = result.current.newVariantSlots[0].id;
    act(() => result.current.setSelectedSlotId(newSlotId));
    expect(result.current.selectedVariantCompatibleContentTypes).toBeUndefined();
  });

  // 既存バリアントは finalize 済みで保存レイアウトが確定しているため、
  // 拡張子から算出した候補をさらに厳格グループで絞る（manga は image を選べない）
  it('既存バリアント: cbz の manga バリアントは cg を残し image を除く', () => {
    const imageMasterData: MasterData = {
      ...testMasterData,
      contentTypes: [
        { id: 'manga', name: '漫画' },
        { id: 'cg', name: 'CG集' },
        { id: 'image', name: '画像' }
      ],
      archiveTypeAssignments: [
        { contentTypeId: 'manga', archiveTypeId: 'cbz', isDefault: true },
        { contentTypeId: 'cg', archiveTypeId: 'cbz', isDefault: false },
        { contentTypeId: 'image', archiveTypeId: 'cbz', isDefault: false }
      ]
    };
    const { result } = renderHook(() =>
      useEditFileSlots(contentWithVariantFiles, { masterData: imageMasterData })
    );
    act(() => result.current.setSelectedSlotId('variant_10'));
    const ids = result.current.selectedVariantCompatibleContentTypes?.map((c) => c.id);
    expect(ids).toEqual(['manga', 'cg']);
  });
});
