# 外部のツールから送る

自分で作ったブラウザ拡張やスクリプトから、作品の情報・購入の記録・ファイルを TextureArchive へ送るための資料です。

- **送ったものは作品を書き換えません。** 「取り込み」に溜まり、人が画面で確かめて初めて作品になります
- **取り込み用のツールは配布していません。** 特定のサイトから集める方法の質問や要望も受け付けていません
- 集める先のサイトの利用規約を守ってください。自分が買った・支援しているものの記録に使うことを想定しています

項目の一覧と長さの上限は、次の JSON Schema が正です。この文書は送り方だけを説明します。

| 送り口 | 内容 | 本文の上限 | Schema |
|---|---|---|---|
| `POST /api/inbox/collected` | 作品 1 件の情報（採録） | 3 MiB | [inbox-collected](inbox-collected.schema.json) |
| `POST /api/inbox/payments` | 定額支援の決済の履歴 | 3 MiB | [inbox-payments](inbox-payments.schema.json) |
| `POST /api/inbox/plans` | クリエイター 1 人の支援プランの一覧 | 16 MiB | [inbox-plans](inbox-plans.schema.json) |
| `POST /api/inbox/creator-profiles` | クリエイターのプロフィール | 32 MiB | [inbox-creator-profiles](inbox-creator-profiles.schema.json) |
| `POST /api/inbox/publisher-profiles` | サークル・出版社のプロフィール | 16 MiB | [inbox-publisher-profiles](inbox-publisher-profiles.schema.json) |
| `POST /api/inbox/owned-elsewhere` | 別の場所で同じ作品を持っているかの照会 | 3 MiB | [inbox-owned-elsewhere](inbox-owned-elsewhere.schema.json) |

版 1.0 になるまでは、項目や挙動を予告なく変えることがあります。

## 準備

1. 管理者でログインし、**設定 → API キー**で「メタデータ収集（ブラウザ拡張）」のプリセットからキーを作る。
   キーは作ったときに 1 度だけ表示される
2. 下の例のために、置き場所とキーを変数に入れる

```bash
TA_URL=http://localhost:7842
TA_KEY=ta_xxxxx
```

キーは `Authorization: Bearer` で渡します。URL に付ける方法（`?api_key=`）は、ここの口では使えません。
**キーを持つ人は取り込みに書き込めます。** 配るものに埋め込まないでください。

### ブラウザ拡張から送るとき

Manifest V3 の service worker から、`host_permissions` にサーバーの URL を入れて送るのが簡単です。CORS の設定は要りません。
ページに差し込んだスクリプト（content script）から直接送ると、ブラウザの CORS で止められます。

## 作品の情報を送る

```bash
curl -X POST "$TA_URL/api/inbox/collected" \
  -H "Authorization: Bearer $TA_KEY" -H 'Content-Type: application/json' \
  -d '{
    "platform": "サンプルストア",
    "platformType": "purchase",
    "externalId": "ABC-0001",
    "url": "https://store.example.com/work/ABC-0001",
    "moduleVersion": 1,
    "collectedAt": "2026-08-24T12:00:00+09:00",
    "missing": [],
    "payload": {
      "title": "作品名",
      "publisher": "サークル名",
      "creators": [{ "name": "作者名", "sourceRole": "イラスト" }],
      "tagNames": ["ファンタジー"],
      "releaseDate": "2026-02-20",
      "price": 1320,
      "currency": "JPY"
    },
    "purchase": { "purchasedAt": "2026-03-01", "price": 1188, "currency": "JPY" }
  }'
```

```json
{"id":1,"outcome":"created","platformId":1,"externalId":"ABC-0001","purchase":"created","platformProvisional":true}
```

- **同じ作品かどうかは `platform` と `externalId` の組で決まります。** `externalId` には、サイトが付けている変わらない番号を使ってください
- `platform` はサイトの名前です。登録に無い名前なら「仮登録」として受け、人があとで名前を整えます。種類は `platformType`
  （`purchase` = 買い切り / `subscription` = 定額支援 / `social_media` = SNS）で伝えます
