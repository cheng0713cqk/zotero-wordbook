const test=require("node:test"),assert=require("node:assert/strict"),vm=require("node:vm");
const {assemble,read,root}=require("./load.cjs");
const {parts,order}=assemble();
const prefs=new Map(),listeners=new Set(),alerts=[];
const Zotero={locale:"zh-CN",Prefs:{
  get:k=>prefs.get(k),set:(k,v)=>prefs.set(k,v),
  registerObserver(k,fn){const obj={k,fn};listeners.add(obj);return obj;},
  unregisterObserver(token){listeners.delete(token);}
}};
function api(){
  const names="bindWordRelationDrop,moveVocabularyRelation,editVocabularyRelation,setVocabularyMastered,validateTags,VocabularyNotebook,collectWord,findVocabularyEntry,normalizeVocabularyLanguage,snapshotPosition,vocabularyTerm,vocabularyTextMatches,exportVocabularyForAnki,removeVocabularyEntries,restoreVocabularyEntries,deleteVocabularyTrash,addVocabularyRelation,removeVocabularyRelation,activeVocabularyRelations,VocabularyStore,openVocabularyContextMenu,bindWordbookShortcut,matchesVocabularyShortcut";
  const js=order.slice(0,-1).map(key=>parts.get(key)).join("\n");
  const script=js.replace("return {start,stop,attach:","return {"+names+",start,stop,attach:");
  return vm.runInNewContext('(function(){"use strict";\n'+script+"\n})()",{
    Zotero,Services:{prompt:{alert:()=>alerts.push(1)}},setTimeout,clearTimeout,URL
  });
}
const fresh=api();
const input=(word,language="en",attachmentKey="P")=>({word,language,meaning:"n. "+word+" & <T>\n下一行",
  source:{attachmentKey,libraryID:1,title:"A\tB",sentence:"We use "+word+".",pageIndex:0,pageLabel:"1",rects:[[0,0,2,2]],from:0,to:2}});
