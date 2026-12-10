# サイトの配信と問い合わせフォームの受付（Cloudflare Worker）

`umesato-legal.com` は、Cloudflare の Worker `umesato-legal` が配信する。ページと画像は `dist/` の中身をそのまま返し、問い合わせフォームの送信（`POST /api/contact`）だけを Worker のコードが受け付けて、Cloudflare Email Sending でクライアントの Gmail に通知する。

## 仕組み

- 設定は `cloudflare.config.ts`（Worker の名前・独自ドメイン・メールの送信の設定）と `wrangler.config.ts`（配信するフォルダ `dist/`）にある
- 通知の受信先は `7569ume0806@gmail.com`、送信元は `contact@umesato-legal.com`。受信先は Cloudflare の確認済みの宛先（Email Routing の Destination addresses）なので、Workers の無料プランで送れる
- 相談者がメールアドレスを書いていれば、通知メールの返信先になる。書いていなければ、通知メールに電話で連絡するよう書かれる
- 入力の決まりは `worker/contact.js` にある。必須項目（お名前・電話番号・ご相談内容の種類・ご相談内容）と同意が欠けている送信、選択肢に無いご相談内容の種類、形の崩れたメールアドレス、国内の電話番号として成り立たない電話番号は送らずに断る
- 電話番号は、区切り（ハイフン・空白・括弧）と全角の数字を受け付け、区切りを除いて、携帯・IP 電話など `0X0` で始まる番号は11桁、固定電話とフリーダイヤル（`0120`）は10桁かを見る。フォームも送信前に同じ決まりで確かめ、合わなければ「電話番号は、市外局番から入力してください（例：080-1234-5678）」と表示する。決まりを変えるときは `worker/contact.js` と `index.html` の両方を直す
- 人には見えない入力欄 `website` に値がある送信は、機械的な送信とみなして、成功を返したうえで通知しない
- メールの送信に失敗したときは、フォームに「送信できませんでした。お手数ですが、お電話（080-5032-7569）でご連絡ください。」と表示される。問い合わせの中身はどこにも残らない

## 公開のしかた

Cloudflare の CLI `cf` で行う。ログインは、このリポジトリのフォルダに結び付けたプロファイル `ume-office` を使う。

1. `index.html` を直したら、`dist/index.html` に写す
2. 試験を通す

   ```bash
   npm test
   ```

3. デプロイする

   ```bash
   cf deploy
   ```

ログインの期限が切れていたら、`cf auth create ume-office` でログインし直す。
