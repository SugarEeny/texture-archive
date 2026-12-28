import { describe, expect, it } from 'vitest';
import { toUploadTaskDto, type UploadTaskRow } from './uploadTaskDto';

function row(over: Partial<UploadTaskRow> = {}): UploadTaskRow {
  return {
    id: 'id-1',
    userId: 'u1',
    usernameSnapshot: '旧名',
    user: { username: '現名' },
    contentId: 7,
    titleSnapshot: '旧題',
    content: { title: '現題', thumbnailPath: 'thumb.webp' },
    contentTypeId: 'manga',
    mode: 'create',
    status: 'completed',
    progress: 100,
    errorMessage: null,
    errorCode: null,
    fileCount: 2,
    totalBytes: 3_000_000_000n,
    slotsJson: JSON.stringify([
      { type: 'main', label: null, files: [{ name: 'a', size: 1 }], omittedCount: 0 }
    ]),
    startedAt: new Date('2026-11-01T00:00:00Z'),
    heartbeatAt: new Date('2026-11-01T00:01:00Z'),
    finishedAt: new Date('2026-11-01T00:02:00Z'),
    ...over
  };
}

describe('toUploadTaskDto', () => {
  it('BigInt を Number にし、日時を ISO 文字列にする（2 GiB 超でも欠けない）', () => {
    const dto = toUploadTaskDto(row());
    expect(dto.totalBytes).toBe(3_000_000_000);
    expect(dto.startedAt).toBe('2026-11-01T00:00:00.000Z');
    expect(dto.finishedAt).toBe('2026-11-01T00:02:00.000Z');
  });

  it('作品・ユーザーが残っていれば live の値を使う', () => {
    const dto = toUploadTaskDto(row());
    expect(dto.title).toBe('現題');
    expect(dto.username).toBe('現名');
    expect(dto.thumbnailUrl).toBe('/api/media/7/thumbnail');
  });

  it('消えていればスナップショットへ落ち、サムネイルは null', () => {
    const dto = toUploadTaskDto(row({ user: null, userId: null, content: null, contentId: null }));
    expect(dto.title).toBe('旧題');
    expect(dto.username).toBe('旧名');
    expect(dto.thumbnailUrl).toBeNull();
  });

  it('作品にサムネイルが無ければ null', () => {
    const dto = toUploadTaskDto(row({ content: { title: 't', thumbnailPath: null } }));
    expect(dto.thumbnailUrl).toBeNull();
  });

  it('bookmarkResultJson を読んで DTO に出す。無い・壊れていれば null', () => {
    const result = {
      carried: { sameName: 1, hash: 0, singleFile: 0 },
      deleted: 0,
      deletedItems: [],
      carriedItems: [],
      others: { carried: 0, deleted: 0 }
    };
    expect(
      toUploadTaskDto(row({ bookmarkResultJson: JSON.stringify(result) })).bookmarkResult
    ).toEqual(result);
    expect(toUploadTaskDto(row()).bookmarkResult).toBeNull();
    expect(toUploadTaskDto(row({ bookmarkResultJson: '{oops' })).bookmarkResult).toBeNull();
    expect(toUploadTaskDto(row({ bookmarkResultJson: '{"carried":1}' })).bookmarkResult).toBeNull();
  });

  it('slots の JSON が壊れていれば空配列', () => {
    expect(toUploadTaskDto(row({ slotsJson: '{oops' })).slots).toEqual([]);
    expect(toUploadTaskDto(row({ slotsJson: '[{"type":"x"}]' })).slots).toEqual([]);
  });

  it('slots をパースして返す', () => {
    expect(toUploadTaskDto(row()).slots).toHaveLength(1);
  });
});
