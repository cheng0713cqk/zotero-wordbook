// One subscription group for each running plugin instance.
let readerBindings;
function releaseReaderEvents(){
  const group=readerBindings;
  readerBindings=null;
  if(group) for(const dispose of group.reverse()) attempt(dispose);
}
function bindReaderEvents(){
  if(readerBindings)return;
  const group=readerBindings=[];
  const pending=new WeakMap();
  const active=()=>running && group===readerBindings;
  function initialize(reader){
    if(!active() || !reader)return;
    const ready=reader._initPromise;
    if(pending.has(reader)&&pending.get(reader)===ready)return;
    pending.set(reader,ready);
    Promise.resolve(ready).then(()=>{
      if(!pending.has(reader)||pending.get(reader)!==ready)return;
      pending.delete(reader);
      if(active() && getReaderInstances().includes(reader))connectReader(reader);
    }).catch(error=>{
      if(pending.get(reader)===ready)pending.delete(reader);
      if(active())report(error);
    });
  }
  function refresh(){
    if(!active())return;
    const live=new Set(getReaderInstances());
    for(const [reader,session] of sessions)if(!live.has(reader))attempt(()=>session.destroy());
    for(const reader of live)initialize(reader);
  }
  function listen(name,handler){
    Zotero.Reader.registerEventListener(name,handler,config.addonID);
    group.push(()=>Zotero.Reader.unregisterEventListener(name,handler));
  }
  try{
    listen("renderToolbar",({reader})=>initialize(reader));
    listen("renderTextSelectionPopup",event=>{if(active())attempt(()=>showPopup(event));});
    const token=Zotero.Notifier.registerObserver({notify:refresh},["tab"],"zvb-readers");
    group.push(()=>Zotero.Notifier.unregisterObserver(token));
    refresh();
  }catch(error){
    releaseReaderEvents();
    throw error;
  }
}
