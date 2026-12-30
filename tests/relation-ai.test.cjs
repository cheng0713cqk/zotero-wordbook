const test=require("node:test"),assert=require("node:assert/strict");
const {sandbox,sample}=require("./scenarios.cjs");
const api=sandbox();
const profile={name:"测试",model:"demo",endpoint:"https://example.org",id:"test"};
function setup(){
  const db=sample(api,4),center=db.entries[0];
  center.note="原笔记";
  db.relations=["synonym","antonym","synonym"].map((type,i)=>({type,a:"r0",b:"r"+(i+1),note:"已有说明"}));
  return {db,center,rows:api.activeVocabularyRelations(db,center)};
}
test("relation payload sends only selected words and types unless explicitly enabled",()=>{
  const {center,rows}=setup();
  const payload=options=>JSON.parse(api.relationMessages(center,rows.slice(0,2),options)[1].content);
  const plain=payload({report:true});
  assert.deepEqual(plain.reportTypes,[]);
  assert.deepEqual(Object.keys(plain.pairs[0]),["id","word","type"]);
  assert.doesNotMatch(JSON.stringify(plain),/sample3|已有说明|Paper|测试|原笔记/);
  const rich=payload({notes:true,sentences:true});
  assert.equal(rich.pairs[0].note,"已有说明");
  assert.equal(rich.sentences.length,1);
  assert.equal(rich.pairs[0].sentences.length,1);
  assert.deepEqual([...api.relationGroups(rows)],["synonym"]);
  assert.deepEqual([...api.relationGroups([rows[0],rows[0]])],[]);
  assert.deepEqual(JSON.parse(api.relationMessages(center,rows,{report:false})[1].content).reportTypes,[]);
});
test("ordered plain summaries and one grouped report append to latest values",()=>{
  const {db,center,rows}=setup();
  const raw=JSON.stringify({pairs:[{id:2,text:"乙"},{id:1,text:"AI 辨析：甲"},{id:3,text:"丙"}],reports:{近义词:"区别与例句"}});
  const result=api.parseRelationAI("```json\n"+raw+"\n```",3,["synonym"]);
  db.relations[0].note="新".repeat(510);
  api.appendRelationAI(db,center,rows,result,profile);
  assert.equal(db.relations[0].note,"新".repeat(510)+"\n\n甲");
  assert.equal(db.relations[1].note,"已有说明\n\n乙");
  assert.match(center.note,/^原笔记[\s\S]*测试 · demo[\s\S]*近义词辨析/);
  assert.doesNotMatch(center.note,/反义词辨析/);
  api.parseVocabulary(db);
});
test("duplicate, missing and stale results cannot partially modify the library",()=>{
  const {db,center,rows}=setup();
  const pair={id:1,text:"甲"};
  assert.throws(()=>api.parseRelationAI(JSON.stringify({pairs:[pair,pair]}),2,[]));
  assert.throws(()=>api.parseRelationAI(JSON.stringify({pairs:[pair]}),1,["family"]));
  db.relations.pop();
  assert.throws(()=>api.appendRelationAI(db,center,rows,{notes:new Map([[1,"甲"]]),sections:[]},profile));
  assert.equal(db.relations[0].note,"已有说明");
});
test("single relation through the shared queue leaves the center note intact",async()=>{
  const {db,center,rows}=setup();
  const win={AbortController,setTimeout,clearTimeout,fetch:async()=>({ok:true,text:async()=>JSON.stringify({choices:[{message:{content:JSON.stringify({pairs:[{id:1,text:"短句"}]})}}]})})};
  const env=sandbox({URL,Zotero:{locale:"zh",Prefs:{get(){}},getMainWindow:()=>win},Services:{logins:{searchLoginsAsync:async()=>[]},prompt:{alert:(w,t,m)=>assert.fail(m)}}});
  env.queueRelationAI({update:async fn=>fn(db)},center,rows.slice(0,1),{},profile);
  await new Promise(setImmediate);
  assert.equal(db.relations[0].note,"已有说明\n\n短句");
  assert.equal(center.note,"原笔记");
  assert.equal(env.aiJobs.size,0);
});
test("comparison instructions follow only selected types and optional context",()=>{
  const {center,rows}=setup();
  const prompt=(selected,opts={})=>api.relationMessages(center,selected,opts)[0].content;
  for(const [type,label] of Object.entries({family:"同词族",confusable:"易混词",synonym:"近义词",antonym:"反义词",custom:"自定义"})){
    const single=prompt([{...rows[0],link:{type}}],{report:true});
    assert.ok(single.includes(label+"："));
    assert.match(single,/单行纯文本正文/);
    assert.doesNotMatch(single,/选词要点|sentences|note 是|undefined/);
  }
  assert.doesNotMatch(prompt(rows.slice(0,1)),/反义词：/);
  assert.match(prompt(rows,{sentences:true,notes:true}),/sentences[\s\S]*note 是/);
});
test("only eligible groups receive the structured report prompt unless cancelled",()=>{
  const {center,rows}=setup();
  const prompt=(selected,report)=>api.relationMessages(center,selected,{report})[0].content;
  assert.doesNotMatch(prompt(rows,false),/用法对照/);
  assert.doesNotMatch(prompt(rows.slice(0,2),true),/用法对照/);
  const text=prompt(rows,true);
  assert.match(text,/选词要点[\s\S]*用法对照[\s\S]*例句辨析/);
  assert.deepEqual(Object.keys(JSON.parse(text.split("\n")[1]).reports),["近义词"]);
});
test("brief summaries are per request and leave payload and group report intact",()=>{
  const {center,rows}=setup();
  for(const selection of [rows.slice(0,1),rows]){
    const messages=brief=>api.relationMessages(center,selection,{brief,report:true});
    const short=messages(true),normal=messages(false);
    assert.match(short[0].content,/极简模式/);
    assert.doesNotMatch(short[0].content,/40～80/);
    assert.match(normal[0].content,/40～80/);
    assert.doesNotMatch(normal[0].content,/极简模式/);
    assert.equal(short[1].content,normal[1].content);
    if(selection.length>1)assert.match(short[0].content,/选词要点/);
  }
});
