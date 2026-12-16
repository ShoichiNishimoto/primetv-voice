# primetv-voice

社内のニュース番組「ぷらいむTV」の声を、[VOICEVOX](https://voicevox.hiroshiba.jp/) で作り置きするための GitHub Actions です。

- 平日の 7:25〜19:25（日本時間）に毎時動きます。
- アプリに「次の時間の番組を作って」と頼み、まだ声の無い台詞を受け取って VOICEVOX（Docker のエンジン）で読み上げ、MP3 にしてアプリへ送り返します。
- 台本はアプリから鍵付きで受け取ります。このリポジトリには台本も音声も残しません。ログにも台詞は出しません。

## 使っている声

VOICEVOX:玄野武宏、VOICEVOX:麒ヶ島宗麟、VOICEVOX:四国めたん、VOICEVOX:剣崎雌雄、VOICEVOX:雨晴はう

## 設定（Secrets）

| 名前 | 中身 |
| --- | --- |
| `APP_URL` | アプリの URL |
| `PRIMETV_VOICE_SECRET` | 声作り専用の鍵（アプリの同じ名前の環境変数と同じ値） |

## メモ

- 公開リポジトリの Actions は無料・時間の制限なしで使えます。
- GitHub は、60 日間コミットの無い公開リポジトリの定期実行を止めます。止まったら Actions の画面から有効にし直してください。
