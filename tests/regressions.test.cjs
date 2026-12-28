const test=require("node:test"),assert=require("node:assert/strict"),vm=require("node:vm");
const {assemble}=require("./load.cjs"),{parts,order}=assemble();
const js=order.slice(0,-1).map(f=>parts.get(f)).join("\n");
const names="expandOffsets,readDeskLayout,vocabularyCSS,renameVocabularyToBase,vocabularyEntryReading,dictionaryMarkdownPreview,deskSearchFields,wbKey";
let layout;
const api=vm.runInNewContext("(function(){"+js.replace("return {start,stop,attach:","return {"+names+",start,stop,attach:")+"\n})()",{Zotero:{locale:"zh-CN",Prefs:{get:()=>layout}},URL});
test("technical abbreviations and sentence-final variables retain the right PDF interval",()=>{
  for(const expected of ["The value is approx. 5 mm.","The density is ca. 10 kg.","The velocity is v.","The U.S. Department of Energy."]){
    const text=expected+" Next step.";
    for(const i of [4,expected.length-2]){
      const {from,to}=api.expandOffsets([...text].map(c=>({c})),i,i+1,false);
      assert.equal(text.slice(from,to),expected);
    }
  }
});
test("legacy detail order retains custom sections once and supplies missing sections",()=>{
  layout=JSON.stringify({order:["笔记","论文中的用法","词典例句","笔记"],left:300});
  const value=api.readDeskLayout();
  assert.equal(value.order.join(","),"笔记,论文中的用法,词形,关联词,词条信息");
  assert.equal(value.left,300);
});
test("cross-language homonyms stop a rename before lookup",async()=>{
  const entries=[{word:"working",baseForm:"work",id:"a",language:"en"},{word:"Work",id:"b",language:"auto"}];
  await assert.rejects(api.renameVocabularyToBase({snapshot:()=>({entries})},"a","work"),/重名/);
  assert.equal(entries[0].word,"working");
});
test("assembled sidebar includes current paper badge",()=>assert.ok(api.vocabularyCSS.includes(".zvb-current-paper")));
const desk=parts.get("desk.js"),predicates=parts.get("desk-list.js").split("  function render()")[0];
const controls=vm.runInNewContext(desk.slice(desk.indexOf("  const key=s=>"),desk.indexOf("  const toolbar="))+predicates+";({content,deskPredicate,hasDeskFilter})",
  {...api,data:{tags:[]},prefs:{scope:["词形"]},scopes:api.deskSearchFields});
test("dictionary forms are searchable, filterable and visible in the table",()=>{
  const e={word:"differential",meaning:"adj. 差别的 [ 复数 differentials 比较级 more differential 最高级 most differential ]",sources:[]};
  assert.ok(controls.deskPredicate({forms:1},"differentials")(e));
  assert.equal(controls.deskPredicate({forms:2},"")(e),false);
  assert.equal(controls.content(e)[10],"✓");
  e.forms="";
  assert.equal(controls.content(e)[10],"—");
  assert.ok(controls.deskPredicate({forms:2},"")(e));
});
test("unrestricted conditions do not light up the filter indicator",()=>{
  assert.equal(controls.hasDeskFilter({include:[],exclude:[],first:true,any:true,state:0,time:0}),false);
  for(const f of [{include:["a"]},{exclude:["b"]},{time:2},{note:1}])assert.ok(controls.hasDeskFilter(f));
});
