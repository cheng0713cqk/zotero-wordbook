const test=require("node:test"),assert=require("node:assert/strict"),vm=require("node:vm");
const {parts}=require("./load.cjs").assemble();
function fixture(){
  const items=new Map(),cache=new Map(),reads=[];
  const Zotero={
    DB:{queryAsync:async()=>[]},
    Items:{get:id=>items.get(id),getAsync:async ids=>ids.map(id=>items.get(id))},
    FullText:{findItemsWithContent:async()=>[...cache.keys()],getItemCacheFile:a=>({path:a.id})},
    File:{getContentsAsync:async id=>{reads.push(id);return cache.get(id)}}
  };
  const ctx={Zotero,setTimeout,getPref:()=>""};
  vm.runInNewContext(["context.js","reader.js","paper-rules.js","paper-search.js"].map(k=>parts.get(k)).join("\n"),ctx);
  function add(id,parentID,year,body){
    items.set(parentID,{id:parentID,getField:k=>k==="date"?year+"-01-01":"Paper"});
    items.set(id,{id,parentID,isPDFAttachment:()=>true});
    cache.set(id,body);
  }
  return {ctx,add,reads};
}
const yes=()=>true;
test("whole words, case, phrases and first sentence",()=>{
  const {ctx:c}=fixture(),re=c.paperPattern("calculate",false);
  for(const s of ["calculates","recalculate","calculate2","_calculate","écalculate","calculated"])assert.equal(c.paperSentence(s,re),undefined);
  assert.equal(c.paperSentence("Calculate.",c.paperPattern("calculate",true)),undefined);
  assert.equal(c.paperSentence("It calculates. See Fig. 3 to Calculate it. We calculate again.",re).sentence,"See Fig. 3 to Calculate it.");
  assert.equal(c.paperSentence("A plasma\n spray.",c.paperPattern("plasma spray",false)).sentence,"A plasma spray.");
});
test("year order, unknown last, one match per parent, limit after filtering, blank unlimited",async()=>{
  const {ctx:c,add,reads}=fixture();
  add(1,101,2026,"calculates");add(2,102,2025,"calculate.");add(3,102,2025,"calculate twice.");
  add(4,104,0,"calculate.");add(5,105,1999,"calculate.");
  for(const [order,max,expected] of [["desc",1,[2]],["asc",0,[5,2,4]],["desc",0,[2,5,4]]]){
    const rows=await c.paperCandidates("calculate",{policy:"all",minimum:1,sort:[["year",order]]},yes),out=[];
    await c.scanPapers(rows,c.paperPattern("calculate"),max,yes,r=>out.push(r.id));
    assert.deepEqual(out,expected);
    if(max)assert.deepEqual(reads,[1,2]);
    assert.ok(!reads.includes(3));
  }
});
test("cancel mid-read never emits stale hits",async()=>{
  const {ctx:c,add}=fixture();add(1,101,2026,"word");
  let active=true;
  c.Zotero.File.getContentsAsync=async()=>{active=false;return "word"};
  await c.scanPapers([{id:1,parent:101}],/word/,0,()=>active,()=>assert.fail());
});
test("PDF location skips prefix and maps real glyphs",()=>{
  const {ctx:c}=fixture();
  const chars=Array.from("calculates calculate.",(ch,i)=>({c:ch,rect:[i,0,i+1,1]}));
  const loc=c.paperLocation(chars,c.paperPattern("calculate"),3);
  assert.deepEqual([loc.pageIndex,loc.from,loc.to,loc.rects.length],[3,11,20,9]);
});
test("collection saves selected source once, concurrent duplicate leaves record untouched",async()=>{
  const {ctx:c}=fixture();
  const draft={entries:[]};
  Object.assign(c,{getVocabularyStore:()=>({update:async fn=>fn(draft)}),queueAutoAIForms(){},deskController:null});
  vm.runInNewContext(["schema.js","operations.js","capture.js"].map(k=>parts.get(k)).join("\n"),c);
  const source={libraryID:1,attachmentKey:"PDF",title:"Study",sentence:"We calculate.",pageIndex:1,pageLabel:"2",rects:[[0,0,1,1]],from:3,to:12};
  const input={word:"calculate",language:"auto",source,meaning:"计算",createOnly:true};
  const id=await c.collectSelection(input);
  c.wbCheckSources(draft.entries[0].sources);
  const before=JSON.stringify(draft);
  assert.equal(await c.collectSelection({...input,source:{...source,attachmentKey:"OTHER"}}),id);
  assert.equal(JSON.stringify(draft),before);
});
test("desk saves from chosen paper, updates all cards and jumps without a second save",async()=>{
  const {ctx:c,add}=fixture();
  add(1,101,2026,"We calculate mass.");add(2,102,2025,"We calculate heat.");
  const elements=[],data={entries:[]};
  function n(parent,tag,textContent){
    const e={parentNode:parent,addEventListener(){},tag,textContent,style:{},classList:{add(){},remove(){}},append(){},replaceChildren(){},
      focus(){},validity:{},querySelectorAll:()=>elements.filter(e=>e.className==="paper-save")};
    elements.push(e);return e;
  }
  const saved=[],selected=[];
  let notify;
  const store={snapshot:()=>data,subscribe:fn=>{notify=fn;return ()=>{};}};
  Object.assign(c,{
    nodeWB:n,lineWB:p=>n(p,"div"),checkWB:()=>({checked:false}),
    getVocabularyStore:()=>store,notebookActions:()=>({pronunciation(){}}),
    WordPronunciation:class{update(){}destroy(){}},
    layer(){const close=()=>{close.before?.();close.after?.();};return {body:n(n(null,"div"),"div"),close};}
  });
  Object.assign(c,{data,settings:{before(){}},toolbar:{},root:{},closed:false,flush(){},
    b(p,label,click){return Object.assign(n(p,"button",label),{click})},n,line:p=>n(p,"div"),
    doc:{createTextNode:x=>x},inputWB:(p,type,value)=>Object.assign(n(p,type),{value}),
    check:()=>({checked:false}),sel:()=>({value:"desc"}),getPref:k=>k==="paperLimit"?"10":false,
    vocabularyTerm:word=>({word}),addAudioButton(){},previousEntry:entries=>entries[0],
    paperHitInput:row=>({source:row}),collectSelection:async input=>{saved.push(input);data.entries.push({id:"target"});notify()},
    select:id=>selected.push(id),report:e=>{throw e}});
  c.btnWB=c.b;
  c.selectWB=(p,options,value,change)=>Object.assign(n(p,"select"),{value,change});
  vm.runInNewContext(parts.get("paper-dialog.js")+parts.get("desk-papers.js"),c);
  const button=label=>elements.find(e=>e.textContent===label);
  button("文献查词").click();
  elements.find(e=>e.tag==="search").value="calculate";
  await button("搜索").click();
  const cards=elements.filter(e=>e.className==="paper-save");
  assert.equal(cards.length,2);
  await cards[1].click();
  assert.equal(saved[0].source.id,2);
  assert.ok(cards.every(e=>e.textContent.includes("已收藏")));
  await cards[0].click();
  assert.deepEqual(selected,["target"]);assert.equal(saved.length,1);
  c.openPaperDialog(c.doc,c.select);
  assert.equal(elements.filter(e=>e.tag==="search")[2].value,"calculate");
  assert.equal(elements.filter(e=>e.className==="paper-save").length,4);
  const last=text=>elements.findLast(e=>e.textContent===text);
  const changePolicy=()=>elements.findLast(e=>e.tag==="select"&&e.value==="fallback").change("marked");
  last("筛选").click();changePolicy();last("取消").click();
  assert.equal(vm.runInNewContext("paperSession.rules",c),undefined);
  last("筛选").click();changePolicy();await last("应用").click();
  assert.equal(vm.runInNewContext("paperSession.task.rows.length",c),0);
  assert.equal(c.readPaperRules().policy,"fallback");
  last("筛选 •").click();last("恢复默认").click();await last("应用").click();
  assert.equal(vm.runInNewContext("paperSession.rules",c),undefined);
  assert.equal(vm.runInNewContext("paperSession.task.rows.length",c),2);
});
test("folder scope includes child papers only on request, standalone PDFs are eligible",async()=>{
  const {ctx:c,add}=fixture();
  vm.runInNewContext(parts.get("paper-dialog.js"),c);
  const folders=[{name:"Parent",id:11},{name:"Child",id:12,parentID:11}];
  c.Zotero.Libraries={getAll:()=>[{libraryType:"user",libraryID:1,name:"Library"}]};
  c.Zotero.Collections={getByLibrary:()=>folders,get:id=>folders.find(x=>x.id===id),getByParent:id=>folders.filter(x=>x.parentID===id)};
  assert.equal(c.paperFolders()[1].path,"Library / Parent / Child");
  assert.throws(()=>c.paperScope(99,true));
  add(1,101,2026,"word");add(2,102,2025,"word");add(3,103,2024,"word");
  const item=c.Zotero.Items.get;
  for(const id of [1,2,3])item(id).getCollections=()=>[];
  item(101).getCollections=()=>[13];item(102).getCollections=()=>[12];
  Object.assign(item(3),{parentID:null,getField:()=>"",getCollections:()=>[11]});
  for(const [children,ids] of [[true,[2,3]],[false,[3]]]){
    const rows=await c.paperCandidates("word",c.defaultPaperRules(),yes,c.paperScope(11,children));
    assert.deepEqual(Array.from(rows,r=>r.id),ids);
  }
});
test("automatic lookup is opt-in, uses saved meaning and shares the ongoing request",async()=>{
  const {ctx:c}=fixture();
  let auto=false,calls=0,entries=[];
  c.Zotero.PDFTranslate={api:{translate(){}}};
  Object.assign(c,{getPref:k=>k==="paperAutoLookup"&&auto,lookup:async()=>{calls++;return {meaning:"计算"}},
    previousEntry:items=>items[0],getVocabularyStore:()=>({snapshot:()=>({entries})})});
  const state=vm.runInNewContext(parts.get("paper-dialog.js")+";paperSession={}",c);
  const search=()=>c.runPaperSearch(state,{word:"calculate"},10);
  await search();assert.equal(calls,0);
  auto=true;
  const job=search();await c.translatePaper(state.task);await job;
  assert.equal(calls,1);assert.equal(state.task.meaning,"计算");
  entries=[{meaning:"自定义"}];await search();
  assert.equal(calls,1);assert.equal(state.task.meaning,"自定义");
});
test("paper shortcut honors customized modifiers, disabled shortcut and IME",()=>{
  const {ctx:c}=fixture();
  let key="Alt + Shift + F",opens=0;
  vm.runInNewContext(parts.get("shortcuts.js")+parts.get("paper-dialog.js"),c);
  Object.assign(c,{getPref:()=>key,openPaperDialog:()=>opens++});
  const e={key:"f",shiftKey:true,altKey:true,preventDefault(){},stopPropagation(){}};
  assert.equal(c.paperHotkey(e,{}),true);
  assert.equal(c.paperHotkey({...e,isComposing:true},{}),false);
  key="Ctrl + J";assert.equal(c.paperHotkey(e,{}),false);
  assert.equal(c.paperHotkey({...e,key:"j",shiftKey:false,altKey:false,ctrlKey:true},{}),true);
  key="";assert.equal(c.paperHotkey(e,{}),false);
  assert.equal(opens,2);
});
test("compared: save the chosen sentence without opening any reader, reload and prevent duplicates",async()=>{
  const {ctx:c}=fixture();
  const data={version:1,entries:[]};
  let opens=0;
  c.Zotero.Reader={open(){opens++;throw Error("PDF unavailable")}};
  c.Zotero.Items.get=()=>({libraryID:1,key:"TESTPDF1",getField:()=>"Study"});
  Object.assign(c,{getVocabularyStore:()=>({snapshot:()=>data,update:f=>f(data)}),getPref:()=>false,queueAutoAIForms(){},deskController:null});
  vm.runInNewContext(["schema.js","operations.js","capture.js","paper-dialog.js","library.js","tags-and-trash.js"].map(k=>parts.get(k)).join("\n"),c);
  const task=vm.runInNewContext('paperSession={task:{word:"compared",term:{word:"compared"},language:"auto"}};paperSession.task',c);
  const row={id:1,match:"Compared",sentence:"Compared to other review papers, this study is narrower."};
  await c.paperAction(task,row,true);
  assert.equal(data.entries.length,1,task.message);
  const saved=c.parseVocabulary(JSON.parse(JSON.stringify(data))).entries[0].sources[0];
  assert.equal(saved.sentence,row.sentence);assert.equal(saved.attachmentKey,"TESTPDF1");
  assert.equal(saved.pageIndex,undefined);
  await c.paperAction(task,row,true);
  assert.equal(data.entries.length,1);assert.equal(opens,0);
});
test("index navigation waits for a delayed PDF and reads unloaded pages through getPageData",async()=>{
  const {ctx:c}=fixture();
  let position;
  const app={};
  const view={_iframeWindow:{PDFViewerApplication:app},navigate:args=>position=args.position};
  const reader={_internalReader:{_primaryView:view}};
  setTimeout(()=>app.pdfDocument={numPages:2,getPageData:async({pageIndex})=>({
    chars:Array.from(pageIndex?"Compared to other studies":"Comparedness",c=>({c,rect:[1,2,3,4]}))
  })},10);
  await c.navigatePaperHit(reader,{match:"Compared"});
  assert.equal(position.pageIndex,1);assert.equal(position.rects.length,8);
});
test("annotation SQL, thresholds and five strategies apply before reading caches",async t=>{
  const {DatabaseSync}=require("node:sqlite");
  const db=new DatabaseSync(":memory:");
  t.after(()=>db.close());
  db.exec("CREATE TABLE itemAnnotations(itemID INTEGER,parentItemID INTEGER);CREATE TABLE items(itemID INTEGER,dateAdded TEXT);CREATE TABLE deletedItems(itemID INTEGER);"+
    "INSERT INTO itemAnnotations VALUES(51,1),(52,4),(53,2),(54,3);INSERT INTO deletedItems VALUES(54);"+
    "INSERT INTO items VALUES(51,'2020'),(52,'2023'),(53,'2024'),(54,'2025')");
  const {ctx:c,add,reads}=fixture();
  add(1,101,2020,"We calculate.");add(2,102,2024,"It calculates.");add(3,103,2025,"We calculate.");
  const get=c.Zotero.Items.get;
  const sibling={id:4,libraryID:1,key:"four",isPDFAttachment:()=>true};
  get(101).getAttachments=()=>[1,4];
  c.Zotero.Items.get=id=>id===4?sibling:get(id);
  c.Zotero.Items.getAsync=async ids=>ids.map(c.Zotero.Items.get);
  for(const id of [1,2,3])Object.assign(get(id),{libraryID:1,key:String(id)});
  c.Zotero.DB.queryAsync=(sql,args)=>db.prepare(sql).all(...args);
  c.getVocabularyStore=()=>({snapshot:()=>({entries:[{sources:[{libraryID:1,attachmentKey:"1"},{libraryID:1,attachmentKey:"four"}]}]})});
  async function run(policy,minimum=1,sort=c.defaultPaperRules().sort,word="calculate"){
    const ranked=await c.paperCandidates("calculate",{policy,minimum,sort},yes);
    const out=[];reads.length=0;
    await c.scanPapers(ranked,c.paperPattern(word),10,yes,r=>out.push(r.id),()=>{},policy);
    return {ranked,out};
  }
  const result=await run("fallback");
  assert.deepEqual(result.out,[1]);assert.deepEqual(reads,[2,1]);
  assert.equal(result.ranked[1].annotations,2);assert.equal(result.ranked[1].latest,"2023");
  assert.equal(result.ranked[2].annotations,0);
  assert.deepEqual((await run("fill")).out,[1,3]);
  assert.deepEqual((await run("plain")).out,[3]);
  assert.deepEqual((await run("marked",3)).out,[]);
  assert.deepEqual((await run("all")).out,[3,1]);
  const sorted=await run("all",1,[["words","desc"],["latest","desc"]]);
  assert.equal(sorted.ranked[0].words,1);
  assert.deepEqual(Array.from(sorted.ranked,r=>r.id),[1,2,3]);
  assert.deepEqual((await run("fallback",3)).out,[3,1]);
  add(1,101,2020,"We calculated.");
  assert.deepEqual((await run("fallback")).out,[3]);assert.deepEqual(reads,[2,1,3]);
});
test("custom rules are validated and existing ascending year preference migrates",()=>{
  const {ctx:c}=fixture();
  let raw="bad";
  c.getPref=k=>k==="paperYear"?"asc":raw;
  const initial=c.readPaperRules();
  assert.equal(initial.policy,"fallback");assert.equal(initial.sort[0][1],"asc");
  raw=JSON.stringify({policy:"plain",minimum:3,sort:[["added","asc"]]});
  assert.equal(c.readPaperRules().minimum,3);
  raw=JSON.stringify({policy:"plain",minimum:0,sort:[]});
  assert.equal(c.readPaperRules().minimum,1);
});
