const test=require("node:test"),assert=require("node:assert/strict"),vm=require("node:vm");
const {assemble}=require("./load.cjs");
const {order,parts}=assemble();
const code=order.slice(0,-1).map(k=>parts.get(k)).join("\n");
const doc={createElementNS:(_,tag)=>node(null,tag)};
function node(parent,tag,text=""){
  const result={ownerDocument:doc,tag,children:[],textContent:text,
    append(...items){this.children.push(...items)},replaceChildren(){this.children=[]},
    get firstChild(){return this.children[0]}};
  parent?.append(result);
  return result;
}
const shared=vm.runInNewContext("(function(){"+code.replace("return {start,stop,attach:",
  "return {VocabularyNotebook,defaultDeskLayout,appendWordbookSentence,start,stop,attach:")+"})()",
  {Zotero:{locale:"zh-CN"},URL});
test("desktop renders the sentence, links and subsequent sections on entry change",()=>{
  const source={title:"Turbine study",sentence:"An aero-turbine rotates.",pageLabel:"3"};
  const entry={word:"aero-turbine",id:"a",sources:[source],note:"my note",forms:"aero-turbines"};
  const detail=node(null,"div"),fields=[],opened=[];
  const context={...shared,doc,detail,data:{entries:[entry]},chosen:new Set(["a"]),edit:null,
    prefs:shared.defaultDeskLayout(),n:node,line:p=>node(p,"div"),info:()=>({}),
    b(p,label,fn){const button=node(p,"button",label);button.click=fn;return button},
    fold(p,title){const section=node(p,"details");node(section,"summary",title);return section},
    addAudioButton(){},wordStateToggle(){},tagBar(){},adapter:{},store:{},select(){},
    editor(p,x,k){fields.push(k);node(p,"div",x[k])},addVocabularyBaseFormControls(){},addAIFormsButton(p){node(p,"button","AI 补全");},
    renderVocabularyRelations(p){node(p,"div","relations")},actions:{open:s=>opened.push(s)},
    date:()=>"today",key:()=>"paper"};
  const draw=vm.runInNewContext(parts.get("desk-detail.js").split('  doc.addEventListener("dragend"')[0]+";drawDetail",context);
  draw();
  const sections=()=>detail.children.filter(n=>n?.tag==="details");
  assert.deepEqual(sections().map(n=>n.firstChild.textContent),["论文中的用法 · 1","词形","关联词","笔记","词条信息"]);
  const [sentence,button]=sections()[0].children[1].children;
  assert.equal(sentence.children.map(c=>c.textContent??c).join(""),source.sentence);
  assert.equal(sentence.children.find(c=>c.tag==="mark").textContent,entry.word);
  assert.match(button.textContent,/Turbine study.*3/);
  button.click();assert.equal(opened[0],source);
  assert.deepEqual(fields,["meaning","forms","note"]);
  assert.equal(sections()[2].children[1].textContent,"relations");
  assert.match(sections()[4].children[1].textContent,/1 篇文献/);
  entry.sources=[{title:"snapshot"},source];draw();
  assert.equal(sections()[0].children[1].children[0].children[1].textContent,entry.word);
  assert.equal(sections()[0].children.length,3);
  entry.sources=[];draw();assert.equal(sections().length,5);
});
