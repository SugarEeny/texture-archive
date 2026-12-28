/**
 * 責務: TUS を経由しない単一 POST でのアップロード実行（サーバ側 /api/upload-plain）。
 * Safari の keep-alive 再利用に起因するチャンク境界でのストールを避けるため、
 * ファイル全体を1本の連続リクエストで送る。tus と異なり途中再開はできず、
 * pause 中断後の resume は当該ファイルを先頭から再送する。
 * ファイルの実サイズを expectedSize として常に付与し、サーバー側で書き込み完了後の
 * サイズ照合（途中切れ・欠損の検知）を行わせる。
 */

export interface PlainUploadTarget {
  file: File;
  contentId: number;
  slotIndex: number;
}

export interface PlainUploader {
  start: () => Promise<void>;
  pause: () => void;
  resume: () => void;
  cancel: () => void;
}

/** 複数ファイルの合計進捗（0-100）を、各ファイルの現在ロード済みバイト数から算出する純粋関数 */
export function computeAggregateProgress(fileSizes: number[], loadedBytes: number[]): number {
  const total = fileSizes.reduce((a, b) => a + b, 0);
  if (total === 0) return 100;
  const loaded = loadedBytes.reduce((a, b) => a + b, 0);
  return Math.min(100, Math.round((loaded / total) * 100));
}

type UploadOutcome = 'done' | 'paused';

export function createPlainUploader(
  targets: PlainUploadTarget[],
  onProgress: (percent: number) => void
): PlainUploader {
  const fileSizes = targets.map((t) => t.file.size);
  const loadedBytes = targets.map(() => 0);
  let currentXhr: XMLHttpRequest | null = null;
  let cancelled = false;
  let paused = false;
  let resumeSignal: (() => void) | null = null;

  const reportProgress = () => onProgress(computeAggregateProgress(fileSizes, loadedBytes));

  const waitForResume = (): Promise<void> =>
    new Promise((resolve) => {
      resumeSignal = resolve;
    });

  const uploadOne = (index: number): Promise<UploadOutcome> =>
    new Promise((resolve, reject) => {
      const target = targets[index];
      const xhr = new XMLHttpRequest();
      currentXhr = xhr;
      const params = new URLSearchParams({
        contentId: String(target.contentId),
        slotIndex: String(target.slotIndex),
        filename: target.file.name,
        expectedSize: String(target.file.size)
      });
      xhr.open('POST', `/api/upload-plain?${params.toString()}`);
      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable) {
          loadedBytes[index] = e.loaded;
          reportProgress();
        }
      };
      xhr.onload = () => {
        currentXhr = null;
        if (xhr.status >= 200 && xhr.status < 300) {
          loadedBytes[index] = fileSizes[index];
          reportProgress();
          resolve('done');
        } else {
          reject(new Error(`アップロードに失敗しました (status=${xhr.status})`));
        }
      };
      xhr.onerror = () => {
        currentXhr = null;
        reject(new Error('アップロードに失敗しました'));
      };
      xhr.onabort = () => {
        currentXhr = null;
        if (paused) {
          resolve('paused');
        } else {
          reject(new DOMException('cancelled', 'AbortError'));
        }
      };
      xhr.send(target.file);
    });

  const start = async (): Promise<void> => {
    for (let i = 0; i < targets.length; i++) {
      if (cancelled) throw new DOMException('cancelled', 'AbortError');
      let outcome = await uploadOne(i);
      while (outcome === 'paused') {
        loadedBytes[i] = 0;
        reportProgress();
        await waitForResume();
        if (cancelled) throw new DOMException('cancelled', 'AbortError');
        outcome = await uploadOne(i);
      }
    }
  };

  return {
    start,
    pause: () => {
      paused = true;
      currentXhr?.abort();
    },
    resume: () => {
      paused = false;
      resumeSignal?.();
      resumeSignal = null;
    },
    cancel: () => {
      cancelled = true;
      currentXhr?.abort();
      resumeSignal?.();
      resumeSignal = null;
    }
  };
}
