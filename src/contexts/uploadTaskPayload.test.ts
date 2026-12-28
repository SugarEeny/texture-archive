import { describe, it, expect } from 'vitest';
import { buildCreateUploadTaskBody, buildUploadTaskSlots } from './uploadTaskPayload';
import { createJob } from './uploadQueueJobs';
import type { FileSlot } from '../utils/fileUtils';

function slot(over: Partial<FileSlot> = {}): FileSlot {
  return { id: 's', type: 'main', files: [], label: '', contentTypeId: 'manga', ...over };
}
function file(name: string, size: number): File {
  return new File([new Uint8Array(size)], name);
}
function job(slots: FileSlot[]) {
  return createJob({
    contentId: 7,
    contentTitle: '作品',
    fileSlots: slots,
    contentTypeId: 'manga'
  });
}

describe('buildUploadTaskSlots', () => {
  it('File から名前とサイズを取り、空ラベルは null', () => {
    const slots = buildUploadTaskSlots(
      job([slot({ files: [file('a.cbz', 10), file('b.cbz', 5)] })])
    );
    expect(slots).toEqual([
      {
        type: 'main',
        label: null,
        files: [
          { name: 'a.cbz', size: 10 },
          { name: 'b.cbz', size: 5 }
        ],
        omittedCount: 0
      }
    ]);
  });

  it('File が無ければ fileMetas（リロード後の再開）から取る', () => {
    const slots = buildUploadTaskSlots(
      job([
        slot({
          type: 'variant',
          label: 'English',
          fileMetas: [{ name: 'm.zip', size: 9, lastModified: 1, type: '' }]
        })
      ])
    );
    expect(slots[0]).toMatchObject({
      type: 'variant',
      label: 'English',
      files: [{ name: 'm.zip', size: 9 }]
    });
  });

  it('採録の束は collected に件数と合計を載せる', () => {
    const slots = buildUploadTaskSlots(
      job([
        slot({
          collectedFiles: {
            collectedId: 1,
            setId: 2,
            kind: 'images',
            fileCount: 30,
            totalBytes: 1000,
            exts: ['png'],
            platformName: 'p',
            externalId: 'e'
          }
        })
      ])
    );
    expect(slots[0].files).toEqual([]);
    expect(slots[0].collected).toEqual({ kind: 'images', fileCount: 30, totalBytes: 1000 });
  });

  it('1 スロット 200 件で打ち切り、超えた分は omittedCount', () => {
    const files = Array.from({ length: 230 }, (_, i) => file(`${i}.png`, 1));
    const slots = buildUploadTaskSlots(job([slot({ files })]));
    expect(slots[0].files).toHaveLength(200);
    expect(slots[0].omittedCount).toBe(30);
  });
});

describe('buildCreateUploadTaskBody', () => {
  it('ジョブの鍵と全ファイル（打ち切り前）の合計サイズを渡す', () => {
    const files = Array.from({ length: 230 }, (_, i) => file(`${i}.png`, 2));
    const j = job([
      slot({ files }),
      slot({
        type: 'variant',
        collectedFiles: {
          collectedId: 1,
          setId: 2,
          kind: 'images',
          fileCount: 3,
          totalBytes: 100,
          exts: [],
          platformName: 'p',
          externalId: 'e'
        }
      })
    ]);
    const body = buildCreateUploadTaskBody(j);
    expect(body).toMatchObject({
      id: j.id,
      contentId: 7,
      title: '作品',
      contentTypeId: 'manga',
      mode: 'create',
      totalBytes: 230 * 2 + 100,
      startedAt: j.createdAt.toISOString()
    });
    expect(body.slots).toHaveLength(2);
  });
});
