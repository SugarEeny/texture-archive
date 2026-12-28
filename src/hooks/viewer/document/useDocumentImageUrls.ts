/**
 * 責務: epub 挿絵 Blob（model.images）から objectURL を生成し、imageKey→URL の Map を返す。
 * 利用元: useDocumentViewerOrchestrator（→ DocumentBlocks）
 * 依存: URL.createObjectURL / revokeObjectURL
 * 注意: model 単位で useMemo し、URL 生成→エフェクト cleanup で revoke（メモリリーク防止）。
 *       setState を使わないため set-state-in-effect 誤検知を回避する。txt では空 Map。
 */
import { useEffect, useMemo } from 'react';
import type { DocumentModel } from '../../../utils/document/documentModel';

export function useDocumentImageUrls(model: DocumentModel | null): ReadonlyMap<string, string> {
  const urls = useMemo(() => {
    const map = new Map<string, string>();
    if (model) for (const [key, blob] of model.images) map.set(key, URL.createObjectURL(blob));
    return map;
  }, [model]);

  useEffect(() => {
    return () => {
      for (const url of urls.values()) URL.revokeObjectURL(url);
    };
  }, [urls]);

  return urls;
}
