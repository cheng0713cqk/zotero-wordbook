# 参与 Wordbook 开发

先查阅 [来源记录](PROVENANCE.md) 和 [安全说明](SECURITY.md)。请只提交自己有权贡献的代码、图标、翻译和测试数据。引入第三方内容时列出来源、版本、许可证及文件范围，附带必要声明。

## 本地运行

使用 Node.js 24 和 PowerShell 7，在仓库根目录执行。默认构建无需安装 npm 包，也无需访问 Zotero 用户目录。

```powershell
node --test tests/*.test.cjs
pwsh -NoProfile -File scripts/build.ps1 -OutputDirectory dist/check
pwsh -NoProfile -File scripts/check-release.ps1 -OutputDirectory dist/check
```

构建拒绝覆盖已有 XPI。重复测试时为两条脚本指定同一个新目录。测试使用虚构词条。将新 XPI 安装到单独的 Zotero 测试配置，再执行[实机清单](docs/releasing.md)。

## 修改和提交

- 在独立分支中修改。模块顺序在 `src/order.json`，翻译在 `locale/messages.json`，样式在 `styles/`。请勿直接编辑打包后的 bootstrap.js。
- 修复缺陷时增加复现测试。修改存储结构时提供迁移与回退方案。不要把真实词库、路径、凭据和调试日志带入测试。
- 涉及数据发送请更新 PRIVACY.md。面向用户的变化记入 CHANGELOG.md 的 Unreleased。
- 提交前检查 `git diff --cached`，确认只包含预期文件。PR 请说明变更、运行环境、已执行测试与尚未验证的平台。
- 构建入口与资源清单变更需同时人工检查来源，不能只重算校验值。
