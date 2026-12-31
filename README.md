# avatar-finisher（3Dキャラ仕上げ）

**AIで作った3Dキャラは、歩かせると足がぐにゃっとつぶれがちです。その足を直して、動画・背景が透明な画像・3Dファイル（GLB）にする道具です。**

口の位置を教えれば、声に合わせてしゃべらせることもできます。

ブラウザで動きます。ファイルはこのPCの外に送られません。無料です（MIT）。

![足の直す前と直した後](docs/images/walk.gif)

- **足を直す** … ボタンを1回押すと、足裏の傾き、つま先の折れ、丸い足のゆがみなどを自動で合わせます
- **見た目を変える** … 元のまま、または粘土風。背景は粘土の台か、好きな色の無地
- **揺れるスカートを着せる（試作）** … 布の動きを計算して、歩き・走り・風に合わせて揺らします。丈、広がり、生地、色を選べます
- **しゃべらせる（試作）** … 口の位置をクリックすると、口が開くようになります。文字から作った声（VOICEVOX）か音声ファイルに合わせて話し、声つきの動画にできます
- **マイクで動かす（試作）** … 自分の声に合わせて口が動きます。背景が透明な画面を、OBSなどの配信ソフトに重ねる使い方を想定しています
- **髪型を変える（試作）** … 別のキャラの髪を写し取ってかぶせます。色・長さ・大きさも変えられます
- **うるうるした目（試作）** … 絵の瞳に、ぷるんとした透明感と、中で光がゆらぐ動きを付けます
- **書き出す** … 動画（MP4）、背景が透明なPNG、足を直したGLB

![揺れるスカート（紹介動画）](docs/images/skirt.gif)

![見た目と背景の組み合わせ](docs/images/looks.jpg)

試したモデルの一部です。体型がちがっても、同じボタンで合わせています。

![試したキャラ](docs/images/characters.jpg)

足をついている間の足裏の傾き（歩き、左右の大きい方）は、こう変わりました。0° が平らです。

| | ペンギン | 雪男 | 竜の戦士 | ロボット | 探検家 |
|---|---|---|---|---|---|
| 直す前 | 14.9° | 9.8° | 7.7° | 7.9° | 12.2° |
| 直した後 | 2.4° | 1.4° | 0.8° | 1.3° | 2.1° |

## 始め方

Python 3 と Chrome が必要です。ほかに入れるものはありません。このフォルダで次を実行すると、ブラウザが開きます。

```bash
python serve.py
```

## 使い方

![画面](docs/images/ui.jpg)

1. GLBファイルを画面にドロップして、**動き**を選ぶ
2. **自動で合わせる**を押す（「直す前」「直した後」で見くらべられます）
3. **見た目**と**背景**を選ぶ
4. 縦・横・正方形を選んで**動画を書き出す**。画像なら**今のポーズを背景透明のPNGで保存**
5. ほかのソフトで使うなら**足を直したモデルをGLBで保存**（先に「すべての動きを自動で合わせる」を押すと、全部の動きが直ります）

### 髪や裾を揺らす

Meshy のモデルには、髪・ツインテール・コートの裾の骨が入っていることがあります。ところが、付いてくる動きではその骨が動かず、固まったままになります。**動きに合わせて揺らす**を押すと、その骨が体の動きに合わせて揺れます。

- やわらかさと、風の強さ・向きを変えられます
- **髪の揺れも入れたモデルをGLBで保存**で、すべての動きに揺れを書き込みます。Blender などでも、そのまま揺れます
- 髪の骨が入っていないモデルでは、**髪に骨を入れる**を押すと、垂れている髪に骨を自動で入れて揺らせるようにします（目の位置が決まっていなければ、先に8か所をクリックします）。形と絵はそのままです。**元の髪に戻す**で取り消せます

### 髪型を変える（試作）

別のキャラの髪を写し取って、今のキャラにかぶせます。帽子・リボン・動物の耳も、髪といっしょに付いてきます。

1. **髪をもらうキャラを選ぶ**を押します。まだなら、先に今のキャラの目の位置を8か所クリックします
2. 髪をくれるキャラのGLBを選ぶと、そのキャラが画面に出ます。同じように目の位置を8か所クリックして**これで決定**を押します
3. 元のキャラに戻り、髪がかぶさります。頭の大きさに合わせ、垂れている髪には骨も入れるので、そのまま揺れます

- 色・長さ・大きさを変えられます。色を変えても、髪の陰影とリボンの色は残ります
- 古い前髪の跡は、周りの肌の色と形をつないで埋めます
- **元の髪に戻す**で取り消せます。どちらのファイルも書き換えません。変えた姿は、GLB・動画・画像に保存できます
- 使ってよいモデルどうしで使ってください。髪を写したモデルを配るときは、両方のモデルの利用条件が関わります

### しゃべらせる

