import { useState, useEffect, useRef, useCallback } from 'react';
import type { ReactNode } from 'react';
import Uppy from '@uppy/core';
import Tus from '@uppy/tus';
import type { FileSlot } from '../utils/fileUtils';
import { loadPersistedJobs, savePersistedJobs } from './uploadQueuePersistence';
import { invalidateCache } from '../hooks/useContentsCache';
import { uploadVariantThumbnails } from './uploadVariantThumbnails';
import { readFinalizeStream } from './finalizeStreamClient';
import { UploadQueueContext } from './UploadQueueContext';
import { getUploadMode } from '../hooks/useUploadMode';
import { getUploadChecksum } from '../hooks/useUploadChecksum';
import {
  UPLOAD_CHUNK_SIZE,
  applyChunkChecksumHeader,
  shouldRetryChecksum
} from '../utils/uploadChecksum';
import { createPlainUploader, type PlainUploader, type PlainUploadTarget } from './plainUploader';
import { extractUploadErrorMessage } from '../utils/uploadErrorMessage';
import { api } from '../services/api';
import { stageCollectedSlots } from './stageCollectedSlots';
import {
  createJob,
  buildSlotsPayload,
  applyUppyProgress,
  markUploading,
  markFinalizing,
  markFailed,
  applyFinalizeProgress,
  attachFiles,
  retryFailed,
  pauseUploading,
  resumePaused,
  removeJob,
  dropDeletedContentJobs,
  type UploadJob,
  type UploadStatus,
  buildTusFiles,
  type EnqueueParams,
  hasActiveTransfer
} from './uploadQueueJobs';
import { apiFetch } from '../services/apiFetch';
import { registerReloadBlocker } from '../utils/reloadGuard';
import { useUploadStallWatchdog } from '../hooks/useUploadStallWatchdog';
import { useUploadTaskHeartbeat } from '../hooks/useUploadTaskHeartbeat';
import { buildCreateUploadTaskBody } from './uploadTaskPayload';
import { recordUploadTaskCreated, recordUploadTaskEvent } from './uploadTaskRecorder';
import { notifyContentsDeleted, subscribeContentsDeleted } from '../utils/contentDeletionBus';

// awaiting_resume / failed は staging が残っている可能性があるので abort-upload を呼ぶ
const ABORT_ON_DISMISS_STATUSES: UploadStatus[] = ['awaiting_resume', 'failed'];