- `collectedAt` は集めた日時です。**タイムゾーン（`Z` や `+09:00`）が必須**です
- `moduleVersion` は送る側の読み取り処理の版です。サイトの改装に合わせて直したら増やします
- `missing` には、取れるはずなのに取れなかった項目の名前を入れます。空なら成功です
- 取れない項目は、空文字にせず**キーごと省きます**。知らないキーがあると 400 になります。サイト固有の値は `payload.extra` に入れてください
- 額は円ならそのまま、ドルなら `12.5` のように、その通貨のふだんの単位で書きます
- `purchase` は自分が買った記録です。日付しか分からなければ `YYYY-MM-DD`、時刻まで分かれば日時で書きます
- 表紙は `thumbnail` に base64 で入れます（PNG / JPEG / WebP / GIF、元の大きさで 1 MB まで）
- 記事や投稿の本文は、`payload.articleBody` に Markdown で入れます

### もう一度送ったとき

| 応答の `outcome` | 意味 |
|---|---|
| `created` | 新しく溜まった |
| `updated` | 前のものを置き換えた |
| `kept` | 前のものを残した |

`kept` になるのは、`collectedAt` が前より古いときと、`missing` のある採録が、うまく取れていた前の採録に当たったときです。
どちらもエラーではないので、送り直さなくて構いません。購入の記録はこれと関係なく、常に新しく届いたもので置き換わります。

## ファイルも送る

作品の情報に、これから送るファイルの**宣言**を添え、そのあとで中身を送ります。

```bash
printf 'これは確認用の本文です。\n' > body.txt
SIZE=$(wc -c < body.txt | tr -d ' ')
SHA256=$(openssl dgst -sha256 -r body.txt | cut -d' ' -f1)

cat > envelope.json <<JSON
{
  "platform": "サンプルストア",
  "externalId": "ABC-0002",
  "url": "https://store.example.com/work/ABC-0002",
  "moduleVersion": 1,
  "collectedAt": "2026-08-24T12:00:00+09:00",
  "missing": [],
  "payload": { "title": "ファイルつきの作品" },
  "files": { "kind": "text", "items": [{ "bytes": $SIZE, "sha256": "$SHA256" }] }
}
JSON

# 1. 宣言を送る。応答の files.setId を次で使う
SET_ID=$(curl -s -X POST "$TA_URL/api/inbox/collected" \
  -H "Authorization: Bearer $TA_KEY" -H 'Content-Type: application/json' \
  -d @envelope.json | sed -E 's/.*"setId":([0-9]+).*/\1/')

# 2. 中身を送る（TUS 1.0.0）。index は items の何番目か（0 始まり）
LOCATION=$(curl -s -i -X POST "$TA_URL/api/inbox/uploads" \
  -H "Authorization: Bearer $TA_KEY" -H 'Tus-Resumable: 1.0.0' \
  -H "Upload-Length: $SIZE" \
  -H "Upload-Metadata: setId $(printf %s "$SET_ID" | base64),index $(printf 0 | base64)" \
  | tr -d '\r' | sed -n 's/^[Ll]ocation: //p')

curl -X PATCH "$TA_URL$LOCATION" \
  -H "Authorization: Bearer $TA_KEY" -H 'Tus-Resumable: 1.0.0' \
  -H 'Upload-Offset: 0' -H 'Content-Type: application/offset+octet-stream' \
  --data-binary @body.txt

# 3. 少し待って、同じ宣言をもう一度送って確かめる。files.outcome が unchanged なら完了
sleep 2
curl -X POST "$TA_URL/api/inbox/collected" \
  -H "Authorization: Bearer $TA_KEY" -H 'Content-Type: application/json' \
  -d @envelope.json
```

中身の検査（大きさ・SHA-256・形式）は送り終えた後に行うので、**弾かれたことは手順 3 で初めて分かります**。

| `files.outcome` | 意味 | することは |
|---|---|---|
| `pending` | `remaining` の番号がまだ届いていない（または弾かれた） | その番号だけ送る。回数を決めて打ち切る |
| `unchanged` | 全部届いている | 何もしない |
| `kept` | 採録が `kept` だったので、宣言も見なかった | 何もしない |
| `over-quota` | 取り込みの置き場所が上限を超える | 人が取り込むか、捨てるのを待つ |
| `disk-full` | サーバーのディスクが足りない | 空きができてから宣言を送り直す |

