// Wordbook module: host
const config = {addonID: "wordbook@local.zotero", addonRef: "zvb", prefsPrefix: "extensions.zotero.wordbook"};
const chinese = /^zh/i.test(Zotero.locale || Services.locale.appLocaleAsBCP47 || "zh");
const tr = (zh, en) => chinese ? zh : en;
const getString=key=>wbLocalize(key,chinese?"zh-CN":"en-US");
const defaults = {highlightShortcut:"Alt + Shift + H",paperRules:"",paperShortcut:"Alt + Shift + F",paperAutoLookup:false,paperChildren:true,paperCase:false,paperYear:"desc",paperLimit:"10",aiConcurrency:2,backupEnabled:true,backupKeep:7,backupDays:1,masteryTagEnabled:false,masteryTagName:"",masteryTagPosition:"first",masteryTagRemove:true,aiProfiles:"",aiEndpoint:"",aiModel:"",aiIncludeMeaning:false,aiAutoForms:false,aiAutoRename:false,reviewReveal:"Space",reviewAgain:"ArrowLeft",reviewRemembered:"ArrowRight",sidebarScope:"paper",sidebarFilter:"all",sidebarSort:"newest",exportScope:"filtered",deskSort:"收藏时间",deskDesc:true,paperSort:"最近收藏",paperDesc:true,accent:"uk",deskShortcut:"Alt + Shift + B",deskLayout:"",underlineOffset:1,tagMode:false,tagFirst:false,paints:"",autoLookup:true,saveLookup:true,highlightColor:"#ffd54f",opacity:50,hover:true,hoverDelay:300,hoverCloseDelay:600,"vocabulary.markWords":true, "vocabulary.autoCollect":false, "vocabulary.hideMeaning":true, "shortcut":"Alt + Shift + V"};
const getPref = key => Zotero.Prefs.get(config.prefsPrefix+"."+key, true) ?? defaults[key];
const setPref = (key,value) => Zotero.Prefs.set(config.prefsPrefix+"."+key,value,true);
const highlightBasisLabel=tr("高亮依据","Highlight by");
const highlightBasisOptions=[["false",tr("学习状态","Learning status")],["true",tr("首位标签","First tag")]];
const deskColumns=["单词","释义","词性","状态","标签","首位标签","文献数","出处数","收藏时间","修改时间","词形","笔记"];
const deskSearchFields=["单词","释义","词形","笔记","标签","论文原句","来源文献"];
const sourceSortOptions=["最近收藏","单词数量","标题"];
function defaultDeskLayout(){
  return {
    left:215,mid:null,hideL:false,hideR:false,table:false,follow:false,
    fold:{},order:["论文中的用法","词形","关联词","笔记","词条信息"],
    cols:["单词","释义","标签","状态"],widths:{},scope:deskSearchFields.slice(0,5)
  };
}
function readDeskLayout(){
  let saved;
  try{saved=JSON.parse(getPref("deskLayout")||"{}");}catch{}
  const layout={...defaultDeskLayout(),...saved};
  const defaults=defaultDeskLayout();
  for(const k of ["fold","widths"])
    if(!layout[k]||typeof layout[k]!=="object"||Array.isArray(layout[k]))layout[k]=defaults[k];
  for(const k of ["order","cols","scope"])
    if(!Array.isArray(layout[k])||!layout[k].length)layout[k]=defaults[k];
  layout.order=[...new Set(layout.order.filter(item=>defaults.order.includes(item)))];
  for(const item of defaults.order){
    if(layout.order.includes(item))continue;
    if(item==="关联词")layout.order.splice(layout.order.indexOf("词形")+1,0,item);
    else layout.order.push(item);
  }
  delete layout.fold["词典例句"];
  return layout;
}
function saveDeskLayout(layout){setPref("deskLayout",JSON.stringify(layout));}
function observeWordbookPrefs(keys,callback){
  const observers=keys.map(key=>Zotero.Prefs.registerObserver(config.prefsPrefix+"."+key,()=>callback(key),true));
  return ()=>{for(const id of observers)Zotero.Prefs.unregisterObserver(id);};
}
const report = e => Zotero.logError(e instanceof Error ? e : new Error(String(e)));
const attempt = fn => { try { return fn(); } catch(e) { report(e); } };

async function saveVocabularyAnki(doc,data) {
  if (!data.entries.length) return false;
  const {FilePicker} = ChromeUtils.importESModule("chrome://zotero/content/modules/filePicker.mjs");
  const picker = new FilePicker();
  picker.init(doc.defaultView,vt("export-anki"),picker.modeSave);
  picker.appendFilter("Anki (*.txt)", "*.txt");
  picker.defaultString = "wordbook-anki.txt";
  picker.defaultExtension = "txt";
  const result = await picker.show();
  if (result !== picker.returnOK && result !== picker.returnReplace) return false;
  await IOUtils.writeUTF8(picker.file,exportVocabularyForAnki(data, vt("snapshot")));
  return true;
}

async function lookup(word,itemID) {
  const api=Zotero.PDFTranslate?.api;
  if (!api?.translate) throw Error("Dictionary unavailable");
  const options={pluginID:config.addonID,itemID,langto:"zh-CN"};
  const prefix="extensions.zotero.ZoteroPDFTranslate.";
  if (dictionaryWord(word) && Zotero.Prefs.get(prefix+"enableDict",true)) {
    const service=Zotero.Prefs.get(prefix+"dictSource",true);
    if (service) options.service=service;
  }
  let timer;
  try {
    const task = await Promise.race([api.translate(word,options),new Promise((_,reject)=>{
      timer=setTimeout(()=>reject(Error("Dictionary timed out")),20000);
    })]);
    if (task?.status!=="success") throw Error("Lookup failed");
    return {meaning:String(task.result || "").trim().slice(0,100000), audio:dictionaryAudio(task.audio)};
  } finally { clearTimeout(timer); }
}
function notebookActions(doc, reader) {
  return {
    reader, paper: () => vocabularyPaper(reader()?.itemID),
    sourceIcon:vocabularySourceIconName,
    open:openVocabularySource,
    copy: text => Components.classes["@mozilla.org/widget/clipboardhelper;1"]
      .getService(Components.interfaces.nsIClipboardHelper).copyString(text),
    exportAnki: data => saveVocabularyAnki(doc,data),
    storagePath:vocabularyStoragePath,
    pronunciation: entry => ({
      availableAudio: () => directWordAudio(entry.word,entry.resolvedLanguage || (entry.language==="auto" ? "" : entry.language),
        {uk:getString("pronunciation-uk"),us:getString("pronunciation-us")}),
      rememberAccent: accent=>setPref("accent",accent),
      preferredAccent: ()=>getPref("accent") || "uk",
      lookup: async () => {
        if (!Zotero.PDFTranslate?.api?.translate) throw new PronunciationError("unavailable");
        return (await lookup(entry.word,reader()?.itemID)).audio;
      },
      play:(clip,signal,started)=>playDictionaryAudio(doc,clip,signal,started)
    }),
    setting:key=>getPref("vocabulary."+key)===true,
    setSetting:(key,value)=>setPref("vocabulary."+key,value)
  };
}


