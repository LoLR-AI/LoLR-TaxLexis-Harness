# LoLR TaxLexis Harness

**[English](README.md)　·　[简体中文](README.zh.md)　·　日本語**　·　Beta v0.8

> **[下载 · Download · ダウンロード](https://github.com/LoLR-AI/LoLR-TaxLexis-Harness/releases/latest)**  
> **Windows・Mac 版**　お使いのパソコンに合うインストーラーを一つ選んでください。「Source code」は開発者向けです。

**銀行から税務上の居住地を尋ねられたら、何を確認すればよいでしょうか。** まずは架空の手紙を使って試してみましょう。サンプルを見るだけなら、モデルのダウンロードも API キーの入力も不要です。

<p align="center"><img src="./taxlexis-architecture-ja.jpg" width="600" alt="銀行からの手紙をもとにチェックリストを作成。Harness はソースコード非公開の Engine を内蔵し、必要に応じて TaxLexis モデルを利用します。GGUF はモデルの重みのみを収録し、56.7B は推論・知識・記憶を合わせた設計上の規模です。RSI による改善は、オフラインでの検証と承認を経て公開されます。"></p>

## 1. アプリをインストールする

- **Windows**　[ダウンロードページ](https://github.com/LoLR-AI/LoLR-TaxLexis-Harness/releases/latest)で `win-x64.exe` を選び、ダウンロードしたファイルをダブルクリックします。Windows on Arm では x64 版をエミュレーションで実行します。
- **Mac**　アップルメニューの「この Mac について」を開きます。Apple M シリーズなら `mac-arm64.dmg`、Intel なら `mac-x64.dmg` を選びます。ファイルを開き、アプリを「アプリケーション」にドラッグします。

## 2. 銀行からの手紙の例を開く

1. LoLR TaxLexis（Harness）で新しいチャットを開き、国際税務モード（英語表示では **International Tax Mode**）を選びます。
2. CRS の申告をサポートする画面（**CRS Filing Assistant**）で、税務上の居住地と納税者番号の確認を求める手紙の例を選びます。
3. 表を見て、どの項目を確認する必要があるかを確かめます。ここまでなら、ご自身の情報を入力せずに試せます。

## 3. チェックリストを送信する、または追加の質問をする

先にチャットで利用可能なモデルを一つ選びます。「送信」すると、チェックリストが現在のチャットに渡されます。銀行への連絡や税務当局への申告は行われません。

- **すでにモデルのサービスをお使いの場合**　設定のモデル欄（**Settings → Models**）で接続し、チャットに戻って選択します。
- **パソコンでモデルを動かす場合**　ソフトの対応状況とメモリを確認し、[Hugging Face](https://huggingface.co/LoLR-AI/LoLR-TaxLexis-beta-v0.8/tree/main) または [ModelScope](https://www.modelscope.cn/models/LoLRAI/LoLR-TaxLexis-beta-v0.8/files) から対応する `.gguf` ファイルを一つ選びます。アプリのローカル推論設定で読み込んでから、チャットで選択してください。

## お困りのときは

[GitHub で質問を読む・投稿する](https://github.com/LoLR-AI/LoLR-TaxLexis-Harness/issues)。閲覧にはログイン不要です。投稿するには GitHub にログインし、**New issue** を選びます。日本語で、OS の種類とどの手順で止まったかをお知らせください。例には架空の情報を使い、本人確認書類、納税者番号、銀行からの手紙、API キーは投稿しないでください。

デスクトップ版にはソースコードが非公開の LoLR TaxLexis（Engine）が含まれています。モデルの重みには別のライセンスが適用されます。ご利用前に[ライセンスの概要](LICENSE.md)と[利用条件](README.md#license)をご確認ください。技術資料は[英語](README.md#run-from-source)と[簡体字中国語](README.zh.md#run-from-source)でご覧いただけます。