- 実際のファイルは大きいので、TUS の対応ライブラリを使い、1 回 32 MiB 以下に分けて送ってください
- 途中で切れても、同じ宣言を送り直せば `remaining` から続けられます
- 諦めるときは `DELETE /api/inbox/collected/<id>/pending-files` で、途中のファイルを捨てます
- 種類が混ざるときは、`files` を種類ごとの配列にします

| `kind` | 1 回の件数 | 1 ファイル | 合計 |
|---|---|---|---|
| `images` | 500 | 2 GiB | 8 GiB |
| `text` | 1 | 8 MiB | 8 MiB |
| `audio` | 200 | 2 GiB | 8 GiB |
| `video` | 50 | 8 GiB | 16 GiB |
| `other` | 100 | 2 GiB | 8 GiB |

## 決済の履歴を送る

定額支援の支払いを、1 回に 1,000 件まで送れます。人が画面で確かめて、契約の期間としてまとめます。

```bash
curl -X POST "$TA_URL/api/inbox/payments" \
  -H "Authorization: Bearer $TA_KEY" -H 'Content-Type: application/json' \
  -d '{
    "platform": "サンプル支援サイト",
    "platformType": "subscription",
    "payments": [{
      "paymentId": "P-1",
      "paidAt": "2026-03-01T13:24:00+09:00",
      "amount": 500,
      "currency": "JPY",
      "payee": { "externalId": "C-1", "name": "作者名" }
    }]
  }'
```

`paymentId` が同じものは二重に登録されないので、毎回すべて送って構いません。

## プランとプロフィールを送る

```bash
curl -X POST "$TA_URL/api/inbox/plans" \
  -H "Authorization: Bearer $TA_KEY" -H 'Content-Type: application/json' \
  -d '{
    "platform": "サンプル支援サイト",
    "platformType": "subscription",
    "creator": { "externalId": "C-1", "name": "作者名" },
    "plans": [
      { "externalId": "PL-1", "name": "500円プラン", "fee": 500, "currency": "JPY", "supporting": true }
    ]
  }'

curl -X POST "$TA_URL/api/inbox/creator-profiles" \
  -H "Authorization: Bearer $TA_KEY" -H 'Content-Type: application/json' \
  -d '{
    "platform": "サンプル支援サイト",
    "creator": { "externalId": "C-1", "name": "作者名", "links": ["https://example.com/"] }
  }'

curl -X POST "$TA_URL/api/inbox/publisher-profiles" \
  -H "Authorization: Bearer $TA_KEY" -H 'Content-Type: application/json' \
  -d '{
    "platform": "サンプルストア",
    "publisher": { "externalId": "CIRCLE-1", "name": "サークル名", "nameReading": "サークルメイ" }
  }'
```

- サイトの `externalId` と、このアプリのクリエイターやパブリッシャーとの対応は、**人が一度だけ画面で決めます**。
  それまでは溜まって待ち（応答の `creatorId` / `publisherId` が `null`）、決まった時点で反映されます
- **プランは、そのクリエイターの現行のプランを毎回すべて送ります。** 一覧に無いプランは廃止されたものとして扱います
- プロフィールのアイコンやカバーは、空のときだけ埋まります。人が設定した画像は変わりません。
  サイトの「画像なし」を表す共通の絵は、見分けられないので送らないでください

## 別の場所で持っているか調べる

買う前に、同じ作品を別のサイトで持っていないかを調べられます。何も書き込まず、金額も返しません。1 回に 50 件までです。

```bash
curl -X POST "$TA_URL/api/inbox/owned-elsewhere" \
  -H "Authorization: Bearer $TA_KEY" -H 'Content-Type: application/json' \
  -d '{
    "works": [
      { "platform": "別のストア", "externalId": "X-9", "title": "作品名", "publisher": "サークル名" }
    ]
  }'
```

`confidence` が `candidate` のものは、題名などが似ているだけの候補です。同じ作品とは限りません。

## うまくいかないとき

| 応答 | 原因 |
|---|---|
| 400 | 形が違う。`issues` に項目の場所と理由が入る |
| 401 | キーが無い・失効している・URL に付けている |
| 403 | キーに必要な権限が無い |
| 413 | 本文が大きすぎる。画像を小さくするか外す |
