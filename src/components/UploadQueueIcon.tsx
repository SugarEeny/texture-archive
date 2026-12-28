import { useUploadQueueState } from '../hooks/useUploadQueueState';
import { UploadQueuePopover } from './UploadQueuePopover';
import { UploadCancelModal } from './UploadCancelModal';

export default function UploadQueueIcon() {
  const {
    jobs,
    retryJob,
    dismissJob,
    attachFilesToJob,
    pauseJob,
    resumeJob,
    pendingCancelJob,
    isPopoverOpen,
    setIsPopoverOpen,
    badgeTone,
    handleCancel,
    handleCancelConfirm,
    handleCancelModalClose
  } = useUploadQueueState();

  return (
    <>
      <UploadQueuePopover
        jobs={jobs}
        handlers={{ retryJob, dismissJob, attachFilesToJob, pauseJob, resumeJob, handleCancel }}
        isOpen={isPopoverOpen}
        onOpenChange={setIsPopoverOpen}
        badgeTone={badgeTone}
      />
      <UploadCancelModal
        open={pendingCancelJob !== null}
        job={pendingCancelJob}
        onConfirm={handleCancelConfirm}
        onCancel={handleCancelModalClose}
      />
    </>
  );
}
