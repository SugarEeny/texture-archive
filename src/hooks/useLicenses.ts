/**
 * 責務: 「このアプリについて」のライセンスの一覧と全文を、必要になったときに読む。
 * 利用元: LicensesModal
 * 依存: services/licenses
 * 注意: 結果は鍵（どれを読んだか）と一緒に持ち、今の鍵と違えば読み込み中とみなす。
 *       選び直した直後に前の全文が見えるのを防ぐ。
 */
import { useEffect, useState } from 'react';
import { fetchLicenseIndex, fetchLicenseText } from '@/services/licenses';
import type { LicenseIndex } from '@/types/licenses';
import { logger } from '@/utils/logger';

export type LoadState<T> =
  { status: 'idle' } | { status: 'loading' } | { status: 'error' } | { status: 'ready'; value: T };

const IDLE = { status: 'idle' } as const;
const LOADING = { status: 'loading' } as const;
const ERROR = { status: 'error' } as const;

/** load はモジュールレベルの関数を渡す（参照が変わると読み直す） */
function useLoaded<T>(key: string | null, load: (key: string) => Promise<T>): LoadState<T> {
  const [settled, setSettled] = useState<{ key: string; state: LoadState<T> } | null>(null);

  useEffect(() => {
    if (key === null) return;
    let current = true;
    const settle = (state: LoadState<T>) => {
      if (current) setSettled({ key, state });
    };
    load(key).then(
      (value) => settle({ status: 'ready', value }),
      (err: unknown) => {
        logger.warn('licenses', 'license_load_failed', { key, err });
        settle(ERROR);
      }
    );
    return () => {
      current = false;
    };
  }, [key, load]);

  if (key === null) return IDLE;
  return settled?.key === key ? settled.state : LOADING;
}

export function useLicenseIndex(): LoadState<LicenseIndex> {
  return useLoaded('index', fetchLicenseIndex);
}

export function useLicenseText(textId: string | null): LoadState<string> {
  return useLoaded(textId, fetchLicenseText);
}
