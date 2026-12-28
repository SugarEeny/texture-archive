import { TriangleAlert } from 'lucide-react';
import { BrandSpinner } from '@/components/common/BrandSpinner';
import { COLLECTED_FILE_KIND_ICONS } from '../../utils/collected/collectedFileKindIcons';
import {
  COLLECTED_FILE_KIND_LABELS,
  COLLECTED_FILE_SET_WORDING
} from '../../utils/collected/collectedFileSetView';
import type { CollectedRowFileBadgeEntry } from '../../utils/collected/collectedFileSetGroupView';

/** pill の共通形（design_system 7.3。`CollectedStatusBadge.tsx` の PILL と同じ値） */
const PILL =
  'inline-flex h-5.5 items-center gap-1 whitespace-nowrap rounded-full px-2 text-[11px] font-medium';
/** 面を敷かない文字だけの表示（受信中・受信待ち・放置）。pill と高さ・書体を揃える */
const TEXT = 'inline-flex items-center gap-1 whitespace-nowrap text-[11px] font-medium';
/** 行コンテナが 448px（28rem）未満なら SP でも PC でも文字を畳み、アイコンと数だけにする */
const FOLD = '@max-md:hidden';
/** 畳んだとき、文字だけの表示にも pill と同じ形（高さ・角丸・余白）を与える。面か枠は種類別 */
const FOLDED_SHAPE = '@max-md:h-5.5 @max-md:rounded-full @max-md:px-2';
const FOLDED_FACE = `${FOLDED_SHAPE} @max-md:bg-muted`;
/** 警告は面ではなく枠（design_system §1.4） */
const FOLDED_WARN = `${FOLDED_SHAPE} @max-md:border @max-md:border-warning`;

const WORDING = COLLECTED_FILE_SET_WORDING.rowBadge;

function Entry({ entry }: { entry: CollectedRowFileBadgeEntry }) {
  const { fileKind, badge } = entry;
  const Icon = COLLECTED_FILE_KIND_ICONS[fileKind];
  const { label } = COLLECTED_FILE_KIND_LABELS[fileKind];

  if (badge.kind === 'ready') {
    // text は `${label}${count}`（`collectedRowFileBadge`）。畳むときは label だけを隠す
    return (
      <span
        data-testid='file-badge'
        aria-label={badge.text}
        className={`${PILL} bg-muted text-muted-foreground`}
      >
        <Icon size={12} aria-hidden='true' />
        <span data-part='label' className={FOLD}>
          {label}
        </span>
        <span data-part='count' className='tabular-nums'>
          {badge.text.slice(label.length)}
        </span>
      </span>
    );
  }

  if (badge.kind === 'receiving') {
    return (
      <span
        data-testid='file-badge'
        aria-label={`${label} ${WORDING.receiving}`}
        className={`${TEXT} ${FOLDED_FACE} text-muted-foreground`}
      >
        <Icon size={12} aria-hidden='true' />
        <BrandSpinner size={12} />
        <span className={FOLD}>{WORDING.receiving}</span>
      </span>
    );
  }

  if (badge.kind === 'waiting') {
    return (
      <span
        data-testid='file-badge'
        aria-label={`${label} ${WORDING.waiting}`}
        className={`${TEXT} ${FOLDED_FACE} text-muted-foreground`}
      >
        <Icon size={12} aria-hidden='true' />
        <span className={FOLD}>{WORDING.waiting}</span>
      </span>
    );
  }

  return (
    <span
      data-testid='file-badge'
      aria-label={`${label} ${WORDING.stale}`}
      className={`${TEXT} ${FOLDED_WARN} text-warning`}
    >
      <Icon size={12} aria-hidden='true' />
      <TriangleAlert size={12} aria-hidden='true' />
      <span className={FOLD}>{WORDING.stale}</span>
    </span>
  );
}

/**
 * 一覧の行バッジ（`collectedRowFileBadges` の配列をそのまま受けて描くだけ。状態は再計算しない）。
 * 種類ごとに 1 つ。ready は「アイコン + 種類 + 数」の pill、受信系は文字だけの表示
 */
export function CollectedFileBadges({ badges }: { badges: CollectedRowFileBadgeEntry[] }) {
  return (
    <>
      {badges.map((entry) => (
        <Entry key={entry.fileKind} entry={entry} />
      ))}
    </>
  );
}
