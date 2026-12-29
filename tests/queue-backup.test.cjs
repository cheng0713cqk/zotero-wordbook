const test=require('node:test'),assert=require('node:assert/strict');
const {sandbox,sample}=require('./scenarios.cjs');
const tick=()=>new Promise(setImmediate);
function queue(n){
  const api=sandbox(),db=sample(api,n),log=[],pending=[],buttons=[];
  Object.assign(api.defaults,{aiAutoForms:true,aiEndpoint:"https://example.org",aiModel:"test"});
  const store=new api.VocabularyStore({read:async()=>db,write:async()=>{}});
  api.setup((win,e,reading,signal)=>new Promise((resolve,reject)=>{
    log.push(e.word);pending.push(()=>resolve({markdown:"forms",candidates:[]}));
    signal.addEventListener("abort",()=>reject(Error("aborted")));
  }),(p,text,click)=>buttons[p]={click,isConnected:true});
  const auto=i=>api.queueAutoAIForms(store,db.entries[i].id,i+1,{});
  const add=i=>api.addAIFormsButton(i,store,db.entries[i],()=>({forms:""}));
  return {api,store,db,buttons,log,pending,auto,add};
}
test("shared jobs deduplicate, prioritize manual work, cancel waiting and clean up on deletion",async()=>{
  const {api,store,db,buttons,log,pending,auto,add}=queue(6);
  await store.load();
  db.entries.forEach((_,i)=>add(i));
  auto(0);auto(0);buttons[0].click();auto(1);auto(2);auto(3);buttons[3].click();buttons[4].click();
  assert.deepEqual(log,["sample0","sample1"]);
  assert.equal(buttons[0].disabled,true);
  pending.shift()();await tick();
  assert.equal(log[2],"sample4");
  await api.removeVocabularyEntries(store,new Set([db.entries[1].id]));
  await tick();assert.equal(log[3],"sample2");
  assert.equal(api.aiJobs.has(db.entries[1].id),false);
  api.clearAIJobs();await tick();assert.equal(api.aiJobs.size,0);
});
test("100 synthetic requests respect concurrency and all complete",async()=>{
  const {api,store,log,pending,auto}=queue(100);
  await store.load();
  for(let i=0;i<100;i++)auto(i);
  while(pending.length){assert.ok(pending.length<=2);pending.shift()();await tick();}
  assert.equal(log.length,100);assert.equal(api.aiJobs.size,0);
  assert.ok(store.data.entries.every(e=>e.forms==="forms"));
});
function disk(){
  let now=1700000000000;
  const api=sandbox({Date:class extends Date{static now(){return now;}}});
  const path="zotero-wordbook.json",files=new Map([[path,JSON.stringify(sample(api,6))]]);
  const io={exists:async p=>files.has(p),getChildren:async p=>[...files.keys()].filter(k=>k.startsWith(p)&&k!==p),
    makeDirectory:async p=>files.set(p,""),readUTF8:async p=>files.get(p),remove:async p=>files.delete(p),
    writeUTF8:async(p,v,o)=>{if(o.backupFile)files.set(o.backupFile,files.get(p));files.set(p,v);}};
  const store=new api.VocabularyStore(api.wordbookDisk(path,io));
  return {api,path,files,io,store,advance:()=>now+=86400001};
}
test("daily rotation protects manual backups, validates before restore and preserves pre-restore state",async()=>{
  const {api,store,files,path,advance}=disk();
  api.defaults.backupKeep=2;
  const saved=await store.backup();
  for(let i=1;i<=4;i++){await store.update(d=>d.entries[0].note=String(i));advance();}
  const names=await store.listBackups();
  assert.equal(names.filter(n=>n.startsWith("auto-")).length,2);
  assert.ok(names.includes(saved));
  const last=files.get(path);
  assert.equal(await store.restore(saved,()=>false),false);
  assert.equal(files.get(path),last);
  await assert.rejects(store.restore("../outside",()=>true));
  await store.restore(saved,()=>true);
  assert.equal(store.data.entries[0].note,undefined);
  assert.equal(store.data.relations.length,12);
  assert.ok([...files].some(([k,v])=>k.includes("before-")&&v===last));
  const dest=[...files.keys()].find(k=>k.endsWith(saved));
  files.set(dest,"{}");await assert.rejects(store.restore(saved,()=>true));
  assert.equal(store.data.entries.length,6);
});
test("failed safety copy prevents replacement and malformed main file is preserved",async()=>{
  const {api,store,io,files,path}=disk();
  const saved=await store.backup();
  files.set(path,"{broken");
  const recovered=new api.VocabularyStore(api.wordbookDisk(path,io));
  const write=io.writeUTF8;
  io.writeUTF8=async()=>{throw Error("full")};
  await assert.rejects(recovered.restore(saved,()=>true),/full/);
  assert.equal(files.get(path),"{broken");
  io.writeUTF8=write;
  await recovered.restore(saved,()=>true);
  assert.equal(recovered.data.entries.length,6);
  assert.ok([...files.keys()].some(k=>k.includes("damaged-")));
});

test("disabling automatic copies keeps manual snapshots; stale pending writes cannot undo a restore",async()=>{
  const {store,api}=disk();
  api.defaults.backupEnabled=false;
  const name=await store.backup();
  await store.update(db=>db.entries[0].note="edit");
  assert.ok(!(await store.listBackups()).some(n=>n.startsWith("auto-")));
  const restore=store.restore(name,()=>true);
  const stale=store.update(db=>db.entries[0].note="stale");
  await restore;
  await assert.rejects(stale,/重新操作/);
  assert.equal(store.snapshot().entries[0].note,undefined);
});
test("failed writes keep the committed snapshot and retry remains possible",async()=>{
  const {store,io}=disk();
  await store.load();
  const write=io.writeUTF8;
  io.writeUTF8=async()=>{throw Error("disk full")};
  await assert.rejects(store.update(d=>d.entries[0].note="unwritten"),/disk full/);
  assert.equal(store.snapshot().entries[0].note,undefined);
  io.writeUTF8=write;
  await store.update(d=>d.entries[0].note="saved");
  const copy=store.snapshot();
  copy.entries[0].note="outside";
  assert.equal(store.snapshot().entries[0].note,"saved");
});
test("expired AI failures release their state, listeners and retry message",async()=>{
  let expire,button;
  const api=sandbox({Zotero:{locale:"zh",Prefs:{get(){}},getMainWindow:()=>({
    AbortController,clearTimeout(){},setTimeout(cb,ms){assert.equal(ms,300000);expire=cb;return 1}
  })}});
  const store=new api.VocabularyStore({read:async()=>sample(api,1)});
  await store.load();
  api.setup(async()=>{throw Error("offline")},(p,t,click)=>button={isConnected:true,click});
  api.addAIFormsButton({},store,store.data.entries[0],()=>({forms:""}));
  button.click();await tick();
  assert.match(button.textContent,/重试/);
  expire();
  assert.equal(api.aiJobs.size,0);
  assert.equal(button.textContent,"AI 补全");
});
