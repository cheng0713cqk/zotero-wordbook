const test=require("node:test"),assert=require("node:assert/strict"),vm=require("node:vm");
const {assemble}=require("./load.cjs");
const {parts,order}=assemble();
const js=order.slice(0,-1).map(f=>parts.get(f)).join("\n");
function load(locale){
  return vm.runInNewContext("(function(){'use strict';"+js.replace("return {start,stop,attach:","return {vt,wbGlyphs,vocabularyCSS,dictionaryMarkdownHTML,vocabularyReadingContent,start,stop,attach:")+"\n})()",{Zotero:{locale},URL});
}
const api=load("zh-CN");
test("independent resources and icon geometry",()=>{
  require("../scripts/verify.cjs");
  for(const name of Object.keys(require("../vendor/icons.json")))assert.ok(api.wbGlyphs[name].length);
  assert.equal(api.vt("title"),"单词本");
  assert.equal(load("en-US").vt("title"),"Wordbook");
});
test("panels include required styles and have no unresolved build placeholders",()=>{
  for(const marker of ["zvb-header-actions","zvb-st-action-menu","zvb-tag-filter","zvb-settings","zvb-word-row","zvb-dictionary-markdown"])assert.ok(api.vocabularyCSS.includes(marker));
  assert.doesNotMatch(api.vocabularyCSS,/\$\{|\/\*css:/);
  assert.equal(api.vocabularyCSS.split("{").length,api.vocabularyCSS.split("}").length);
});
test("mixed definitions, phonetics, morphology and fenced examples",()=>{
  const parse=api.vocabularyReadingContent;
  const entry=parse("current","current 英 [kʌrənt] 美 /kʌrənt/ n. 电流；adj. 当前的；网络释义：现在");
  assert.equal(entry.partOfSpeech,"n. · adj.");
  assert.equal(entry.groups[2].network,true);
  assert.match(entry.metadata,/英/);
  const sample=parse("work","work\n\n~~~\n## 词形\n~~~\n## 词形\n复数：works\n## 例句\nhidden",true);
  assert.equal(sample.forms,"复数：works");
  assert.match(sample.meaning,/## 词形/);
  assert.doesNotMatch(sample.meaning,/hidden/);
  assert.equal(parse("x",String.fromCharCode(96)+"n."+String.fromCharCode(96)+"\n释义").partOfSpeech,"n.");
});
test("Markdown suppresses executable HTML and remote images",()=>{
  const out=api.dictionaryMarkdownHTML("**system** <script>bad()</script> ![alt](https://example.org/x)");
  assert.match(out,/<strong>system<\/strong>/);
  assert.doesNotMatch(out,/<script|<img|example.org/);
});

test("bold form labels retain continuation lines, fenced blocks remain literal",()=>{
  const data=api.vocabularyReadingContent("word","n. 单词\n**复数：words**\nvariants\n\nusage\n~~~\n## 词形\n~~~",true);
  assert.equal(data.forms,"**复数：words**\nvariants");
  assert.match(data.meaning,/usage/);
  assert.match(data.meaning,/## 词形/);
});
test("both locales cover every published command and use distinct namespaced keys",()=>{
  const {paths,catalog,localize}=vm.runInNewContext(parts.get("strings.js")+"\n({paths:wbMessagePaths,catalog:wbCatalog,localize:wbLocalize})");
  assert.equal(new Set(Object.values(paths)).size,Object.keys(paths).length);
  for(const [command,path] of Object.entries(paths)){
    const [group,name]=path.split(".");
    for(const locale of ["zh-CN","en-US"]){
      assert.ok(catalog[group][name][locale]);
      assert.equal(localize(command,locale),localize(path,locale));
    }
  }
});
