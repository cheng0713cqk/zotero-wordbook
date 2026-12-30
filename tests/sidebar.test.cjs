const {test}=require("node:test");
const assert=require("node:assert/strict"),vm=require("node:vm");
const {assemble,read,root}=require("./load.cjs");
const {order,parts}=assemble();
function api(){
  const source=order.slice(0,-1).map(name=>parts.get(name)).join("\n");
  const exports="return {followSidebarRelation,VocabularyNotebook,vocabularyMeaning,vocabularySourceGroups,vocabularyView,resumableReview,validateReviewSessions,start,stop,attach:";
  return vm.runInNewContext('(function(){"use strict";\n'+source.replace("return {start,stop,attach:",exports)+"\n})()",{
    Zotero:{locale:"zh-CN",Prefs:{get:()=>undefined}},URL,setTimeout,clearTimeout
  });
}
const now=api();
const paper={libraryID:1,attachmentKey:"A",parentKey:"P",siblingKeys:["A","B"]};
const source=(attachmentKey,meaning)=>({libraryID:1,attachmentKey,title:"Study "+attachmentKey,meaning,sentence:"A system works.",pageLabel:"1"});
const entries=["system","work","working"].map((word,i)=>({id:word,word,meaning:"n. 系统",note:i===2?"注释":"",mastered:i===2,createdAt:i,
  sources:i===0?[source("C","other"),source("B","sibling"),source("A","direct")]:[source(i===1?"B":"C")]}));
function setup(data){
  const book=Object.create(now.VocabularyNotebook.prototype);
  return Object.assign(book,{data,all:true,alive:true,search:{value:""},filter:"all",sort:"oldest",
    reviewBases:new Map(),pendingReviews:new Map(),actions:{paper:()=>paper,setting:()=>true},root:{focus(){}},
    store:{update:async f=>{const result=f(data);now.validateReviewSessions(data.reviewSessions);return result;}},
    closeSettings(){},closeScope(){},render(){},renderStatus(){}});
}
const flush=()=>new Promise(resolve=>setImmediate(resolve));
test("resume skips removed rows and retry rounds never overwrite saved progress",async()=>{
  const data={entries};
  const first=setup(data);
  first.startReview();
  assert.equal(first.review.ids.join(","),"system,work");
  first.rate(false);
  assert.equal(first.review.index,0);
  first.review.revealed=true;
  first.rate(false);
  await flush();
  const next=setup(data);
  next.startReview();
  assert.equal(next.review.index,1);
  assert.equal(next.review.again[0],"system");
  const filtered=now.resumableReview(data.reviewSessions[0],entries.slice(1));
  assert.equal(filtered.index,0);
  assert.equal(filtered.again.length,0);
  next.review.revealed=true;
  next.rate(true);
  await flush();
  assert.equal(data.reviewSessions,undefined);
  next.startReview(next.review.again);
  assert.equal(next.review.persistent,false);
  assert.equal(data.reviewSessions,undefined);
});
test("two windows cannot roll back another window's progress or resurrect a replaced queue",async()=>{
  const data={entries},a=setup(data),b=setup(data);
  a.startReview();await flush();
  b.startReview();await flush();
  a.review.revealed=true;a.rate(true);await flush();
  b.persistReview();await flush();
  assert.equal(data.reviewSessions[0].index,1);
  assert.ok(b.notice);
  a.startReview(undefined,true);await flush();
  b.review.revealed=true;b.rate(false);await flush();
  assert.equal(data.reviewSessions[0].id,a.review.id);
  assert.equal(data.reviewSessions[0].index,0);
});
test("paper and global sessions coexist; duplicate scopes and invalid retry IDs are rejected",async()=>{
  const data={entries},a=setup(data);
  a.startReview();await flush();
  a.all=false;a.startReview();await flush();
  assert.equal(data.reviewSessions.length,2);
  const session=data.reviewSessions[0];
  assert.throws(()=>now.validateReviewSessions([session,session]));
  assert.throws(()=>now.validateReviewSessions([{...session,again:["missing"]}]));
});
function fixture(){
  const book=setup({entries});
  const doc={createElementNS:(_,name)=>node(name),createDocumentFragment:()=>node("fragment"),createTextNode:text=>text};
  function node(name){
    return {name,ownerDocument:doc,style:{},classList:{add(){}},dataset:{},children:[],get childNodes(){return this.children;},
      removeAttribute(k){delete this[k];},setAttribute(k,v){this[k]=v;},append(...args){this.children.push(...args);},addEventListener(type,fn){this[type]=fn;},
      replaceChildren(...args){this.children=args;},insertBefore(child,before){this.children.splice(before?this.children.indexOf(before):this.children.length,0,child);}};
  }
  Object.assign(book,{doc,body:node("body"),expandedDefinitions:new Map(),expandedSenses:new Map(),contextGroups:new Map(),
    renderSupplement(){},listLimit:100,toolsStats:node("div")});
  book.actions.sourceIcon=()=>"document";
  return book;
}
test("shared list, detail and review controls render and reveal the rating buttons",()=>{
  const b=fixture();
  b.wbList();
  assert.equal(b.body.children[0].children.length,3);
  b.body.replaceChildren();
  b.renderDetail(entries[0]);
  assert.equal(b.body.children[0].className,"zvb-detail-head");
  b.startReview();
  b.body.replaceChildren();b.renderReview();
  const reveal=b.body.children.at(-1);
  assert.equal(reveal.dataset.action,"reveal");
  reveal.click();
  b.body.replaceChildren();b.renderReview();
  assert.equal(b.body.children.at(-1).children.map(btn=>btn.dataset.action).join(","),"again,remembered");
});