1. **口の位置を決める**を押し、画面の案内どおりに口をクリックする（閉じた口は3か所、開いた口は4か所）。点は後からドラッグで直せます
2. つまみで口を開け閉めして確かめ、**これで決定**を押す
3. 声を用意する
   - **文字から作る** … [VOICEVOX](https://voicevox.hiroshiba.jp/) を起動しておき、声を選んで言葉を書く。口は音の1つずつに合わせて動きます
   - **音声ファイル** … 録音した声などを選ぶ。声の大きさと響きから口の形を推測するので、文字から作るときより大まかです
4. **聞いてみる**で確かめて、**動画を書き出す**。「写す範囲」で全身・上半身・顔を選べます

VOICEVOX の声を使った動画を公開するときは、「VOICEVOX:（声の名前）」と書いてください。使ってよい範囲は声ごとに違います。

キャラは、動きの間ずっとはみ出さない大きさで自動で写ります。「キャラの大きさ」かマウスのホイールで変えられます。右ドラッグで位置を動かすと、自動はオフになります。

### まばたきと表情

目が絵で描かれているアニメ調のキャラ向けです。そのキャラのまつげの絵を動かして目を閉じるので、絵柄が変わりません。

1. **目の位置を決める**を押し、画面の案内どおりに両目を4か所ずつクリックする。点は後からドラッグで直せます
2. つまみで目を閉じて確かめ、**これで決定**を押す
3. **ふつう・にっこり・半目・ウインク・閉じる**から選ぶ。まばたきは自動で入ります
4. しゃべらせるときは、途中で表情を変えられます
   - 言葉の中に `こんにちは！[にっこり]今日はいい天気だね。` のように書く（ボタンでも入ります）
   - 音声ファイルのときは、変えたいところまで再生して表情を押す

目の位置を決めると、瞳の見た目も変えられます。どちらも強さをつまみで決めます。

- **ジェリーの目** … 瞳に透明なドームがかぶさったようなツヤと奥行きが付き、動くとぷるんと揺れます
- **瞳の中をジュワジュワ動かす** … 瞳の中がゆっくりゆらぎ、光のすじと小さな泡が動き続けます
- **瞳の模様** … ハート・星・桜・銀河・ぐるぐるに変えられます。色は元の瞳の色から作ります（銀河だけは紫と水色も混ざります）。模様の強さと大きさも変えられます

### マイクで動かす

カメラは使いません。声だけで口が動き、黙っている間も、まばたき・体・髪がゆれます。

1. 「しゃべらせる」の**口の位置を決める**で、口の位置を決める（まばたきと表情も使うなら、目の位置も）
2. **マイクで動かす**を押し、ブラウザの確認でマイクを許可する
3. 小さな声で動かないときや、雑音で動くときは、「こまかく調整」の**声への反応**を変える
4. 配信ソフトに重ねるときは、**アドレスをコピー**を押し、OBSの「ブラウザ」ソースに貼る。もとのページは開いたままにする

キーボードの1〜5で、表情を変えられます（ふつう・にっこり・半目・ウインク・閉じる）。声は録音せず、このPCの外にも送りません。配信用の画面に渡すのは、口の開き具合などの数字と、キャラのファイルだけです。

## 書き出すもの

- **動画**：MP4（1080×1920、1920×1080、1080×1080）。1コマずつ描いて作るので、PCが遅くてもコマ落ちしません。動きの最後と最初がつながります。H.264 が使えないブラウザでは VP9 になります。音が付くのは、しゃべらせたときだけです
- **画像**：背景が透明なPNG
- **GLB**：足の直しを動きに焼き込んだモデル。元の形・骨・画像のデータはそのまま残し、足首・つま先・腰の高さ・髪や裾の骨の動きだけを1秒60コマで書き足します

## 注意と限界

- 試したのは Meshy で作ったGLBだけです。ほかのサービスのファイルは試していません
- キャラが正面（+Z）を向いて立っているモデルを前提にしています
- 確認したブラウザは Chrome だけです（Windows）。Edge、Firefox、Safari は試していません
- 保存したGLBは Blender 5.3 で確認しました。Unity では試していません
- 粘土の見た目、背景、影、カメラ、回転は、GLBには入りません。この道具の画面・動画・画像だけのものです
- 保存したGLBでは、歩きの足裏が地面に約1cm沈みます（粘土の台に合わせた高さ）。平らな床に置くときは、保存する前に「高さの微調整」を0にしてください
- 「足先をひとかたまりにする」の値は、モデル全体で1つしか持てません。動きごとに違うときは、一番大きい値が全部の動きに使われます
- スカートは、腰と両脚の骨があるモデルだけに着せられます。WebGPUが使えるChromeが必要です。画面はPCの速さによって遅くなりますが、動画は正しい速さで保存します
- 揺れるのは、頭か腰から伸びる骨だけです。髪は体と脚をよけますが、腕は通り抜けます
- 「髪に骨を入れる」は、色で髪と顔を見分けます。髪と肌の色が近いキャラや、白・黒・灰色の長い髪が腕に沿っているキャラでは、使えないか、一部しか揺れません。上へ結んだ髪や輪になった髪は動きません。確かめたのは、ちびキャラ2体です
- 「髪型を変える」は、色で髪と顔を見分けます。髪と肌の色が近いキャラでは、うまく取り出せないことがあります。元の帽子や耳は、髪といっしょに外れます。前髪が目に深くかぶっていたキャラでは、目頭の絵が少しぼけます。メガネのつるは髪に付いてくることがあります。確かめたのは4体の組み合わせです
- スカートは動画と画像だけのものです。保存するGLBには入りません。着せている間は、手が当たらないように腕を少し開きます
- 「マイクで動かす」の口の形は、声の大きさと響きからの推測です。「い」と「う」のような横の形は大まかです。配信用の画面にスカートは映りません。確認したのは Chrome の画面までで、OBS の中では試していません
- 口は動画と画像だけのものです。保存するGLBには入りません
- まばたき・表情・ジェリーの目・ジュワジュワ・瞳の模様は、動画と画像だけのものです。保存するGLBには入りません。前髪やメガネがまつげに深くかぶっている目は、閉じた線が元の絵より単純になります。人の写真に近い目では試していません
- 口が牙・ひげ・マスクなどで隠れているキャラは、つながりが不自然に見えることがあります
- 走る動きは、歩きほど足裏が平らになりません
- 左右の靴がつながっているなど、元の形そのものの崩れは直せません（見つけたときは画面で知らせます）
- 骨（ボーン）と動きが入っていないファイルは、足を直せません（表示と書き出しはできます）
- 「自動で合わせる」は目安です。今より悪くなると分かったときは、足を元のままにします。合わないときは「こまかく調整」を使ってください

## 動作チェック

`python serve.py` で開いたあと、同じアドレスの `/tests/index.html` を開くと、箱でできた人形を使って、足の直し・GLBの保存・画面の収まり・口の開け閉め・音のずれ・表情の切り替わり・髪の揺れを調べます。

## 作例画像について

`docs/images/` のキャラは Meshy で作ったものです。画像はこの道具で書き出し、並べて文字を足しました。モデルのファイルは入っていません。

## ライセンス

MIT License © Chrysant Works（[LICENSE](LICENSE)）

同梱しているもの：

- three.js 0.170 … MIT（`vendor/three/LICENSE`）
- three-drape（布の計算） … Apache License 2.0（`vendor/three-drape/LICENSE`、`NOTICE`）
- meshoptimizer のデコーダー … MIT
- Draco のデコーダー … Apache License 2.0（`vendor/three/examples/jsm/libs/draco/LICENSE`）

---

## English

**AI-generated 3D characters often walk with crumpled feet. This tool flattens them, then exports video, transparent PNG or a fixed GLB.** It also makes hair and coat hems swing: many generated models have bones for them that their motions never move (髪や裾を揺らす, prototype; the swing is written into the GLB too). For hair without bones it can add them automatically (髪に骨を入れる). It runs in your browser and your files never leave your PC. The interface is in Japanese.

You need Python 3 and Chrome. Run `python serve.py`, then:

1. Drop a GLB file on the page and pick a motion (動き)
2. Press 自動で合わせる (auto-fix) and compare 直す前 / 直した後 (before / after)
3. Pick a look (見た目: original or clay) and a background (背景: clay stage or plain colour)
4. Optional: make it talk (しゃべらせる, prototype). Click 3 or 4 points on the mouth, then type a line (needs a running VOICEVOX) or pick a sound file
5. Optional: blinking and expressions for painted anime eyes (まばたきと表情, prototype). Click 4 points on each eye. While talking, put an expression inside the line, for example `こんにちは！[にっこり]`
6. Optional: move it with your voice (マイクで動かす, prototype). After marking the mouth, allow the microphone; keys 1–5 change the expression. 「アドレスをコピー」 copies the address of a transparent page meant for an OBS browser source (checked in Chrome only, not inside OBS). Sound is never recorded or sent
7. Export MP4 (動画を書き出す), a transparent PNG (PNGで保存) or a fixed GLB (GLBで保存)

Limits: tested only with GLB files made with Meshy, facing +Z, in Chrome on Windows. Exported GLBs were checked in Blender 5.3; Unity, Edge, Firefox and Safari are untested. The clay look, background and camera are not stored in the GLB. Walking soles sit about 1 cm below the floor in the GLB unless you set 高さの微調整 (height) to 0 first. Running feet end up less flat than walking feet. The talking mouth is for video and PNG only; it is not stored in the GLB, and neither are blinking and expressions. Eyes whose lashes are mostly covered by hair or glasses close with a simpler line.

MIT License © Chrysant Works. Bundled: three.js (MIT), three-drape (cloth, Apache 2.0), meshoptimizer decoder (MIT), Draco decoder (Apache 2.0).
