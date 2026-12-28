const {test}=require("node:test");
const assert=require("node:assert/strict");
const vm=require("node:vm");
const {read}=require("./load.cjs");
function mock() {
  const events=new Map(), nodes=[], mounted=[];
  let handlers,reader;
  const api={
    registerSection(spec){handlers=spec;events.set("section",spec);return "wordbook";},
    unregisterSection(id){assert.equal(id,"wordbook");events.delete("section");},
    registerObserver(key,fn){events.set(key,fn);return key;},
    unregisterObserver(key){events.delete(key);}
  };
  const win=new EventTarget();
  win.document={defaultView:win};
  const body={style:{},ownerDocument:win.document,append:n=>nodes.push(n),
    closest:s=>s==="item-details"?{tabID:1,querySelector:()=>null}:null};
  const context={
    config:{addonRef:"zvb"},wordbookHeaderIcon:"",wordbookSidenavIcon:"",
    attempt:fn=>fn(),notebookActions:()=>({}),Zotero:{Reader:{getByTabID:()=>reader},Prefs:api,Notifier:api},
    VocabularyNotebook:class {
      root={dataset:{},remove(){nodes.splice(nodes.indexOf(this),1);}};
      constructor(){mounted.push(this);}
      refresh(){}
      destroy(){mounted.splice(mounted.indexOf(this),1);}
    }
  };
  const section=vm.runInNewContext(read(__dirname,"../src/pane.js")+"\nregisterNotebookSection",context)(win,api,{});
  const ctx={body,doc:win.document,tabType:"reader",item:{},setEnabled(){}};
  return {section,handlers,ctx,win,events,nodes,mounted,select:id=>{reader={itemID:id};handlers.onItemChange(ctx);}};
}
test("pending reader, switching tabs, closing a window and unregistering",()=>{
  const m=mock();
  m.handlers.onInit(m.ctx);
  assert.equal(m.nodes.length,0);
  m.select(1);
  const first=m.mounted[0];
  m.handlers.onRender(m.ctx);
  assert.equal(m.mounted.length,1);
  m.select(2);
  assert.notEqual(m.mounted[0],first);
  assert.equal(m.nodes.length,1);
  m.section.releaseWindow(m.win);
  assert.equal(m.mounted.length,0);
  m.section.dispose();
  m.section.dispose();
  assert.equal(m.events.size,0);
  assert.equal(m.nodes.length,0);
});

test("partial preference registration rolls back section and all earlier observers",()=>{
  const released=[],late=[];
  const api={
    registerSection:()=>"pane",unregisterSection:id=>released.push(id),
    registerObserver:(key,fn)=>{
      late.push(key.notify||fn);
      if(late.length===4)throw new Error("registration failure");
      return late.length-1;
    },
    unregisterObserver:id=>released.push(id)
  };
  const register=vm.runInNewContext(read(__dirname,"../src/pane.js")+"\nregisterNotebookSection",{
    config:{prefsPrefix:"test"},wordbookHeaderIcon:"",wordbookSidenavIcon:"",
    attempt:f=>f(),Zotero:{Prefs:api,Notifier:api}
  });
  assert.throws(()=>register({},api,{}),/registration failure/);
  assert.deepEqual(released,[2,1,0,"pane"]);
  for(const notify of late)notify();
});
