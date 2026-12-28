import { ListVideo } from 'lucide-react';
import { ChoiceCardGroup } from '../common/ChoiceCardGroup';
import { IntegerSettingRow } from './IntegerSettingRow';
import { SettingsSection } from './SettingsSection';
import { SettingSwitchRow } from '../viewer/SettingSwitchRow';
import {
  saveBookmarkListPlaybackSetting,
  useBookmarkListPlaybackSetting,
  useBookmarkListPlaybackSettingLoadFailed
} from '../../utils/bookmarkListPlaybackSettingStore';
import type { BookmarkListPlaybackSetting } from '../../types/bookmarkListPlaybackSetting';

const POINT_OPTIONS = [
  { value: 'manual', label: '次へを待つ' },
  { value: 'file-end', label: 'ファイルの終わりまで流す' },
  { value: 'seconds', label: '秒数で次へ' }
];

const PAGE_OPTIONS = [
  { value: 'manual', label: '次へを待つ' },
  { value: 'seconds', label: '秒数で次へ' }
];

/**
 * ブックマークリストの連続再生の節。個人設定で、
 * 変更は全キーまとめて送る（サーバーは丸ごと差し替え）。秒数欄は「秒数で次へ」を選んだときだけ出す。
 */
export function BookmarkListPlaybackSettingsSection() {
  return (
    <SettingsSection
      id='bookmark-list-playback'
      title='ブックマークリストの連続再生'
      icon={ListVideo}
      scope='account'
      description='区間・曲単体のブックマークは、設定に関係なく終わりで次へ進みます。'
    >
      <BookmarkListPlaybackFields />
    </SettingsSection>
  );
}

function BookmarkListPlaybackFields() {
  const setting = useBookmarkListPlaybackSetting();
  const failed = useBookmarkListPlaybackSettingLoadFailed();

  if (failed) {
    return (
      <p className='text-sm text-destructive'>
        ブックマークリストの連続再生の設定を読み込めませんでした
      </p>
    );
  }
  if (setting === null) {
    return <p className='text-sm text-muted-foreground'>読み込み中...</p>;
  }

  const update = (patch: Partial<BookmarkListPlaybackSetting>) => {
    void saveBookmarkListPlaybackSetting({ ...setting, ...patch });
  };

  return (
    <>
      <ChoiceCardGroup
        label='点のブックマーク（動画・音声）'
        value={setting.point}
        onChange={(v) => update({ point: v as BookmarkListPlaybackSetting['point'] })}
        options={POINT_OPTIONS}
        columns={3}
      />
      {setting.point === 'seconds' && (
        <IntegerSettingRow
          key={`point-${setting.pointSeconds}`}
          label='点のブックマークの秒数'
          description='この秒数が経ったら次のブックマークへ進みます（1〜3600）'
          value={setting.pointSeconds}
          min={1}
          max={3600}
          unit='秒'
          onCommit={(pointSeconds) => update({ pointSeconds })}
        />
      )}
      <ChoiceCardGroup
        label='画像のページ・小説'
        value={setting.page}
        onChange={(v) => update({ page: v as BookmarkListPlaybackSetting['page'] })}
        options={PAGE_OPTIONS}
      />
      {setting.page === 'seconds' && (
        <IntegerSettingRow
          key={`page-${setting.pageSeconds}`}
          label='ページの秒数'
          description='この秒数が経ったら次のブックマークへ進みます（1〜3600）'
          value={setting.pageSeconds}
          min={1}
          max={3600}
          unit='秒'
          onCommit={(pageSeconds) => update({ pageSeconds })}
        />
      )}
      <SettingSwitchRow
        label='別の種類へ移っても動画・音声を止めない'
        description='最後のブックマークの終わりでも止めずに流し続けます'
        checked={setting.keepPlaying}
        onChange={(keepPlaying) => update({ keepPlaying })}
      />
      <SettingSwitchRow
        label='連続再生中は視聴位置を保存しない'
        description='統計の視聴記録は残ります'
        checked={!setting.keepProgress}
        onChange={(off) => update({ keepProgress: !off })}
      />
    </>
  );
}
