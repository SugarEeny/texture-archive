import { useCallback, useState } from 'react';
import { safeGetItem, safeSetItem } from '../../../utils/safeLocalStorage';

export const RECEIVED_PLANS_OPEN_KEY = 'ta.inboxPayments.receivedPlansOpen';

/**
 * 「届いたプラン」欄の開閉。端末ごとに 1 値で覚える（支払先ごとには覚えない）。
 * 既定は開く。保存値が 'false' のときだけ畳んで始まる。
 */
export function useReceivedPlansOpen(): { open: boolean; toggle: () => void } {
  const [open, setOpen] = useState(() => safeGetItem(RECEIVED_PLANS_OPEN_KEY) !== 'false');
  const toggle = useCallback(() => {
    setOpen((prev) => {
      safeSetItem(RECEIVED_PLANS_OPEN_KEY, String(!prev));
      return !prev;
    });
  }, []);
  return { open, toggle };
}
