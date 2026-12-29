# Wordbook for Zotero

[简体中文](README.md) · [Live gallery](https://cheng0713cqk.github.io/zotero-wordbook/) · [Download XPI](https://github.com/cheng0713cqk/zotero-wordbook/releases/latest) · [Changes](CHANGELOG.md) · [Report an issue](https://github.com/cheng0713cqk/zotero-wordbook/issues/new/choose)

Save a term with the sentence and paper where you found it. Hover over highlights to see definitions, build links between related words, and return to the original passage during review.

![Wordbook with a sample paper and a synthetic vocabulary list](docs/images/reader.png)

## Get started

The manifest targets Zotero 10 and 11. Download the **.xpi** under **Assets** and choose **Install Plugin From File** in Zotero's plugin manager. Back up `zotero-wordbook.json` in the Zotero data directory before upgrading. Users on 2.1.3 must update manually once. GitHub updates are supported from 2.1.4.

- Select text in a PDF and click the bookmark action or press **Alt + Shift + V**. Dictionary lookup requires Translate for Zotero.
- Press **Alt + Shift + B** to manage entries. Drag left to tag a word or right to link it to the selected entry. Reorder relations by holding and dragging. Deleted entries remain in Trash until manually removed.
- During review, press **Space** to reveal the meaning, **←** to try again or **→** to mark the word remembered for this round. Shortcuts are configurable. Export text for Anki from settings.
- Optional AI morphology uses a Chat Completions endpoint, model and key. Test the connection before use. Background completion appends results to the original entry even after switching views. Check generated content before relying on it.

![Manual relations in the graph](docs/images/graph.png)

These previews use plugin components with synthetic data in a simulated reader. Some controls are in Chinese.

## Privacy and project status

Words, excerpts and notes are stored locally. Translation sends selections to the configured translation service. Pronunciation sends text to Youdao. AI sends the term and part of speech along with instructions. If enabled, the request also includes up to 1,200 characters of the definition. The API key is kept in the local login manager. See [privacy details](PRIVACY.md) and [security reporting](SECURITY.md).

Build with Node.js 24 and PowerShell 7 using `node --test tests/*.test.cjs` and `pwsh -NoProfile -File scripts/build.ps1`. See [contributing](CONTRIBUTING.md). The repository includes the [AGPL v3 text](LICENSE) and [third-party notices](NOTICE.txt). Distribution rights for some inherited material remain unresolved. See [provenance](PROVENANCE.md).
