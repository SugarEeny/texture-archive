import { useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';

export const IMPORT_STEPS = ['scan', 'match', 'import'] as const;
export type ImportStepKey = (typeof IMPORT_STEPS)[number];

/**
 * 責務: いまの段階と、絞り込んでいる走査を URL（?step / ?scan）に持つ
 * 利用元: InboxFoldersPage
 * 依存: react-router
 * 注意: 段階を移るときは、ほかの検索パラメータ（SP の詳細の ?id）を持ち越さない。
 */
export function useImportStepParam() {
  const [searchParams, setSearchParams] = useSearchParams();
  const stepParam = searchParams.get('step');
  const step = IMPORT_STEPS.find((key) => key === stepParam) ?? null;
  const scanParam = Number(searchParams.get('scan'));
  const scanId = Number.isInteger(scanParam) && scanParam > 0 ? scanParam : null;

  const goTo = useCallback(
    (next: ImportStepKey, nextScanId: number | null = null) =>
      setSearchParams({
        step: next,
        ...(nextScanId === null ? {} : { scan: String(nextScanId) })
      }),
    [setSearchParams]
  );
  return { step, scanId, goTo };
}