export function UploadQueueProvider({ children }: { children: ReactNode }) {
  const [jobs, setJobs] = useState<UploadJob[]>(() => loadPersistedJobs());
  const uppyRef = useRef<Uppy | null>(null);
  const plainUploaderRef = useRef<PlainUploader | null>(null);
  const jobsRef = useRef<UploadJob[]>(jobs);
  const isProcessingRef = useRef(false);
  // stall watchdog: 直近のバイト進捗時刻・自動キック回数・処理中ジョブID
  const lastProgressAtRef = useRef<number>(Date.now());
  const stallKickCountRef = useRef(0);
  const currentJobIdRef = useRef<string | null>(null);
  // tus-js-client の onError で捕まえた直近のサーバー本文メッセージ（ジョブ開始時にリセット）
  const lastUploadErrorRef = useRef<string | null>(null);
  // 取り消したジョブ。Uppy は cancelAll で消えたアップロードを「失敗なし」で返し、plain は
  // AbortError で投げるので、転送の後で見分けて仕上げにも失敗にも進めない
  const cancelledJobIdsRef = useRef(new Set<string>());

  useEffect(() => {
    jobsRef.current = jobs;
  }, [jobs]);

  // jobs が変わるたびに localStorage へ保存
  useEffect(() => {
    savePersistedJobs(jobs);
  }, [jobs]);

  // Uppy シングルトンの初期化
  useEffect(() => {
    const uppy = new Uppy({ autoProceed: false }).use(Tus, {
      endpoint: '/api/upload',
      chunkSize: UPLOAD_CHUNK_SIZE,
      retryDelays: [0, 1000, 3000, 5000],
      storeFingerprintForResuming: true,
      removeFingerprintOnSuccess: true,
      // デフォルト20は接続過多になりやすいため妥当な同時実行数に抑える
      limit: 3,
      // 設定 ON（既定）時のみ per-chunk SHA-256 を Upload-Checksum ヘッダに付与
      onBeforeRequest: async (req, file) => {
        if (getUploadChecksum()) await applyChunkChecksumHeader(req, file);
      },
      // 破損チャンク検出時のサーバ応答 460 を再送可能扱いにする（既存 retryDelays を流用）
      onShouldRetry: shouldRetryChecksum,
      // サーバーの日本語メッセージ（413/507 等）を ref に控える。processJob の throw で使う
      onError: (err) => {
        const body = 'originalResponse' in err ? err.originalResponse?.getBody() : undefined;
        lastUploadErrorRef.current = extractUploadErrorMessage(body);
      }
    });

    uppy.on('progress', (progress: number) => {
      lastProgressAtRef.current = Date.now();
      stallKickCountRef.current = 0;
      setJobs((prev) => applyUppyProgress(prev, progress));
    });

    uppyRef.current = uppy;

    return () => {
      uppy.destroy();
      uppyRef.current = null;
    };
  }, []);

  useUploadStallWatchdog({
    currentJobIdRef,
    uppyRef,
    jobsRef,
    lastProgressAtRef,
    stallKickCountRef
  });
  useUploadTaskHeartbeat(jobs);

  // 完全削除した作品の失敗・再選択待ちのジョブは再試行の行き先が無いので外す。
  // 記録（UploadTask）は failed のまま残す（行の「破棄」と同じ扱い）
  useEffect(
    () =>
      subscribeContentsDeleted((ids, { permanent }) => {
        if (!permanent) return;
        const { abortContentIds } = dropDeletedContentJobs(jobsRef.current, ids);
        if (abortContentIds.length === 0) return;
        for (const id of abortContentIds) {
          fetch(`/api/contents/${id}/abort-upload`, { method: 'DELETE' }).catch(() => {});
        }
        setJobs((prev) => dropDeletedContentJobs(prev, ids).jobs);
      }),
    []
  );

  // beforeunload: uploading / finalizing 中のみアラート表示
  useEffect(() => {
    const handler = (e: BeforeUnloadEvent) => {
      if (hasActiveTransfer(jobsRef.current)) e.preventDefault();
    };
    window.addEventListener('beforeunload', handler);
    // iOS Safari / PWA は beforeunload の確認を出さないため、引っ張って更新はこちらを見て止める
    const unregister = registerReloadBlocker('uploading', () => hasActiveTransfer(jobsRef.current));
    return () => {
      window.removeEventListener('beforeunload', handler);
      unregister();
    };
  }, []);

  // キュー直列処理
  useEffect(() => {
    if (isProcessingRef.current) return;

    const pendingJob = jobs.find((j) => j.status === 'pending');
    if (!pendingJob) return;

    isProcessingRef.current = true;

    const processJob = async (job: UploadJob) => {
      setJobs((prev) => markUploading(prev, job.id));
      recordUploadTaskEvent(job.id, { type: 'started' });
      let finalizeBegan = false;
      // 前のジョブの失敗メッセージが今回の成功に紛れ込まないようリセットする
      lastUploadErrorRef.current = null;
      const mode = getUploadMode();

      try {
        // 採録の作品ファイル（束）を staging へ置く。大きな手元ファイルを送る前に
        // 「束が入れ替わった」409 を検出するため TUS / plain より前に呼ぶ
        const staged = await stageCollectedSlots(api, job);
        if (staged.alreadyImported) {
          recordUploadTaskEvent(job.id, { type: 'already_imported' });
          invalidateCache();
          setJobs((prev) => removeJob(prev, job.id));
          return;
        }

        const hasFiles = job.fileSlots.some((s) => s.files.length > 0);

        if (hasFiles && mode === 'tus' && uppyRef.current) {
          // stall watchdog は tus モード専用（plain は単一POSTのためチャンク境界が無い）
          currentJobIdRef.current = job.id;
          lastProgressAtRef.current = Date.now();
          stallKickCountRef.current = 0;

          const uppy = uppyRef.current;
          uppy.cancelAll();

          // 再開の指紋を作品ごとに分ける（buildTusFiles の注記）
          for (const input of buildTusFiles(job)) uppy.addFile(input);

          const uploadResult = await uppy.upload();

          if (!uploadResult || (uploadResult.failed && uploadResult.failed.length > 0)) {
            throw new Error(lastUploadErrorRef.current ?? 'アップロードに失敗しました');
          }
        } else if (hasFiles && mode === 'plain') {
          const targets: PlainUploadTarget[] = job.fileSlots.flatMap((slot, idx) =>
            slot.files.map((file) => ({ file, contentId: job.contentId, slotIndex: idx }))
          );
          const uploader = createPlainUploader(targets, (percent) => {
            setJobs((prev) => applyUppyProgress(prev, percent));
          });
          plainUploaderRef.current = uploader;
          await uploader.start();
          plainUploaderRef.current = null;
        }

        if (cancelledJobIdsRef.current.has(job.id)) return;

        // finalize: uploading 完了後にステータスを finalizing に切り替える
        setJobs((prev) => markFinalizing(prev, job.id));
        finalizeBegan = true;

        const resp = await fetch(`/api/contents/${job.contentId}/finalize`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contentTypeId: job.contentTypeId,
            slots: buildSlotsPayload(job),
            // サーバーが finalizing / completed / failed を記録へ書く鍵（ジョブ id = タスク id）
            uploadTaskId: job.id
          })
        });

        const finalizeResult = await readFinalizeStream(resp, (fp) => {
          setJobs((prev) => applyFinalizeProgress(prev, job.id, fp));
        });

        if (!finalizeResult.success) {
          throw new Error(finalizeResult.error || 'ファイルの配置に失敗しました');
        }

        if (finalizeResult.variantIds?.length) {
          await uploadVariantThumbnails(finalizeResult.variantIds, job.fileSlots);
        }

        // ContentFile は finalize 中に逐次生成されるため、完了後に一覧キャッシュを
        // 無効化して全トラック/サムネが揃った状態を再取得させる
        invalidateCache();
        setJobs((prev) => removeJob(prev, job.id));
      } catch (err) {
        if (cancelledJobIdsRef.current.has(job.id)) return;
        // 失敗時も部分生成された ContentFile と一覧を同期する
        invalidateCache();
        // finalize に入った後の失敗はサーバーが書く。転送の失敗だけここで申告する
        if (!finalizeBegan) {
          recordUploadTaskEvent(job.id, {
            type: 'upload_failed',
            message: err instanceof Error ? err.message : String(err)
          });
        }
        setJobs((prev) => markFailed(prev, job.id, err));
      } finally {
        cancelledJobIdsRef.current.delete(job.id);
        currentJobIdRef.current = null;
        plainUploaderRef.current = null;
        isProcessingRef.current = false;
      }
    };

    processJob(pendingJob);
  }, [jobs]);

  const enqueueUpload = useCallback((params: EnqueueParams) => {
    // 記録は副作用なので updater の外で（StrictMode の二重実行で 2 回送らない）
    const job = createJob(params);
    setJobs((prev) => [...prev, job]);
    recordUploadTaskCreated(buildCreateUploadTaskBody(job));
  }, []);

  // リロード後にユーザがファイルを再選択したときに呼ぶ
  const attachFilesToJob = useCallback((jobId: string, fileSlots: FileSlot[]) => {
    setJobs((prev) => attachFiles(prev, jobId, fileSlots));
    // 記録が failed（放棄など）で残っていれば開き直す。それ以外ならサーバーは無視する
    recordUploadTaskEvent(jobId, { type: 'retried' });
  }, []);

  const retryJob = useCallback((jobId: string) => {
    setJobs((prev) => retryFailed(prev, jobId));
    recordUploadTaskEvent(jobId, { type: 'retried' });
  }, []);

  const dismissJob = useCallback((jobId: string) => {
    // 再選択待ちの破棄は取り消し扱い。失敗したジョブの破棄は記録上 failed のまま残す
    if (jobsRef.current.find((j) => j.id === jobId)?.status === 'awaiting_resume') {
      recordUploadTaskEvent(jobId, { type: 'cancelled' });
    }
    setJobs((prev) => {
      const job = prev.find((j) => j.id === jobId);
      if (job && ABORT_ON_DISMISS_STATUSES.includes(job.status)) {
        fetch(`/api/contents/${job.contentId}/abort-upload`, { method: 'DELETE' }).catch(() => {
          // クリーンアップ失敗はサイレントに無視（ユーザ体験を妨げない）
        });
      }
      return removeJob(prev, jobId);
    });
  }, []);

  const pauseJob = useCallback((jobId: string) => {
    if (uppyRef.current) uppyRef.current.pauseAll();
    plainUploaderRef.current?.pause();
    if (jobsRef.current.find((j) => j.id === jobId)?.status === 'uploading') {
      recordUploadTaskEvent(jobId, { type: 'paused' });
    }
    setJobs((prev) => pauseUploading(prev, jobId));
  }, []);

  const resumeJob = useCallback((jobId: string) => {
    lastProgressAtRef.current = Date.now();
    stallKickCountRef.current = 0;
    if (jobsRef.current.find((j) => j.id === jobId)?.status === 'paused') {
      recordUploadTaskEvent(jobId, { type: 'resumed' });
    }
    setJobs((prev) => resumePaused(prev, jobId));
    if (uppyRef.current) uppyRef.current.resumeAll();
    plainUploaderRef.current?.resume();
  }, []);

  const cancelJob = useCallback(async (jobId: string, opts: { deleteContent?: boolean } = {}) => {
    const job = jobsRef.current.find((j) => j.id === jobId);
    if (!job) return;

    // 止める前に印を付ける（止めた瞬間に processJob の続きが走る）
    cancelledJobIdsRef.current.add(jobId);
    if (uppyRef.current) uppyRef.current.cancelAll();
    plainUploaderRef.current?.cancel();

    await fetch(`/api/contents/${job.contentId}/abort-upload`, { method: 'DELETE' }).catch(
      () => {}
    );

    // 完全削除より先に cancelled を届ける。進行中の記録が残っているとサーバーが削除を 409 で止める
    const recorded = recordUploadTaskEvent(jobId, { type: 'cancelled' });
    if (opts.deleteContent) {
      await recorded;
      const deleted = await apiFetch(`/api/contents/${job.contentId}/permanent`, {
        method: 'DELETE'
      }).then(
        (res) => res.ok,
        () => false
      );
      invalidateCache();
      // 再生キュー・ミニプレイヤーからも外させる
      if (deleted) notifyContentsDeleted([job.contentId], { permanent: true });
    }

    setJobs((prev) => removeJob(prev, jobId));
  }, []);

  return (
    <UploadQueueContext.Provider
      value={{
        jobs,
        enqueueUpload,
        attachFilesToJob,
        retryJob,
        dismissJob,
        pauseJob,
        resumeJob,
        cancelJob
      }}
    >
      {children}
    </UploadQueueContext.Provider>
  );
}
