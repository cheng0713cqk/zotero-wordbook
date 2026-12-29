# 维护者发布清单

当前流程只支持正式版 x.y.z。普通提交和 PR 只检查，不发布。推送正式版本标签将生成未公开草稿，最终发布由维护者确认。不要重打、移动或复用已发布标签。

## 准备

1. 检查 [来源记录](../PROVENANCE.md) 中未解决的问题。发布前确认继承代码的分发依据、第三方许可和所需署名。保存可核验的证据，不上传私人邮件。未确认时先暂停公开发行。
2. 更新 addon/manifest.json 中的版本号。保持插件 ID 与更新地址稳定。核对 PRIVACY.md、NOTICE.txt、PROVENANCE.md 中适用版本和数据流。在 CHANGELOG.md 的 Unreleased 下方新建对应版本二级标题，格式如 `## [2.1.17]`，把待发布内容移过去。
3. 按[贡献指南](../CONTRIBUTING.md)测试、构建、校验，并用单独配置做实机验证。记录实际测试过的系统与 Zotero 版本。
4. 推送经审查的提交到 main，确认 Check Wordbook 通过。使用以下命令前先确认本地 HEAD 即要发布的提交。若已有同名标签，立即停止。

```powershell
git status -sb
git log -1 --oneline
$v = (Get-Content addon/manifest.json -Raw | ConvertFrom-Json).version
git tag -a "v$v" -m "Wordbook $v"
if ($LASTEXITCODE -eq 0) { git push origin "refs/tags/v$v" }
```

## 实机清单

- [ ] 备份旧词库，验证升级后旧设置、笔记、原形、标签顺序、关联、回收站、复习进度与数量。
- [ ] 打开 PDF，测试划词收藏、查词、发音、高亮悬停、侧栏菜单和原文跳转。
- [ ] 测试卡片与表格、左拖加标签、右拖建关联、内部排序和图谱。
- [ ] 用虚构数据验证 AI 失败重试、切换词条、手填原形保护、同名冲突与后台写回。
- [ ] 验证快捷键、复习恢复、导出与回收站恢复。关闭联网选项再试一次。

## 草稿与发布后核对

- Actions 中的 Prepare release draft 按标签构建，校验版本、ID、兼容范围、URL、SHA-256 和包内清单。工作流需要仓库允许 Actions 写入 contents。
- 复核草稿提交、说明以及同一次构建的 XPI 和 updates.json。不要用其他构建的附件替换其中之一。确认发布为正式版及 Latest，保留旧版。测试版不要走这条流程。
- 若工作流失败，先检查是否已有部分草稿，避免重复。手动回退流程为在相同标签的干净检出中构建和校验，将两个文件上传到该标签的草稿，检查无误后发布。
- 发布后从 Latest 下载清单及对应 XPI，核实版本、链接与 SHA-256。用开启自动更新的旧版测试实际升级，并检查词库。若有问题，发布更高修复版本，保留原安装包。

[仓库设置](maintainers.md) · [来源核实清单](rights-review.md)
