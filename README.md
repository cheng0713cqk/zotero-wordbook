# Wordbook · Zotero 单词本

在 Zotero 阅读论文时收藏单词和短语，保留原句与文献位置，复习时可以回到原文。

## 用法

- 在阅读器中划词并点「收藏」。在侧栏切换「当前论文」和「全部生词」。
- 在独立窗口按标签、来源文献或时间筛选。展开词条查看词形、笔记和论文中的用法。
- 手动关联词条，打开图谱查看关系。删除的词条可在回收站中恢复。
- 进入复习后按空格显示释义，用左右方向键评分。可在设置中修改快捷键，也可以导出 Anki 文本。

## 安装与数据

2.1.3 的插件清单声明支持 Zotero 10 和 11。按下方步骤构建 XPI，在 Zotero 插件管理器中选择「从文件安装插件」。本版不自动更新。

升级前请备份 Zotero 数据目录里的 `zotero-wordbook.json`。升级沿用已有词库与设置，请勿同时安装多个副本。

查词依赖 Translate for Zotero。AI 词形补全是可选功能，使用前请查看[数据与隐私](PRIVACY.md)。提交反馈时请移除 API Key、个人路径、词库和论文内容。

## 构建
使用 Node.js 24 和 PowerShell 7，在本目录执行。无需 npm、网络、旧项目或 Style 插件。

    node --test tests/*.test.cjs
    pwsh -NoProfile -File scripts/build.ps1

安装包位于 dist。如目标文件已存在，请用 -OutputDirectory 指定其他输出目录。Zotero 插件管理器中选择从文件安装 XPI。

## 功能检查
在 Zotero 中打开 PDF，检查侧栏、划词、发音、悬停和复习，随后检查管理窗口的筛选、关联和回收站。翻译依赖另装的 Translate for Zotero。AI 仅在配置后使用，详见 PRIVACY.md。

授权信息见 NOTICE.txt、PROVENANCE.md 及各资源许可。未确认可公开分发。


## 2.1.3 更新

修复论文原句截断、详情分区缺失、当前论文标识、复习队列覆盖、同名原形冲突、词形筛选和筛选状态提示。相关回归测试位于 tests 目录。

[历史来源](PROVENANCE.md) · [第三方声明](NOTICE.txt) · [许可文本](LICENSE)
