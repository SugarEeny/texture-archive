import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react';
import type { ExtractedMetadata } from '../../utils/fileMetadata/types';
import { extractFileMetadata } from '../../utils/fileMetadata/extractFileMetadata';

export interface MetadataSlotInput {
  id: string;
  files: File[];
  contentTypeId: string;
}

export type MetadataExtractor = (files: File[]) => Promise<ExtractedMetadata | null>;

interface Params {
  slots: MetadataSlotInput[];
  /** 差し替え可能（テストでは実ファイル I/O の代わりを渡す） */
  extract?: MetadataExtractor;
  /** 聞くことがあるか。解析できなくても形式や必須項目のために開くことがある */
  shouldAutoOpen: (metadata: ExtractedMetadata | null, slot: MetadataSlotInput) => boolean;
}

interface CachedResult {
  key: string;
  metadata: ExtractedMetadata | null;
}

/**
 * 再解析するかの鍵。作品形式は解析結果に影響しない（役割は resolveCreatorRoles が
 * 後段で導出する）ので入れない。File インスタンスは再生成されるので名前とサイズで見る
 */
function analysisKey(slot: MetadataSlotInput): string {
  return slot.files.map((f) => `${f.name}:${f.size}`).join('|');
}

/**
 * スロットごとにファイル埋め込みメタデータを解析し、取り込みダイアログの開閉を司る。
 *
 * - 解析はファイル構成が変わったときだけ。同じ構成では一度しかしない
 * - 自動オープンはスロットごとに一度だけ。ファイルを足しても、作品形式を変えても開き直さない
 *   （形式を変えるたびに出ると画面の他の操作を塞ぐ。役割を見直したい時は手動で開く）
 * - まだ自動で開いていないスロットは、作品形式が変わったときに判定し直す
 * - スロットを空にすると記憶を捨てる（入れ直せばまた開く）
 */
export function useFileMetadataImport({
  slots,
  extract = extractFileMetadata,
  shouldAutoOpen
}: Params) {
  const [results, setResults] = useState<Record<string, CachedResult>>({});
  const [openSlotId, setOpenSlotId] = useState<string | null>(null);
  const [analyzingCount, setAnalyzingCount] = useState(0);
  /** スロット id → 自動オープンを判定済みの作品形式 */
  const autoOpenedRef = useRef<Map<string, string>>(new Map());
  /** 自動で開いたことのあるスロット id（ファイル構成を入れ直すまで二度と自動では開かない） */
  const openedRef = useRef<Set<string>>(new Set());

  const analyzePending = useEffectEvent(async (signal: { cancelled: boolean }) => {
    // useEffectEvent は呼び出し時点の最新 results を閉じ込める。await を跨ぐと古くなるので
    // ループ内の逐次更新はローカルに積む
    let known = results;
    for (const slot of slots) {
      if (slot.files.length === 0) {
        // 空にしたら記憶ごと捨てる。入れ直したときにまた聞けるようにするため
        autoOpenedRef.current.delete(slot.id);
        openedRef.current.delete(slot.id);
        if (known[slot.id]) {
          known = { ...known };
          delete known[slot.id];
          setResults(known);
        }
        continue;
      }

      const key = analysisKey(slot);
      if (known[slot.id]?.key === key) continue;

      setAnalyzingCount((n) => n + 1);
      const metadata = await extract(slot.files).catch(() => null);
      setAnalyzingCount((n) => n - 1);
      if (signal.cancelled) return;

      known = { ...known, [slot.id]: { key, metadata } };
      setResults(known);
    }
  });

  // 構成が変わったときだけ走らせる（slots 配列の identity は毎レンダー変わるため署名で見る）
  const analysisSignature = slots.map((s) => `${s.id}=${analysisKey(s)}`).join(';');
  useEffect(() => {
    const signal = { cancelled: false };
    void analyzePending(signal);
    return () => {
      signal.cancelled = true;
    };
  }, [analysisSignature]);

  const evaluateAutoOpen = useEffectEvent(() => {
    for (const slot of slots) {
      if (slot.files.length === 0) continue;
      // 解析待ちのあいだに判定すると、取り込める値を見落として開かずに終わる
      const cached = results[slot.id];
      if (!cached || cached.key !== analysisKey(slot)) continue;
      if (openedRef.current.has(slot.id)) continue;

      const shown = autoOpenedRef.current.get(slot.id);
      if (shown !== undefined) {
        if (shown === slot.contentTypeId) continue;
        // 拡張子からの推測が後から確定しただけ。開き直すと二度出たようにしか見えない
        if (shown === '') {
          autoOpenedRef.current.set(slot.id, slot.contentTypeId);
          continue;
        }
      }

      autoOpenedRef.current.set(slot.id, slot.contentTypeId);
      if (shouldAutoOpen(cached.metadata, slot)) {
        openedRef.current.add(slot.id);
        setOpenSlotId(slot.id);
        return;
      }
    }
  });

  // 解析が終わったとき / 作品形式が変わったときだけ聞き直す（開いたことのあるスロットは除く）。
  // フォームの入力を依存に入れないので、あとから欄を空にしても勝手には開かない
  const openSignature = slots.map((s) => `${s.id}=${s.contentTypeId}=${s.files.length}`).join(';');
  useEffect(() => {
    evaluateAutoOpen();
  }, [openSignature, results]);

  const resultFor = useCallback(
    (slotId: string): ExtractedMetadata | null => results[slotId]?.metadata ?? null,
    [results]
  );

  const openFor = useCallback((slotId: string) => setOpenSlotId(slotId), []);
  const close = useCallback(() => setOpenSlotId(null), []);

  /**
   * 「このスロットはこの作品形式で確認済み」と伝える。ダイアログ自身が形式を
   * 変えるため、これを伝えないと閉じた直後に「形式が変わった」と見なして開き直す
   */
  const acknowledge = useCallback((slotId: string, contentTypeId: string) => {
    autoOpenedRef.current.set(slotId, contentTypeId);
  }, []);

  return {
    openSlotId,
    metadata: openSlotId ? (results[openSlotId]?.metadata ?? null) : null,
    isAnalyzing: analyzingCount > 0,
    resultFor,
    openFor,
    acknowledge,
    close
  };
}
