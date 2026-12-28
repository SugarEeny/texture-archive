import { Upload } from 'lucide-react';
import { ChoiceCardGroup } from '../common/ChoiceCardGroup';
import { SettingSwitchRow } from '../viewer/SettingSwitchRow';
import { SettingsSection } from './SettingsSection';
import { useUploadMode, type UploadMode } from '../../hooks/useUploadMode';
import { useUploadChecksum } from '../../hooks/useUploadChecksum';

const UPLOAD_MODE_OPTIONS = [
  {
    value: 'tus',
    label: '標準',
    description: '再開対応。回線切断・リロード後も途中から再開できます'
  },
  {
    value: 'plain',
    label: 'シンプル',
    description: 'Safari のアップロード停止対策。再開不可（失敗時は最初からやり直し）'
  }
];

/** 送り方の節。アップロード方式とチェックサム検証（端末に保存） */
export function UploadMethodSection() {
  const { mode, setMode } = useUploadMode();
  const { checksum, setChecksum } = useUploadChecksum();
  return (
    <SettingsSection id='upload-method' title='送り方' icon={Upload} scope='device'>
      <ChoiceCardGroup
        label='アップロード方式'
        value={mode}
        onChange={(v) => setMode(v as UploadMode)}
        options={UPLOAD_MODE_OPTIONS}
      />
      <SettingSwitchRow
        label='チェックサム検証（標準モード）'
        checked={checksum}
        onChange={setChecksum}
        description='転送中の破損を各チャンクの SHA-256 で検出します。シンプルモードでは無効です'
      />
    </SettingsSection>
  );
}
