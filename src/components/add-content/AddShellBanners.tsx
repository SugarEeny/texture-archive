import type { ComponentProps } from 'react';
import { CollectedImportBanner } from '../collected/CollectedImportBanner';
import { ErrorBanner } from '../common/ErrorBanner';
import { SuccessBanner } from '../common/SuccessBanner';

/** 追加ページの Shell の上に出す帯（エラー・成功・採録の取り込み） */
export function AddShellBanners({
  error,
  onDismissError,
  successMessage,
  onDismissSuccess,
  collectedBanner,
  errorAction
}: {
  error: string | null;
  onDismissError: () => void;
  successMessage: string | null;
  onDismissSuccess: () => void;
  collectedBanner?: ComponentProps<typeof CollectedImportBanner> | null;
  errorAction?: ComponentProps<typeof ErrorBanner>['action'];
}) {
  return (
    <>
      <ErrorBanner error={error} onDismiss={onDismissError} action={errorAction} />
      <SuccessBanner message={successMessage} onDismiss={onDismissSuccess} />
      {collectedBanner && (
        <div className='mx-auto w-full max-w-6xl pt-3'>
          <CollectedImportBanner {...collectedBanner} />
        </div>
      )}
    </>
  );
}
