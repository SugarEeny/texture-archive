/**
 * 責務: 文章コンテンツのファイル取得（GET /contents/:id/document/file）とパース
 *       （loadDocument 経由、パーサは動的 import）を行い、ドキュメントモデルを提供する。
 * 利用元: useDocumentViewerOrchestrator（DocumentViewerBody）
 * 依存: services/apiFetch / utils/document/loadDocument（loadDocument / preloadParser）
 *       / utils/logger
 * 注意: file は呼び出し側で useMemo された安定参照を渡すこと（effect の依存に直接使うため）。
 *       アンマウント・依存変化時は cancelled フラグで結果を破棄する。
 *       本文ダウンロードとパーサ chunk の import は Promise.all で並行する。両方 await する
 *       ため preload 失敗も既存 catch で error state に落ち、unhandled rejection にならない。
 */
import { useEffect, useState } from 'react';
import { API_BASE } from '../../../services/api/http';
import { apiFetch } from '../../../services/apiFetch';
import type { DocumentFileRef } from '../../../utils/document/documentFile';
import type { DocumentModel } from '../../../utils/document/documentModel';
import { loadDocument, preloadParser } from '../../../utils/document/loadDocument';
import { logger } from '../../../utils/logger';

export interface DocumentSourceState {
  model: DocumentModel | null;
  isLoading: boolean;
  error: string | null;
}

export function useDocumentSource(
  contentId: number,
  file: DocumentFileRef | null
): DocumentSourceState {
  const [state, setState] = useState<DocumentSourceState>({
    model: null,
    isLoading: file !== null,
    error: null
  });

  useEffect(() => {
    if (!file) {
      setState({ model: null, isLoading: false, error: null });
      return;
    }
    let cancelled = false;
    setState({ model: null, isLoading: true, error: null });
    (async () => {
      try {
        // ダウンロードとパーサ chunk の取得は独立なので並行する（kind はダウンロード前に確定済み）
        const [res] = await Promise.all([
          apiFetch(`${API_BASE}/contents/${contentId}/document/file?fileIndex=${file.fileIndex}`),
          preloadParser(file.kind)
        ]);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const model = await loadDocument(file.kind, await res.blob());
        if (!cancelled) setState({ model, isLoading: false, error: null });
      } catch (e) {
        if (cancelled) return;
        logger.error('useDocumentSource', 'ドキュメントの読み込みに失敗しました', {
          contentId,
          fileIndex: file.fileIndex,
          error: String(e)
        });
        setState({ model: null, isLoading: false, error: '本文の読み込みに失敗しました' });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [contentId, file]);

  return state;
}
