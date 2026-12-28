import { useEffect, useCallback } from 'react';
import { useBlocker } from 'react-router-dom';
import type { CarryoverPayload } from '../contexts/AddFormCarryoverContext';
import { registerReloadBlocker } from '../utils/reloadGuard';

type DestinationKind = 'add-page' | 'other';

export function useUnsavedChangesGuard(args: {
  isDirty: boolean;
  collectCarryover: (() => CarryoverPayload) | undefined;
  disableCarryover?: boolean;
}) {
  const { isDirty, collectCarryover, disableCarryover = false } = args;

  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      isDirty && currentLocation.pathname !== nextLocation.pathname
  );

  useEffect(() => {
    const handler = (e: BeforeUnloadEvent) => {
      if (isDirty) e.preventDefault();
    };
    window.addEventListener('beforeunload', handler);
    // iOS Safari / PWA は beforeunload の確認を出さないため、引っ張って更新はこちらを見て止める
    const unregister = registerReloadBlocker('unsaved', () => isDirty);
    return () => {
      window.removeEventListener('beforeunload', handler);
      unregister();
    };
  }, [isDirty]);

  const destinationKind: DestinationKind = (() => {
    if (blocker.state !== 'blocked') return 'other';
    const dest = blocker.location.pathname;
    if (!disableCarryover && dest.startsWith('/contents/add/')) return 'add-page';
    return 'other';
  })();

  const proceed = useCallback(() => {
    if (blocker.state === 'blocked') blocker.proceed();
  }, [blocker]);

  const cancel = useCallback(() => {
    if (blocker.state === 'blocked') blocker.reset();
  }, [blocker]);

  const proceedWithCarryover = useCallback(() => {
    if (blocker.state !== 'blocked') return;
    collectCarryover?.();
    blocker.proceed();
  }, [blocker, collectCarryover]);

  return {
    isBlocked: blocker.state === 'blocked',
    destinationKind,
    proceed,
    cancel,
    proceedWithCarryover
  };
}
