# 剧组 Juzu

<!-- series:head 由 syydaniel/skills 生成，请到那边改 -->
<picture><source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/syydaniel/syydaniel/main/assets/banner/juzu-dark.svg"><img src="https://raw.githubusercontent.com/syydaniel/syydaniel/main/assets/banner/juzu-light.svg" width="100%" alt="剧组：做 B 站十几分钟的长视频"></picture>
<!-- /series:head -->

我现在做 B 站长视频用的就是这一套，十到二十分钟的横屏，从写稿一直到达芬奇里出片。

[![剧组搭的那间书房](.github/preview.jpg)](https://www.bilibili.com/video/BV1iXsD6KEgT/)

稿子、配乐、前三分钟的样片和成片，这四样要你看过才往下走，别的不用管。

画面都放在一间屋子里。我在 B 站评论区看到有人把一屏一个要点、字幕再念一遍的那种视频叫「AI PPT」，我自己看着也挺烧心的。后来在 X 上看到设计师 Meng To 让 AI 用 three.js 把自己的房间搭了出来，就也搭了一间，有台灯、显示器和软木板，还有一个小机器人当主持，名字和颜色你自己定。

镜头什么时候切、小机器人什么时候抬手，都写在一张导演表里。表里写的是念到哪个词，所以改了稿子重新配音，动作不用重调。

做得不算快，我一条十四分钟的片子从开工到出片差不多要一天，光 4K 逐帧渲染就一个多小时。配乐用的是 ACE-Step 的 XL 版，turbo 版快很多，但是听着有点廉价。

## 12 月加的

- 日子快进：整间屋子的延时摄影，太阳、百叶窗的影子、台灯和墙上的台历一起走，也能倒带。想先看看的话，渲染时加 `--q 'shots=tldemo'`
- 像素游戏画风的屏幕从 18 种加到 26 种，多了抽卡、比分牌、人生格子、从夯到拉的排位表
- 绿幕贴纸自动抠掉底色，再描一圈白边
- 挑配音的时候多看一项音高。有一期挑中了几句比全片高三到五个半音的，听着像换了个人
- 没有标点的长句，字幕会自动拆页，以前会冲出画面

## 安装

把这个仓库的地址发给你的 AI 助手，跟它说「帮我装上这个 skill，检查环境缺什么」。如果想自己装：

```bash
curl -fsSL https://raw.githubusercontent.com/syydaniel/skills/main/install.sh | bash -s -- juzu
cp ~/.claude/skills/juzu/config.example.json ~/.claude/skills/juzu/config.json   # 填上路径和你的参考音
python3 ~/.claude/skills/juzu/scripts/juzu.py doctor
```

然后跟 AI 说：「用剧组做一期讲某某的视频」。它会先问你要讲什么，然后往下做，到那四个地方会停。

第一次用的话，可以先跑一下自带的示范片，看看片场长什么样：

```bash
python3 ~/.claude/skills/juzu/scripts/juzu.py new 试一下
cd 你的 productions_dir/试一下/set
node render.mjs --page film.html --sheet 3,20,40,63,66,77 --cols 3 --w 640 --q ns=4 --out ../out/看看.jpg
```

## 每一步在干嘛

| 步骤 | 工种 | 做什么 |
|---|---|---|
| 0 | 开工 | 建目录，查环境，可以把上一集的片场带过来 |
| 1 | 编剧 | 先看你的后台和同类爆款，给几个候选题目，再写稿，写完抓一遍套话 |
| 2 | 配音 | 你的克隆声音，一句念几遍，Whisper 听写对稿子，留最准的 |
| 3 | 作曲 | ACE-Step 在本机写，每段给两三个候选，你挑 |
| 4 | 美术和导演 | 搭片场，写导演表 |
| 5 | 拟音 | 尖锐的起头都要磨平，环境声用真实录音 |
| 6 | 剪辑出片 | 脚本建达芬奇工程，先出三分钟样片，再出 4K |
| 7 | 宣发 | 封面、标题、简介、置顶评论和字幕 |
| 8 | 收工 | 写经验总结，哪里返工了，写回 skill |

## 需要什么

我只在 Apple 芯片的 Mac 上测过，配音用的是 mlx 版的模型，别的机器要自己换方案。

| 东西 | 干什么用 |
|---|---|
| Node.js 18 以上、Chrome | 片场逐帧渲染（three.js + Playwright） |
| ffmpeg | 合成、响度、抽帧 |
| Python，装 `numpy soundfile scipy pillow` | 混音、音效、分轨、封面 |
| Python，装 `mlx-audio mlx-whisper` | 配音和听写。mlx 只能在 Apple 芯片上跑 |
| [ACE-Step 1.5](https://github.com/ace-step/ACE-Step-1.5) | 作曲。用 XL-SFT 模型 50 步，很吃显卡，长段要等一阵 |
| Python，装 `scripts/copy/requirements.txt` | 「像 AI」打分器。第一次跑会下载约 1 GB 的标点模型 |
| 达芬奇 DaVinci Resolve | 混音出片，工程由脚本来建 |
| 一段 10 到 20 秒你自己的干净录音 | 声音克隆的参考音。只能用你本人的声音，或者本人同意过的声音 |

三个 Python 可以用同一个环境，也可以分开，路径写在 `config.json` 的 `py`、`py_audio`、`py_music` 里。如果缺了哪样，`juzu.py doctor` 会告诉你，缺的那一步做不了，其他步骤不受影响。

## 目录

```
SKILL.md        给 AI 看的总说明：八步、四个停点、规矩
stages/         每一步一份说明
reference/      文案怎么写、导演表写法、混音的数、达芬奇、踩过的坑
scripts/        juzu.py 是总入口；copy/ 是稿子的两道检查；sound/ 是作曲、拟音、分轨、达芬奇、发布
template/       一集的骨架：片场引擎和一段一分半钟左右的示范导演表、示范稿、cues.json
```

## 薄弱的地方

稿子。它有检查脚本，也有一个「像 AI」打分器，可我每一期还是得自己一句一句改。这块我单独写成了[人味](https://github.com/syydaniel/renwei)。

好不好听它也不知道，发布包里会附一页「请戴耳机检查」，照着过一遍。

屋子目前只有这一间书房，带一个床角，想要别的场景得自己搭。平面动画的话，用[套娃](https://github.com/syydaniel/taowa)会省事很多。

<!-- series:foot 由 syydaniel/skills 生成，请到那边改 -->
讲它的视频在 B 站：[从改文案到出片的整套工作流](https://www.bilibili.com/video/BV1iXsD6KEgT/)。

我做视频用的其他 skill 都放在[这里](https://github.com/syydaniel/skills)。

<sub>In English: makes 10 to 20 minute Bilibili explainers, from the script to the final render in DaVinci Resolve. The docs are in Chinese.</sub>
<!-- /series:foot -->

## 许可

MIT，见 `LICENSE`。片场里的字体用系统自带的；三维的主持小机器人是代码画的，可以随便起名、改颜色或换掉（见 `reference/导演表.md`）。床角被子的做法（先设计被面每一点的高度，再沿床垫包下去）学自 [room-at-dawn](https://github.com/Leonxlnx/room-at-dawn)（MIT）的思路，代码是这里自己写的。
