import { AudioLines, FilePlay } from 'lucide-react';
import type { AudioQueueItem } from '../../utils/audioQueue';

/** 再生中の印。音声は波形、動画はフィルム（kind に合わせる） */
export function NowPlayingIcon({
  kind,
  className
}: {
  kind: AudioQueueItem['kind'];
  className: string;
}) {
  const Icon = kind === 'video' ? FilePlay : AudioLines;
  return <Icon data-testid='now-playing-indicator' className={className} />;
}
