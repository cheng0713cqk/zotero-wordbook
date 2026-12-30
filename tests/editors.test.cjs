const {test}=require("node:test");
const assert=require("node:assert/strict");
const vm=require("node:vm");
const {read,assemble}=require("./load.cjs");
const moduleText=name=>read(__dirname,"../src/"+name+".js");
function fixture(){
  const timers=new Map(), doc={defaultView:{
    setTimeout(fn,ms){assert.equal(ms,600);timers.set(fn,fn);return fn;},
    clearTimeout(fn){timers.delete(fn);}
  }};
  const data={entries:[{id:"A",word:"working",note:"a"},{id:"B",word:"work"}]};
  const store={update:fn=>Promise.resolve().then(()=>fn(data))};
  const script=moduleText("fields")+"\n"+moduleText("editor")+"\n"+moduleText("desk-editor")+
    "\n({wbDraftState,wbFieldMethods,wbEditorMethods,deskFields,wbDeskBeforeSave,saveVocabularyField})";
  const api=vm.runInNewContext(script,{doc,store,closed:true,edit:null,vt:key=>key});
  const book={...api.wbFieldMethods,...api.wbEditorMethods,doc,store,
    supplementEditors:{note:api.wbDraftState(),forms:api.wbDraftState()}};
  return {...api,data,store,book,timers};
}
test("cleared forms remain empty and unedited dictionary forms stay available",()=>{
  const {book}=fixture();
  assert.equal(book.supplementValue({},"forms","plural"),"plural");
  assert.equal(book.supplementValue({forms:""},"forms","plural"),"");
  assert.equal(book.supplementValue({},"note","plural"),"");
});
test("debounced fields stay with their own entry on switching and are flushed before rename",async()=>{
  const {data,book,timers}=fixture();
  book.wbChanged("A","note","first");
  book.wbChanged("A","note","latest");
  book.wbChanged("B","note","other");
  book.wbChanged("A","forms","work");
  assert.equal(timers.size,3);
  await book.wbFlushFields("A");
  assert.equal(data.entries[0].forms,"work");
  assert.equal(data.entries[0].note,"latest");
  assert.equal(data.entries[1].note,undefined);
  assert.equal(timers.size,1);
  await [...timers.values()][0]();
  assert.equal(data.entries[1].note,"other");
});
test("flush waits for new text entered during an unfinished write",async()=>{
  const {store,data,book}=fixture();
  let resume;
  const gate=new Promise(resolve=>{resume=resolve;});
  store.update=async fn=>{await gate;return fn(data);};
  book.wbChanged("A","forms","one");
  const pending=book.saveSupplement("A","forms");
  book.wbChanged("A","forms","two");
  const done=book.wbFlushFields("A");
  resume();
  await Promise.all([pending,done]);
  assert.equal(data.entries[0].forms,"two");
  assert.equal(book.supplementEditors.forms.drafts.size,0);
});
test("failed save keeps draft, blocks rename and can be retried",async()=>{
  const {store,data,book}=fixture();
  const write=store.update;
  store.update=async()=>{throw Error("disk");};
  book.wbChanged("A","note","draft");
  await assert.rejects(book.wbFlushFields("A"),/note-error/);
  assert.equal(book.supplementEditors.note.drafts.get("A"),"draft");
  assert.equal(data.entries[0].note,"a");
  store.update=write;
  await book.wbFlushFields("A");
  assert.equal(data.entries[0].note,"draft");
  assert.equal(book.supplementEditors.note.errors.size,0);
});
test("desk rejects a stale edit and AI append cannot proceed",async()=>{
  const {data,deskFields,wbDeskBeforeSave}=fixture();
  deskFields.baselines.set(JSON.stringify(["A","note"]),"a");
  deskFields.wbChanged("A","note","local");
  data.entries[0].note="remote";
  await assert.rejects(wbDeskBeforeSave("A"),/未保存/);
  assert.equal(data.entries[0].note,"remote");
  assert.equal(deskFields.supplementEditors.note.drafts.get("A"),"local");
});
test("meaning edits mark manual overrides and removed rows cannot be silently recreated",async()=>{
  const {store,saveVocabularyField,data}=fixture();
  await saveVocabularyField(store,"A","meaning","manual");
  assert.equal(data.entries[0].edited,true);
  await assert.rejects(saveVocabularyField(store,"C","note","unavailable",{required:true}),/removed/);
});
test("packaging connects the new editors to both windows",()=>{
  const {parts}=assemble();
  assert.ok(parts.get("desk-detail.js").includes("addAIFormsButton(tools,store,x,info,()=>wbDeskBeforeSave(x.id,false))"));
  assert.match(parts.get("notebook-bind.js"),/wbFieldMethods,wbEditorMethods/);
  assert.doesNotMatch(parts.get("notebook-bind.js"),/renderSupplementEditor\(/);
});

test("manual AI completion writes after its button closes and preserves the latest saved content",async()=>{
  const src=moduleText("ai-and-base-forms");
  const append=src.slice(src.indexOf("function appendAIForms("),src.indexOf("function requestAIFormsForEntry("));
  const manual=src.slice(src.indexOf("const aiJobs="));
  let resolveRequest,fail=true;
  const win={AbortController,document:{},setTimeout,clearTimeout};
  const {add,wait}=vm.runInNewContext(append+manual+"\n;({add:addAIFormsButton,wait:async()=>{while(aiWorkers)await tick()}})",{
    running:true,aiDefault:()=>({id:"legacy",name:"默认配置",endpoint:"https://example.org",model:"test"}),WeakRef,tick:()=>new Promise(setImmediate),getPref:()=>2,Zotero:{getMainWindow:()=>win},offerUndo(){},
    btnWB:(parent,textContent,click)=>(parent.button={textContent,click,isConnected:true}),isVocabularyBaseForm:x=>!!x,
    parseAIForms:x=>x,requestAIFormsForEntry:()=>fail?Promise.reject(Error("offline")):new Promise(resolve=>resolveRequest=resolve)
  });
  const entry={id:"one",word:"working",createdAt:1,forms:"original",baseForm:""};
  const db={entries:[entry,{id:"other",forms:"untouched"}]};
  const store={subscribe:()=>()=>{},snapshot:()=>db,update:async fn=>fn(db)};
  const parent={}; add(parent,store,entry,()=>({forms:""})); const button=parent.button;
  button.click();await wait();
  assert.match(button.textContent,/重试/);
  fail=false;
  button.click();
  await Promise.resolve();
  assert.equal(button.disabled,true);
  button.isConnected=false;
  entry.forms="new manual edit";
  entry.baseForm="work manually entered";
  resolveRequest({markdown:"AI forms",candidates:["work"]});
  await wait();
  assert.match(entry.forms,/^new manual edit\n\n## AI 补全\n\n来自 默认配置 · test · \d{4}-\d{2}-\d{2}\n\nAI forms$/);
  assert.equal(entry.baseForm,"work manually entered");
  assert.equal(entry.word,"working");
  assert.equal(db.entries[1].forms,"untouched");
});
