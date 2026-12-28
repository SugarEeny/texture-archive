import { describe, it, expect, vi } from 'vitest';
import type { CollectedDialogContext } from '../../utils/collected/collectedTypes';
import type { MetadataPatch } from '../../utils/fileMetadata/applyMetadataImport';
import { applyCollectedFilesAndThumbnail } from './applyCollectedFilesAndThumbnail';

const sets = [
  {
    collectedId: 7,
    setId: 5,
    kind: 'images' as const,
    fileCount: 3,
    totalBytes: 30,
    status: 'ready' as const
  }
];
const context = {
  collectedId: 7,
  platformName: 'P',
  externalId: 'E',
  fileSets: sets
} as unknown as CollectedDialogContext;
const plan = { main: 5, variants: [] };
const patch = { thumbnailUrl: '/ext/thumb' } as unknown as MetadataPatch;

function setup(over: Partial<Parameters<typeof applyCollectedFilesAndThumbnail>[0]> = {}) {
  const file = new File(['x'], 't.png');
  const deps = {
    onImportFiles: vi.fn().mockResolvedValue(null),
    setThumbnailFromFile: vi.fn(),
    fetchThumbnail: vi.fn().mockResolvedValue(file),
    createPreviewUrl: vi.fn().mockReturnValue('blob:x')
  };
  const args = { patch, context, extras: undefined, ...deps, ...over };
  return { deps, args, file };
}

describe('applyCollectedFilesAndThumbnail', () => {
  // 何も選ばない確定でも、前回載せたこの採録の束を外せるよう、空の計画で呼ぶ（詳細は取りに行かない）
  it('何も選ばなくても束の一覧があれば空の計画で呼び、拡張のサムネイルだけ入れる', async () => {
    const { deps, args, file } = setup();
    expect(await applyCollectedFilesAndThumbnail(args)).toEqual([]);
    expect(deps.onImportFiles).toHaveBeenCalledWith(
      expect.objectContaining({ plan: { main: null, variants: [] }, sets })
    );
    expect(deps.fetchThumbnail).toHaveBeenCalledWith('/ext/thumb');
    expect(deps.setThumbnailFromFile).toHaveBeenCalledWith(file, 'blob:x');
  });

  it('importPlan があれば束を先に載せ、サムネイルはその後に入れる', async () => {
    const { deps, args } = setup({ extras: { importPlan: plan } as never });
    const order: string[] = [];
    deps.onImportFiles.mockImplementation(async () => {
      order.push('files');
      return null;
    });
    deps.setThumbnailFromFile.mockImplementation(() => order.push('thumb'));
    await applyCollectedFilesAndThumbnail(args);
    expect(deps.onImportFiles).toHaveBeenCalledWith({
      collectedId: 7,
      platformName: 'P',
      externalId: 'E',
      plan,
      sets
    });
    expect(order).toEqual(['files', 'thumb']);
  });

  it('束の一覧が無い（作品ファイルの無い採録）なら、何も選ばない確定では呼ばない', async () => {
    const { deps, args } = setup({ context: { ...context, fileSets: undefined } });
    await applyCollectedFilesAndThumbnail(args);
    expect(deps.onImportFiles).not.toHaveBeenCalled();
  });

  it('作品ファイルの失敗メッセージを返す', async () => {
    const { deps, args } = setup({ extras: { importPlan: plan } as never });
    deps.onImportFiles.mockResolvedValue('失敗しました');
    expect(await applyCollectedFilesAndThumbnail(args)).toEqual(['失敗しました']);
  });

  it('束の一覧（context.fileSets）が無くても plan を渡す（sets は空）', async () => {
    const { deps, args } = setup({
      extras: { importPlan: plan } as never,
      context: { ...context, fileSets: undefined }
    });
    await applyCollectedFilesAndThumbnail(args);
    expect(deps.onImportFiles).toHaveBeenCalledWith(expect.objectContaining({ plan, sets: [] }));
  });

  it("thumbnailSource が 'files' なら作品ファイルの 1 枚目を取る", async () => {
    const { deps, args } = setup({ extras: { thumbnailSource: 'files' } as never });
    await applyCollectedFilesAndThumbnail(args);
    expect(deps.fetchThumbnail).toHaveBeenCalledWith(
      expect.stringContaining('/inbox/collected/7/files/0')
    );
  });

  it('サムネイルを取得できなければ問題を返し、入れない', async () => {
    const { deps, args } = setup();
    deps.fetchThumbnail.mockResolvedValue(null);
    expect(await applyCollectedFilesAndThumbnail(args)).toEqual([
      '採録のサムネイルを取得できませんでした'
    ]);
    expect(deps.setThumbnailFromFile).not.toHaveBeenCalled();
  });

  it('サムネイルの口が無ければ取得しない', async () => {
    const { deps, args } = setup({ setThumbnailFromFile: undefined });
    await applyCollectedFilesAndThumbnail(args);
    expect(deps.fetchThumbnail).not.toHaveBeenCalled();
  });
});
