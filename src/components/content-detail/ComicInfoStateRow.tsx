/**
 * ComicInfo.xml の適用状態（DB に記録した書き込み内容 vs 今の DB から組み立てた内容 /
 * cbz に実在する既存 ComicInfo.xml の出所）を短い注記として出す。
 * `docs/design_system.md` 1.4: 警告は枠に置き、面は塗らない（アクセントとは役割を分ける）。
 */
import type { ComicInfoPreviewResponse } from '../../types/comicInfo';
import { formatInfoDate } from '../../utils/contentInfoItems';

type Props = Pick<
  ComicInfoPreviewResponse,
  'existing' | 'currentHash' | 'writtenHash' | 'writtenAt'
>;

type Note = { text: string; warning: boolean };

function Line({ note }: { note: Note }) {
  if (!note.warning) {
    return <p className='text-xs text-muted-foreground'>{note.text}</p>;
  }
  return (
    <p className='rounded-lg border border-warning px-3 py-2 text-xs text-warning'>{note.text}</p>
  );
}

/** 1行目: 「適用状態」。書き込み済みかどうか・今の内容と一致するかで文言を決める */
function buildStatusNote({ existing, currentHash, writtenHash, writtenAt }: Props): Note {
  if (writtenHash === null) {
    return { text: 'まだ cbz に書き込んでいません', warning: false };
  }
  if (writtenHash !== currentHash) {
    return { text: '未適用: 書き込んだ後に内容が変わっています', warning: true };
  }
  if (existing === 'none') {
    return {
      text: '書き込みの記録はありますが、cbz に ComicInfo.xml がありません',
      warning: true
    };
  }
  const date = formatInfoDate(writtenAt) ?? '不明な日時';
  return { text: `適用済み（${date} に書き込み）`, warning: false };
}

export function ComicInfoStateRow(props: Props) {
  const statusNote = buildStatusNote(props);
  return (
    <div className='space-y-2'>
      <Line note={statusNote} />
      {props.existing === 'foreign' && (
        <Line
          note={{
            text: 'この cbz には他のツールが作った ComicInfo.xml があります。書き込むと置き換わります',
            warning: true
          }}
        />
      )}
    </div>
  );
}
