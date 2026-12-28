const test=require("node:test"),assert=require("node:assert/strict"),vm=require("node:vm");
const {assemble,read,root}=require("./load.cjs");
const {parts,order}=assemble();
test("reader subscriptions deduplicate, detach and ignore stale initialization",async()=>{
  const events=new Map(),reader={},sessions=new Map();
  let calls=0,notify;
  const api=vm.runInNewContext(read(__dirname,"../src/reader-events.js")+"\n;({bindReaderEvents,releaseReaderEvents})",{
    running:true,sessions,config:{},getReaderInstances:()=>[reader],connectReader:()=>calls++,attempt:f=>f(),report:e=>{throw e},
    Zotero:{Reader:{registerEventListener:(k,f)=>events.set(k,f),unregisterEventListener:(k,f)=>{assert.equal(events.get(k),f);events.delete(k)}},
      Notifier:{registerObserver:o=>{notify=o.notify;return 0},unregisterObserver:n=>{assert.equal(n,0);notify=null}}}
  });
  api.bindReaderEvents();notify();events.get("renderToolbar")({reader});
  await new Promise(setImmediate);assert.equal(calls,1);
  notify();api.releaseReaderEvents();await new Promise(setImmediate);
  assert.equal(calls,1);assert.equal(events.size,0);assert.equal(notify,null);
});

test("desk filter preserves time boundaries, scopes and field combinations",()=>{
  const code=read(__dirname,"../src/desk-list.js").split("  function render()")[0];
  const predicate=vm.runInNewContext(code+";deskPredicate",{
    scopes:["word","meaning","forms","note","tags","sentence","title"],
    prefs:{scope:["word","title"]},wbKey:s=>s.toLowerCase()
  });
  const entry={word:"working",baseForm:"work",meaning:"ignored",sources:[{title:"Thermal"}],
    createdAt:+new Date(2026,5,10,23,59),mastered:false};
  const match=(f,q="")=>predicate(f,q,new Date(2026,5,11,12))(entry);
  assert.ok(match({time:2,state:1,meaning:1,note:2},"thermal"));
  assert.ok(match({time:3},"work"));
  assert.ok(!match({time:1}));
  assert.ok(!match({},"ignored"));
  assert.ok(!match({state:2}));
});