test("meaning edit keeps an empty draft and focuses after render, copy uses saved meaning",()=>{
  const book=fixture(),row=entries[0];
  const create=book.doc.createElementNS;
  let focused,rendered=false,clipboard;
  book.doc.createElementNS=(ns,name)=>{
    const el=create(ns,name);
    if(name==="textarea"){
      el.matches=()=>true;
      el.focus=()=>{assert.equal(rendered,true);focused=el;};
    }
    return el;
  };
  book.actions.copy=text=>{clipboard=text;};
  book.meaning=()=>"saved";
  book.drafts=new Map([[row.id,""]]);
  book.render=()=>{book.renderMeaningEditor(row);rendered=true;};
  book.editMeaning(row);
  assert.equal(focused.value,"");
  assert.equal(book.pendingMeaningFocus,undefined);
  book.copyEntry(row);
  assert.equal(clipboard,row.word+"\nsaved");
  book.drafts.clear();
  book.editMeaning(row);
  assert.equal(book.drafts.get(row.id),"saved");
});
test("operation lock skips duplicate, failure clears lock and closed panel stays closed",async()=>{
  const book=fixture();
  let finish,calls=0,draws=0;
  book.render=()=>draws++;
  const pending=book.run(()=>new Promise(resolve=>{finish=resolve;}));
  await book.run(()=>calls++);
  assert.equal(calls,0);
  finish(false);await pending;
  assert.equal(book.notice,"");
  await book.run(()=>{throw new Error("expected");});
  assert.equal(book.busy,false);
  assert.ok(book.notice);
  await book.run(()=>{book.alive=false;});
  assert.equal(draws,2);
  assert.equal(book.busy,false);
});

test("empty restart preserves progress and searches have separate review queues",async()=>{
  const data={entries},book=setup(data);
  book.startReview();book.review.revealed=true;book.rate(false);await flush();
  const original=JSON.stringify(data.reviewSessions);
  book.filter="mastered";book.startReview(undefined,true);await flush();
  assert.equal(JSON.stringify(data.reviewSessions),original);
  book.filter="all";
  for(const word of ["system","work"]){
    book.search.value=word;book.startReview();await flush();
    assert.equal(book.review.ids.join(","),word);
  }
  book.search.value="";book.startReview();await flush();
  assert.equal(book.review.index,1);
  assert.equal(data.reviewSessions.length,3);
});

test("sidebar word tooltip shows definitions and preserves the accessible word label",()=>{
  const b=fixture(),entry={...entries[0],word:"Powder",meaning:"n. 粉末；细面；散粉； v. 使成粉末；网络释义：粉体"};
  const row=b.wbRow(entry);
  const tip=r=>r["aria-description"];
  assert.equal(row.name,"button");
  assert.equal(row.dataset.action,"details");
  assert.equal(row.children[0].children[0].children.at(-1).name,"span");
  assert.ok(!row.title);
  assert.match(tip(row),/粉末.*粉体/);
  assert.doesNotMatch(tip(row),/Powder|学习中/);
  assert.match(row["aria-label"],/Powder/);
  assert.match(tip(b.wbRow({...entry,edited:true,meaning:"## 第一义\n粉末\n## 第二义\n**磨粉**"})),/粉末.*磨粉/);
});

test("sidebar sorts by word, modification time and distinct documents in both directions",()=>{
  const rows=[
    {...entries[0],word:"Zulu",updatedAt:1,sources:[source("A","x"),source("A","y"),source("A","z")]},
    {...entries[1],word:"alpha",updatedAt:9,sources:[source("A","x"),source("B","y")]}
  ];
  const words=order=>now.vocabularyView(rows,"",null,"all",order).map(row=>row.word).join(",");
  for(const order of ["word-asc","updated-desc","papers-desc","sources-asc"])assert.equal(words(order),"alpha,Zulu");
  for(const order of ["word-desc","updated-asc","papers-asc","sources"])assert.equal(words(order),"Zulu,alpha");
});

test("following relations across filters restores each scroll, tab and pending meaning editor",async()=>{
  const book=setup({entries});
  const flushed=[];
  Object.assign(book,{selected:"system",editingId:"system",body:{scrollTop:127},root:{dataset:{view:"detail"}},
    detailTab:"notes",recordUse(){},wbFlushFields:async id=>flushed.push(id),filter:"learning"});
  await now.followSidebarRelation(book,entries[1]);
  assert.equal(book.body.scrollTop,0);
  assert.equal(book.editingId,undefined);
  book.body.scrollTop=62;
  book.detailTab="forms";
  await now.followSidebarRelation(book,entries[2]);
  assert.equal(book.selected,"working");
  await now.followSidebarRelation(book);
  assert.equal(book.selected,"work");
  assert.equal(book.body.scrollTop,62);
  await now.followSidebarRelation(book);
  assert.equal(book.selected,"system");
  assert.equal(book.editingId,"system");
  assert.equal(book.detailTab,"notes");
  assert.equal(book.body.scrollTop,127);
  assert.equal(book.filter,"learning");
  assert.deepEqual(flushed,["system","work","working","work"]);
});
test("stale and double relation clicks cannot override another selection during save",async()=>{
  const book=setup({entries});
  let resume,calls=0;
  Object.assign(book,{selected:"system",wbFlushFields:()=>new Promise(resolve=>{calls++;resume=resolve;})});
  const pending=now.followSidebarRelation(book,entries[1]);
  await now.followSidebarRelation(book,entries[1]);
  book.selected="working";
  resume();await pending;
  assert.equal(calls,1);
  assert.equal(book.selected,"working");
  assert.equal(book.followingRelation,false);
});