function library(app){
  const data={version:1,entries:[]};
  const a=app.collectWord(data,input("work","auto"),1);
  app.collectWord(data,input("work","en-US"),2);
  a.edited=true;a.meaning="manual";
  app.collectWord(data,input("work","en","Q"),3);
  app.collectWord(data,input("system"),4);
  return data;
}
test("trash, conflict, restore, reverse link and permanent cleanup with real store",async()=>{
  let db=library(fresh);
  const store=new fresh.VocabularyStore({read:async()=>db,write:async next=>{db=next;}});
  const [a,b]=db.entries;
  await fresh.addVocabularyRelation(store,a.id,b.id,"family");
  await assert.rejects(fresh.addVocabularyRelation(store,b.id,a.id,"family"),/同类型/);
  const ids=await fresh.removeVocabularyEntries(store,new Set([a.id]));
  assert.equal(fresh.activeVocabularyRelations(db,db.entries[0]).length,0);
  await store.update(data=>{fresh.collectWord(data,input("system"),5);});
  const result=await fresh.restoreVocabularyEntries(store,new Set(ids));
  assert.equal(result.conflicts[0],"system");
  const duplicate=await fresh.removeVocabularyEntries(store,new Set([a.id]));
  await fresh.deleteVocabularyTrash(store,new Set(duplicate));
  await fresh.restoreVocabularyEntries(store,new Set(ids));
  assert.equal(fresh.activeVocabularyRelations(db,db.entries[1])[0].other.id,a.id);
  const both=await fresh.removeVocabularyEntries(store,new Set([a.id,b.id]));
  await fresh.deleteVocabularyTrash(store,new Set(both));
  assert.equal(db.trash.length+db.relations.length+db.entries.length,0);
});
function mockDoc(){
  class Node extends EventTarget{
    constructor(name){super();this.name=name;this.nodeType=1;this.ownerDocument=doc;this.dataset={};this.children=[];
      this.attrs={};this.style={};this.className="";this.classList={add:x=>this.className+=" "+x};this.value="";}
    get childNodes(){return this.children;}
    get firstElementChild(){return this.children[0];}
    append(...values){for(const n of values){if(typeof n!=="object")continue;n.parentNode=this;this.children.push(n);}}
    replaceChildren(...nodes){this.children=[];this.append(...nodes);}
    remove(){if(this.parentNode)this.parentNode.children=this.parentNode.children.filter(n=>n!==this);}
    replaceWith(next){const p=this.parentNode;p.children[p.children.indexOf(this)]=next;next.parentNode=p;}
    setAttribute(k,v){this.attrs[k]=String(v);}
    removeAttribute(k){delete this.attrs[k];}
    getAttribute(k){return this.attrs[k];}
    contains(node){return node===this||this.children.some(n=>n.contains(node));}
    matches(s){
      if(s.startsWith("."))return this.className.split(" ").includes(s.slice(1));
      const m=s.match(/^(\w*)\[data-(\w+)(?:="([^"]+)")?\]$/);
      if(m)return (!m[1]||this.name===m[1]) && m[2] in this.dataset && (!m[3]||this.dataset[m[2]]===m[3]);
      return this.name===s;
    }
    querySelectorAll(s){return this.children.flatMap(n=>[...(n.matches(s)?[n]:[]),...n.querySelectorAll(s)]);}
    querySelector(s){return this.querySelectorAll(s)[0];}
    focus(){doc.activeElement=this;}
    click(){this.dispatchEvent(new Event("click"));}
    getBoundingClientRect(){return {left:0,height:100,right:300,width:300,bottom:45,top:0};}
    openPopup(){} openPopupAtScreen(){} hidePopup(){this.dispatchEvent(new Event("popuphidden"));}
  }
  const doc=new EventTarget();
  doc.createElementNS=(_,name)=>new Node(name);
  doc.createXULElement=name=>new Node(name);
  doc.getElementById=doc.querySelector=()=>null;
  doc.documentElement=new Node("document");
  doc.defaultView=new EventTarget();
  doc.createDocumentFragment=()=>new Node("fragment");
  doc.activeElement=doc.documentElement;
  return doc;
}
function press(node,key,extras={}){
  const event=Object.assign(new Event("keydown",{cancelable:true}),{key,...extras});
  node.dispatchEvent(event);return event;
}
test("sidebar create, sort, settings blur, review-only mode, dispose and reopen",()=>{
  const doc=mockDoc();
  const store={subscribe(){return ()=>{};},snapshot:()=>({entries:[]}),load:async()=>{}};
  const actions={paper:()=>null,setting:()=>false};
  for(const showSettings of [true,false,true]){
    const panel=new fresh.VocabularyNotebook(doc,store,actions,{showSettings});
    assert.equal(panel.root.dataset.view,"list");
    assert.equal(panel.root.contains(panel.settingsButton),showSettings);
    panel.scopeButton.click();
    panel.scope.querySelector('[data-sort="oldest"]').click();
    assert.equal(panel.sort,"oldest");
    assert.equal(panel.scope.hidden,true);
    if(showSettings){
      panel.settingsButton.click();
      assert.equal(panel.settings.hidden,false);
      doc.defaultView.dispatchEvent(new Event("blur"));
      assert.equal(panel.settings.hidden,true);
    }
    panel.review={revealed:false};
    let rating;
    panel.render=()=>{};
    panel.rate=result=>{rating=result;};
    press(panel.root," ");
    assert.ok(panel.review.revealed);
    press(panel.root,"ArrowLeft");
    assert.equal(rating,false);
    press(panel.root,"ArrowRight");
    assert.equal(rating,true);
    panel.destroy();panel.destroy();
    press(panel.root,"ArrowLeft");
    assert.equal(rating,true);
    assert.equal(listeners.size,0);
  }
});
test("native menu command runs once; dismissal and reopening leave no popup",()=>{
  const doc=mockDoc(),root=doc.documentElement;
  let actions=0,closes=0;
  for(const command of [true,false]){
    const close=fresh.openVocabularyContextMenu(doc,root,[{id:"copy",label:"复制",run:()=>actions++},null],{x:3,y:4},()=>closes++);
    const popup=root.children[0];
    if(command)popup.children[0].dispatchEvent(new Event("command"));else popup.hidePopup();
    close();
    assert.equal(root.children.length,0);
  }
  assert.equal(actions,1);assert.equal(closes,2);
});
test("shortcut capture rejects conflicts, supports reset, clearing, IME and repeat",()=>{
  const input=mockDoc().createXULElement("input");
  fresh.bindWordbookShortcut(input,"reviewAgain");
  press(input,"ArrowRight");
  assert.equal(alerts.length,1);
  press(input,"F8",{ctrlKey:true});
  assert.equal(input.value,"Ctrl + F8");
  press(input,"w",{isComposing:true});
  press(input,"x",{repeat:true});
  assert.equal(input.value,"Ctrl + F8");
  press(input,"Backspace");assert.equal(input.value,"");
  press(input,"Delete");assert.equal(input.value,"←");
  assert.ok(fresh.matchesVocabularyShortcut({key:"v",ctrlKey:true,shiftKey:true},"Shift + Control + V"));
});

test("sidebar menus execute HTML button clicks once even with XUL available",()=>{
  const doc=mockDoc(),root=doc.documentElement,anchor=doc.createXULElement("button");
  anchor.isConnected=true;
  const book=Object.create(fresh.VocabularyNotebook.prototype);
  const seen=[];
  Object.assign(book,{doc,root,alive:true,store:{},closeScope(){},closeSettings(){},run:fn=>fn(),
    show:id=>seen.push(["details",id]),editMeaning:e=>seen.push(["edit-meaning",e.id]),
    copyEntry:e=>seen.push(["copy",e.id]),wbExport:ids=>seen.push(["export-anki",...ids]),
    setMastered:(id,v)=>seen.push([v?"master":"relearn",id]),deleteEntry:id=>seen.push(["delete",id])});
  for(const detail of [false,true]){
    for(const action of detail?["edit-meaning","copy","export-anki","delete"]:["details","copy","master","relearn","delete"]){
      const id=detail?"ionization":"electric field";
      assert.ok(book.openWordMenu({id,mastered:action==="relearn"},anchor,detail?undefined:{x:10,y:5},detail));
      const popup=root.children[0],item=popup.children.find(n=>n.dataset.action===action);
      assert.equal(item.name,"button");
      item.click();item.click();
      assert.deepEqual(seen.splice(0),[[action,id]]);
      assert.equal(anchor.getAttribute("aria-expanded"),"false");
      assert.equal(root.children.length,0);
    }
  }
});
test("native menu dismissal alone cleans up without executing an action",async()=>{
  const doc=mockDoc(),root=doc.documentElement;
  let calls=0;
  fresh.openVocabularyContextMenu(doc,root,[{id:"delete",label:"删除",run:()=>calls++}]);
  const popup=root.children[0],item=popup.children[0];
  popup.hidePopup();
  await new Promise(resolve=>setTimeout(resolve,10));
  item.dispatchEvent(new Event("command"));
  assert.equal(calls,0);
  assert.equal(root.children.length,0);
});

test("mastery tags follow transitions and preserve manually added tags",async()=>{
  const prefix="extensions.zotero.wordbook.";
  const settings={masteryTagEnabled:true,masteryTagName:"熟记",masteryTagPosition:"last"};
  for(const [key,value] of Object.entries(settings))prefs.set(prefix+key,value);
  const manual={id:"manual",name:"手动",color:"#229969",style:"none",opacity:50,width:1.5};
  const a={id:"a",mastered:false,tagIds:["manual"]},old={id:"old",mastered:true};
  const db={entries:[a,old],tags:[manual]};
  const store={update:async fn=>{fn(db);fresh.validateTags(db);}};
  const set=(ids,value)=>fresh.setVocabularyMastered(store,new Set(ids),value);
  try{
    await set(["a","old"],true);
    const tag=db.tags.find(t=>t.name==="熟记").id;
    assert.equal(a.tagIds.join(","),"manual,"+tag);
    assert.equal(old.tagIds,undefined);
    await set(["a"],false);
    assert.equal(a.tagIds.join(","),"manual");
    a.tagIds.push(tag);
    prefs.set(prefix+"masteryTagPosition","first");
    await set(["a"],true);
    assert.equal(a.tagIds.join(","),tag+",manual");
    await set(["a"],false);
    assert.equal(a.tagIds.join(","),tag+",manual");
    a.tagIds=["manual"];
    await set(["a"],true);
    prefs.set(prefix+"masteryTagRemove",false);
    await set(["a"],false);
    assert.equal(a.tagIds.join(","),tag+",manual");
  }finally{
    for(const key of [...Object.keys(settings),"masteryTagRemove"])prefs.delete(prefix+key);
  }
});

test("relation changes work both ways, ranks stay local and survive trash",async()=>{
  let db={version:1,entries:[]};
  const [a,b,c]=["system","work","alpha"].map(word=>fresh.collectWord(db,input(word),1));
  const store=new fresh.VocabularyStore({read:async()=>db,write:async next=>{db=next;}});
  const links=item=>fresh.activeVocabularyRelations(db,db.entries.find(e=>e.id===item.id));
  const order=item=>links(item).map(row=>row.other.word).join(",");
  await fresh.addVocabularyRelation(store,a.id,b.id,"family","note");
  await fresh.addVocabularyRelation(store,a.id,c.id,"custom");
  await fresh.addVocabularyRelation(store,b.id,c.id,"family");
  assert.equal(order(a),"work,alpha");
  const [first,last]=links(a);
  await fresh.moveVocabularyRelation(store,first.link.a,last.link,first.link,false);
  assert.equal(order(a),"alpha,work");
  assert.equal(order(b),"system,alpha");
  await fresh.editVocabularyRelation(store,first.link,{type:"synonym"});
  assert.equal(links(b)[0].link.note,"note");
  assert.equal(links(b)[0].link.type,"synonym");
  await fresh.editVocabularyRelation(store,links(b)[0].link,{note:"edited"});
  assert.equal(links(a)[1].link.note,"edited");
  const trash=await fresh.removeVocabularyEntries(store,new Set([c.id]));
  assert.equal(order(a),"work");
  await fresh.restoreVocabularyEntries(store,new Set(trash));
  assert.equal(order(a),"alpha,work");
  await fresh.addVocabularyRelation(store,b.id,a.id,"family");
  await assert.rejects(fresh.editVocabularyRelation(store,links(a)[1].link,{type:"family"}),/同类型/);
});

test("word drop uses the hovered half, ignores self and tag drags",()=>{
  const pane={},row={dataset:{},closest:()=>row,getBoundingClientRect:()=>({top:20,height:40})};
  const section={parentNode:pane,contains:n=>n===row,classList:{add(){},remove(){}},scrollIntoView(){}};
  let drag={wordId:"a"},calls=[];
  fresh.bindWordRelationDrop(section,new Map([[row,"target"]]),{id:"a"},()=>drag,(...args)=>calls.push(args));
  const event={target:row,clientY:22,dataTransfer:{},preventDefault(){}};
  section.ondrop(event);
  drag={tag:"t"};
  section.ondrop(event);
  assert.equal(calls.length,0);
  drag={wordId:"b"};
  pane.ondragover(event);
  assert.equal(section.open,true);
  assert.equal(row.dataset.drop,"before");
  section.ondrop({...event,clientY:52});
  assert.equal(calls[0][1],"b");
  assert.equal(calls[0][2].after,true);
  assert.equal(row.dataset.drop,undefined);
});

test("drop position is local, note and type shared",async()=>{
  let db={version:1,entries:[]};
  const [a,b,c]=["system","work","alpha"].map(word=>fresh.collectWord(db,input(word),1).id);
  const store=new fresh.VocabularyStore({read:async()=>db,write:async next=>{db=next;}});
  const links=id=>fresh.activeVocabularyRelations(db,db.entries.find(e=>e.id===id));
  await fresh.addVocabularyRelation(store,a,b,"family");
  await fresh.addVocabularyRelation(store,c,b,"family");
  await fresh.addVocabularyRelation(store,a,c,"custom"," test ",{link:links(a)[0].link,after:false});
  assert.equal(links(a)[0].other.id,c);
  assert.equal(links(c)[1].link.note,"test");
  assert.equal(links(c)[1].link.type,"custom");
  await assert.rejects(fresh.addVocabularyRelation(store,c,a,"custom"),/同类型/);
});
