/** 検索でたどり着ける設定 1 件 */
export interface SettingsSearchItem {
  /** 画面の項目名。行の `data-setting` と同じ文字列 */
  label: string;
  /** 項目名のほかに当てる言葉。画面に出ている説明文・選択肢をそのまま写す */
  words?: readonly string[];
  /** 条件がそろうまで画面に出ない項目の、代わりに見せる項目（それを変えると現れる） */
  shownBy?: string;
}

export interface SettingsSearchGroup {
  /** 開く場所（settingsCategories の項目の id） */
  entryId: string;
  /** 画面の節の見出し。項目名と同じなら省く */
  heading?: string;
  /** 項目そのものは全員に見えるが、この節だけ管理者用のとき */
  adminOnly?: boolean;
  items: readonly SettingsSearchItem[];
}

/**
 * 設定の検索の対象。**検索の言葉はここ 1 か所**に置く（開いていない画面は描画されていないので、
 * 画面から集めることはできない）。
 *
 * 設定を足す・消す・言い換えるときはここも直す。画面との食い違いは
 * `settingsSearchIndex.test.tsx` が落とす（項目名の過不足・画面に無い説明文）。
 */
export const SETTINGS_SEARCH_INDEX: readonly SettingsSearchGroup[] = [
  {
    entryId: 'look',
    items: [
      { label: '配色', words: ['アクセント', 'モノクロ'] },
      { label: '明るさ', words: ['ライト', 'ダーク', 'システム'] },
      { label: '長い名前を流して表示する', words: ['欄に収まらない曲名などを横に流します'] }
    ]
  },
  { entryId: 'home', items: [{ label: 'ホームの表示先', words: ['すべての作品'] }] },
  {
    entryId: 'new-badge',
    items: [
      {
        label: '新着バッジを表示',
        words: ['作品一覧のすべての表示形式で、新しい作品に「新着」を出します']
      },
      { label: '新着とみなす期間', words: ['基準日からこの日数以内の作品に表示します'] },
      { label: '基準日', words: ['登録日', 'サーバーに取り込んだ日', '発売日'] },
      { label: 'ビューアーで一度開いたら非表示', words: ['開いた作品からは「新着」を外します'] }
    ]
  },
  {
    entryId: 'tag-order',
    items: [
      {
        label: 'タグの並び順',
        words: [
          '使用件数の多い順',
          '名前順',
          '新しく登録した順',
          'タグを選ぶ欄と絞り込みに出る順番です'
        ]
      }
    ]
  },
  {
    entryId: 'image',
    heading: 'ページの表示（タイプごと）',
    items: [
      { label: '読み進む方向', words: ['左綴じ', '右綴じ', '縦読み', '横書き', '縦書き'] },
      { label: '綴じ方向の優先', words: ['ユーザー設定', '作品の設定', 'ComicInfo'] },
      { label: 'ページ送り方式', words: ['ページ送り', 'スクロール'], shownBy: '読み進む方向' },
      { label: '画像レイアウト', words: ['単ページ', '見開き'] },
      { label: '画像間余白', words: ['見開き・縦読み時に使用'] },
      { label: '全タイプで同じ余白を使う' }
    ]
  },
  {
    entryId: 'image',
    heading: '拡大表示',
    items: [
      {
        label: '全体表示で引き伸ばす',
        words: ['画面より小さい画像を全体表示で画面いっぱいまで拡大します', '原寸']
      },
      { label: '拡大時の補間', words: ['滑らか', 'ドット絵・線画向け', '写真・イラスト向け'] },
      { label: 'タグごとの自動適用', words: ['ルールを追加', 'タグの作品だけ補間を変えたいとき'] }
    ]
  },
  {
    entryId: 'image',
    heading: '読み込み',
    items: [
      { label: '画質', words: ['オリジナル', '軽量（長辺2048px）'] },
      { label: 'PSD ファイルを常に表示する', words: ['通信量を抑えるため'] }
    ]
  },
  {
    entryId: 'video',
    heading: '再生',
    items: [
      {
        label: 'モーダルを開いたら一時停止',
        words: ['ファイル一覧・ブックマーク・設定などを開くと再生を停止', '自動再開']
      },
      { label: '既定の画質', words: ['新しく開く動画の初期画質', '原画質', '1080p'] },
      { label: '音量の維持範囲', words: ['音量・ミュートを引き継ぐ範囲', 'タブを閉じるまで'] },
      { label: 'ファイル一覧のサムネイル位置', words: ['どの位置のフレームをサムネにするか'] },
      { label: 'デフォルト再生速度', words: ['新しく開く動画の初期再生速度'] },
      {
        label: 'viewer離脱時（PiP未使用時）',
        words: ['停止して閉じる', '自動でPiP', '音声のみで続ける', 'ミニプレイヤー']
      }
    ]
  },
  {
    entryId: 'video',
    heading: '変換',
    adminOnly: true,
    items: [{ label: 'トランスコード優先コーデック', words: ['HLS', '出力コーデック', 'H.264'] }]
  },
  {
    entryId: 'audio',
    heading: '再生',
    items: [
      { label: '既定のリピートモード', words: ['1曲リピート', 'キュー全体リピート'] },
      { label: '再生位置の自動再開', words: ['前回の再生位置から再開する'] },
      { label: '音量の維持範囲', words: ['音量・ミュートを引き継ぐ範囲', 'タブを閉じるまで'] },
      {
        label: 'メインの一時停止に合わせて重ねた再生も止める',
        words: ['重ねて鳴らしている再生も一緒に止め']
      }
    ]
  },
  {
    entryId: 'text',
    heading: '文章の表示',
    items: [
      { label: '書字方向', words: ['横書き', '縦書き'] },
      { label: 'ページ送り方式', words: ['ページ送り', 'スクロール'] },
      { label: '本文レイアウト', words: ['単ページ', '見開き'] },
      { label: '見開きの区切り線' },
      { label: '進捗表示', words: ['進捗率', 'ページ数'] },
      { label: 'フォント', words: ['明朝', 'ゴシック'] },
      { label: '文字サイズ' },
      { label: '行間' },
      { label: '余白' },
      { label: 'テーマ', words: ['白', '黒', 'セピア'] },
      { label: 'ルビ表示' },
      { label: '情報表示', words: ['本文の上下に常時表示します', '上段', '下段'] }
    ]
  },
  {
    entryId: 'bookmarks',
    heading: 'ブックマークリストの連続再生',
    items: [
      {
        label: '点のブックマーク（動画・音声）',
        words: ['次へを待つ', 'ファイルの終わりまで流す', '秒数で次へ']
      },
      {
        label: '点のブックマークの秒数',
        words: ['この秒数が経ったら次のブックマークへ進みます'],
        shownBy: '点のブックマーク（動画・音声）'
      },
      { label: '画像のページ・小説', words: ['次へを待つ', '秒数で次へ'] },
      {
        label: 'ページの秒数',
        words: ['この秒数が経ったら次のブックマークへ進みます'],
        shownBy: '画像のページ・小説'
      },
      {
        label: '別の種類へ移っても動画・音声を止めない',
        words: ['最後のブックマークの終わりでも止めずに流し続けます']
      },
      { label: '連続再生中は視聴位置を保存しない', words: ['統計の視聴記録は残ります'] }
    ]
  },
  {
    entryId: 'completion-lists',
    items: [
      { label: '読了後に出す関連作品', words: ['読了時に表示する関連作品リストを設定します'] }
    ]
  },
  {
    entryId: 'upload-method',
    items: [
      { label: 'アップロード方式', words: ['標準', 'シンプル', '途中から再開できます', 'Safari'] },
      {
        label: 'チェックサム検証（標準モード）',
        words: ['転送中の破損を各チャンクの SHA-256 で検出します']
      }
    ]
  },
  {
    entryId: 'upload-limits',
    items: [
      {
        label: '1ファイルの上限',
        words: ['これより大きいファイルはアップロードの開始時に断ります']
      },
      { label: 'ディスクの予備', words: ['ディスクの空きがこれを下回るアップロードは断ります'] },
      {
        label: 'アップロード履歴の保持日数',
        words: ['終わってからこの日数を過ぎた履歴は消します']
      }
    ]
  },
  {
    entryId: 'hashes',
    items: [
      { label: '画像・漫画・CG集・PDF', words: ['ページ画像から知覚ハッシュを計算します'] },
      {
        label: '動画（16フレーム抽出）',
        words: ['16 フレームを抜き出して知覚ハッシュを計算します']
      },
      { label: '音声', words: ['音響指紋を計算します', 'fpcalc'] }
    ]
  },
  {
    entryId: 'extension-files',
    items: [
      {
        label: '本体にする作品ファイルの優先順',
        words: ['取り込みダイアログで本体の既定にする順序です']
      },
      { label: '差分にするときの作品形式', words: ['作る作品の形式を決めます'] },
      { label: '作品ファイル全体の上限', words: ['まだ取り込んでいない作品ファイルの合計'] }
    ]
  },
  {
    entryId: 'import-images',
    items: [
      {
        label: 'アイコン',
        words: [
          'プラットフォーム・パブリッシャー・クリエイター・タグのアイコン',
          '縮小する',
          'WebP'
        ]
      },
      {
        label: 'バナー',
        words: ['サブスクプランのバナー・クリエイターのカバー', '縮小する', 'WebP']
      }
    ]
  },
  {
    entryId: 'my-stats',
    items: [
      { label: '閲覧の記録', words: ['作品を開いている時間と読んだ量を記録します'] },
      { label: '通信量の記録', words: ['ダウンロード・再生で使った通信量を記録します'] }
    ]
  },
  {
    entryId: 'server-stats',
    items: [
      { label: '日の境界', words: ['1日の区切りにする時刻'] },
      { label: 'タイムゾーン', words: ['集計に使うローカル時刻'] },
      { label: '読了と見なす滞在時間', words: ['とどまった分を「読んだ」と数えます'] },
      { label: 'アイドル上限', words: ['無操作がこの時間を超えた分は閲覧時間に数えません'] },
      { label: '放置サブスクの判定日数', words: ['見直し候補'] }
    ]
  },
  {
    entryId: 'login',
    items: [{ label: 'ログイン中のユーザー' }, { label: 'パスワードの変更' }]
  },
  {
    entryId: 'sessions',
    items: [
      { label: 'ログイン中の端末', words: ['身に覚えのない端末があればログアウトさせてください'] }
    ]
  },
  {
    entryId: 'shared-visibility',
    items: [
      { label: '他のユーザーが共有したブックマークリストを表示する' },
      { label: '他のユーザーが共有したマイリストを表示する' },
      { label: '他のユーザーが共有したプレイリストを表示する' },
      { label: '他のユーザーが公開したダッシュボードを表示する' }
    ]
  },
  {
    entryId: 'api-keys',
    items: [
      { label: 'API キー', words: ['ブラウザ以外のクライアント', 'Chrome 拡張', 'フォトフレーム'] }
    ]
  },
  {
    entryId: 'about',
    items: [
      { label: 'バージョン' },
      { label: 'ソースコード' },
      { label: 'ライセンス', words: ['AGPL', '全文を読む'] },
      { label: '使っているソフトウェア', words: ['npm パッケージ'] }
    ]
  }
];
