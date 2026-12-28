// Wordbook module: desk
let chromeDesk,deskWindow,deskController,deskOpening;
function openDesk(id,restartReview=false){
  if(deskWindow&&!deskWindow.closed){
    deskWindow.focus();
    if(id)deskController?.select(id);
    if(restartReview)deskController?.review(true);
    return;
  }
  if(deskOpening)return;
  deskOpening=true;
  Zotero.Plugins.resolveURI(config.addonID,"manifest.json").then(manifest=>{
    const url="chrome://zvbdesk/content/desk.xhtml";
    if(!running)return;
    chromeDesk??=Components.classes["@mozilla.org/addons/addon-manager-startup;1"].getService(Components.interfaces.amIAddonManagerStartup).registerChrome(Services.io.newURI(manifest),[["content","zvbdesk","./"]]);
    const w=deskWindow=Zotero.getMainWindow().openDialog(url,"wordbookDesk","chrome,dialog=no,resizable");
    w.addEventListener("load",()=>attempt(()=>{
      deskController=mountDesk(w,id);
      if(restartReview)deskController.review(true);
      w.addEventListener("unload",()=>{deskController?.destroy();deskController=deskWindow=null;},{once:true});
    }),{once:true});
  }).catch(report).finally(()=>deskOpening=false);
}
function mountDesk(w,id){
  const doc=w.document,root=doc.getElementById("desk"),store=getVocabularyStore();
  const n=nodeWB,b=btnWB,sel=selectWB,check=checkWB,line=lineWB;
  const actions=notebookActions(doc,()=>null);
  const style=n(root,"style",/*css:desk*/);
  // Same tag filter / tag manager dialog styles as the sidebar pane.
  n(doc.body||root,"style",tagDialogCSS).setAttribute("data-zvb-dialog","");
  let prefs=readDeskLayout(),writingLayout=false;
  const save=()=>{
    writingLayout=true;
    try{saveDeskLayout(prefs);}finally{writingLayout=false;}
  };
  let paperClick=0,data=catalog(),chosen=new Set(id?[id]:[]),anchor=id,rows=[],mode="全部单词",filter={},sort=getPref("deskSort"),desc=getPref("deskDesc"),paperQ="",paperSort=getPref("paperSort"),paperDesc=getPref("paperDesc"),audio,edit,drag,menu,limit=100,closed=false;
  const names=deskColumns,scopes=deskSearchFields;
  const baseQueue=Symbol("pending-base-forms");
  const key=s=>s.libraryID+"/"+s.attachmentKey;
  const date=t=>new Date(t).toLocaleDateString();
  const ids=e=>e.tagIds||[];
  const tagName=i=>data.tags.find(t=>t.id===i)?.name||"";
  const info=vocabularyEntryReading;
  const deskForms=(e,reading)=>e.forms??(reading??info(e)).forms??"";
  const content=(e,reading=info(e))=>[e.word,dictionaryMarkdownPreview(reading.meaning),reading.partOfSpeech,e.mastered?"已掌握":"学习中",ids(e).map(tagName).join(" · "),tagName(ids(e)[0]),new Set(e.sources.map(key)).size,e.sources.length,e.createdAt,e.updatedAt,deskForms(e,reading).trim()?"✓":"—",e.note?.trim()?"✓":"—"];
  const toolbar=n(root,"div",null,"display:flex;align-items:center;flex-wrap:wrap;gap:8px;padding:10px 14px;border-bottom:1px solid var(--line)");
  toolbar.className="desk-toolbar";
  const main=n(root,"div",null,"display:flex;min-height:0;flex:1");
  const navPanel=n(main,"aside",null,"flex:none;min-height:0;display:flex;flex-direction:column;background:var(--panel)");
  const nav=n(navPanel,"div",null,"flex:1;min-height:0;overflow:auto;padding:4px 10px");
  const trashFooter=n(navPanel,"div");trashFooter.className="desk-trash";
  const trashButton=b(trashFooter,"回收站",()=>openVocabularyTrash(doc,store));
  trashButton.className="nav";
  trashButton.prepend(icon(doc,"trash"));
  const trashCount=n(trashButton,"small","","margin-inline-start:auto");
