<p align="center"><img src="addon/wordbook.svg" width="76" alt="Wordbook"></p>

# Wordbook · Zotero 单词本

[English](README_EN.md) · [界面预览](https://cheng0713cqk.github.io/zotero-wordbook/) · [下载插件](https://github.com/cheng0713cqk/zotero-wordbook/releases/latest) · [使用指南](docs/guide.md) · [更新记录](CHANGELOG.md) · [问题反馈](https://github.com/cheng0713cqk/zotero-wordbook/issues/new/choose)

[![Release](https://img.shields.io/github/v/release/cheng0713cqk/zotero-wordbook)](https://github.com/cheng0713cqk/zotero-wordbook/releases)
[![下载量](https://img.shields.io/github/downloads/cheng0713cqk/zotero-wordbook/total)](https://github.com/cheng0713cqk/zotero-wordbook/releases)
![Zotero 10–11](https://img.shields.io/badge/Zotero-10%E2%80%9311-b32632)
[![测试与构建](https://github.com/cheng0713cqk/zotero-wordbook/actions/workflows/test.yml/badge.svg)](https://github.com/cheng0713cqk/zotero-wordbook/actions/workflows/test.yml)

在论文里遇到 **absorption**，划词收藏时一起保存原句和出处。下次读到它，悬停就能看释义。复习时点击来源，可以回到当初读到它的那一页。

![独立窗口按标签和论文整理词条，右侧展示原句与词形](docs/images/manager.png)

> 图片使用插件组件、模拟阅读页面和虚构词库演示。未使用真实论文或用户数据。兼容范围来自插件清单，实际界面随平台和主题变化。

## 安装与升级

1. 从[最新正式版](https://github.com/cheng0713cqk/zotero-wordbook/releases/latest)的 **Assets** 下载文件名以 **.xpi** 结尾的附件。
2. 打开 Zotero 插件管理器，从齿轮菜单选择「从文件安装插件」，选中下载的 XPI。
3. 打开 PDF，选中一个单词，点「收藏」。按 **Alt + Shift + B** 打开独立窗口。

升级前备份 Zotero 数据目录中的 `zotero-wordbook.json`。从 2.1.3 升级需要手动安装一次。2.1.4 起支持从 GitHub 检查更新。请勿同时安装多个副本。

## 阅读、整理与复习

| 阅读时查看释义 | 用图谱辨析易混词 |
| --- | --- |
| ![高亮与悬停卡片](docs/images/hover.png) | ![手动建立的单词关系](docs/images/graph.png) |
| 可调整高亮依据、样式与悬停延迟，点击喇叭听发音。 | 选中一个词，将另一个词拖到右侧「关联词」区域，填写类型和说明。 |

- **整理词库**　按论文、时间、标签、状态筛选，切换卡片或表格。左拖添加标签，误删可从回收站恢复。
- **补全词形**　可手填原形，也可配置自己的 AI 服务后台补全。查看「待改原形」后逐条决定是否改名。
- **复习与导出**　按空格显示释义，按 ← 再看看、→ 本轮记住了。可导出供 Anki 导入的文本。

查词依赖 Translate for Zotero。AI 为可选功能，在线发音、翻译和 AI 涉及向外部服务发送数据。使用前请阅读[数据与隐私](PRIVACY.md)。

## 开发与来源

[构建与贡献](CONTRIBUTING.md) · [发布流程](docs/releasing.md) · [安全反馈](SECURITY.md)

项目保留 [AGPL v3 文本](LICENSE)和[第三方声明](NOTICE.txt)。早期版本涉及 Ethereal Style，部分历史代码的分发依据仍待确认，详见[来源记录](PROVENANCE.md)。感谢 Polygon、Lucide 和 markdown-it 的贡献。
