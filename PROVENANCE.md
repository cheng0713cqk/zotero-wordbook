# Wordbook 来源说明

## 当前状态

公开版本已存在。早期审查提出的继承代码许可问题尚未解决，发布记录不能证明授权。下列说明区分可核实的重构记录与仍缺少的证据。在确认来源之前建议暂停进一步公开发行。

本版沿用 Wordbook 1.x 和 2.0.x 的部分代码与数据格式。构建已独立，历史来源记录仍保留。复核使用用户提供的 Style 6.1.16 中可读脚本及语言资源，未取得 6.1.7 对应源码。未比对加密内容。相似性检查不能证明独立创作或分发许可。

2.1.1 继续改写词形段落分类、侧栏监听和节点查找、菜单编辑与复制、异步操作状态。语言资源按用途分组，保留 2.1.0 文案与旧命令兼容。

2.1.0 重新实现了词典分区与词性识别、图标创建、多语言词表、侧栏主要样式及多处界面处理。标签、悬停、独立窗口和 AI 等模块沿用 Wordbook 的实现。保留历史署名与授权文件。公开分发前仍需对继承部分确认权利。

第三方包取自 npm 官方仓库。vendor/sources.json 记录所下载归档的版本与 SHA-512。Lucide 取 UMD 导出的图形数据，键名见 vendor/icons.json。markdown-it 使用官方浏览器 UMD 文件并在局部模块作用域加载。附带的依赖授权文本按包声明的依赖版本取得，不表示已确认 UMD 内各依赖的精确构建版本。未运行第三方安装脚本。

## 历史记录 · 组件来源核查 · 2026-12-27

**当时的审查建议为暂缓公开源码、网页及 XPI，相关依据如下。** 既有 Wordbook 1.4.14 安装包中的 NOTICE 自述基于 Polygon 的 Ethereal Style 6.1.7 单词本组件。该记录不能证明具体文件来自哪套授权。Wordbook 独立维护，未获官方背书。

1. [公开仓库快照](https://github.com/MuiseDestiny/zotero-style/tree/ca397ac7d53b51dc0f0c5b25f7ccf3d8aa987cbf) 的 package.json 标注 2.6.7 和 AGPL-3.0-or-later。检查公开分支和标签未定位 6.1.7 的对应源代码。
2. [Gitee 发行提交](https://gitee.com/MuiseDestiny/plugins/commit/736719179c1c73029bc6828fdf448cbb97346c65) 的 [更新清单](https://gitee.com/MuiseDestiny/plugins/blob/736719179c1c73029bc6828fdf448cbb97346c65/update.json) 标记 6.1.7，源提交为 20f5f0a03e00583f49b33b5db714fac15e1b42d2。该源提交未出现在本次获取的公开 Git 历史中。
3. 同一快照的 [README](https://gitee.com/MuiseDestiny/plugins/blob/736719179c1c73029bc6828fdf448cbb97346c65/README.md) 标记 Style Pro，[商业许可](https://gitee.com/MuiseDestiny/plugins/blob/736719179c1c73029bc6828fdf448cbb97346c65/LICENSE) 限制修改、衍生和再分发。未取得当时的原版 XPI 做逐文件比对，不能断定所有继承代码均来自商业版，也不能从公开仓库推定均可发布。

请先核实原始取得渠道及适用条款，取得涵盖修改、衍生、源码公开和安装包分发的书面许可，或逐项证明开放来源并独立替换来源不明的实现与资源。保留已有许可和署名。核实后将相应源码、构建脚本、许可和变更记录随同版本提供。
