const reviewShortcutKeys={reveal:"reviewReveal",again:"reviewAgain",remembered:"reviewRemembered"};
const wbModifiers=["Ctrl","Meta","Alt","Shift"];
const wbShortcutNames=["shortcut","deskShortcut","paperShortcut","highlightShortcut",...Object.values(reviewShortcutKeys)];
function displayWordbookShortcut(value){
  const symbols={ArrowUp:"↑",ArrowDown:"↓",ArrowLeft:"←",ArrowRight:"→",Space:tr("空格","Space")};
  return (value||"").split(" + ").map(name=>symbols[name]??name).join(" + ");
}
function reviewShortcutLabel(action){
  const value=displayWordbookShortcut(getPref(reviewShortcutKeys[action]));
  return value?[vt(action),value].join(" · "):vt(action);
}
function wbChord(event){
  const modifiers=wbModifiers.filter(name=>event[name.toLowerCase()+"Key"]);
  const key=event.key===" "?"Space":event.key?.length===1?event.key.toUpperCase():event.key;
  return {key,modifiers,label:[...modifiers,key].join(" + ")};
}
function wbChordKey(text){
  const names=(text||"").toLowerCase().split(/\s+\+\s+/).map(name=>name==="control"?"ctrl":name);
  return names.sort().join("|");
}
function matchesVocabularyShortcut(event,shortcut){
  if(!shortcut || !event.key || event.isComposing || event.repeat || event.defaultPrevented)return false;
  return wbChordKey(wbChord(event).label)===wbChordKey(shortcut.trim());
}
function bindWordbookShortcut(input,pref){
  const review=Object.values(reviewShortcutKeys).includes(pref);
  const sync=()=>{input.value=displayWordbookShortcut(getPref(pref));};
  input.readOnly=true;
  sync();
  input.addEventListener("keydown",e=>{
    if(e.repeat||e.isComposing||["Escape","Tab"].includes(e.key))return;
    e.preventDefault();
    e.stopPropagation();
    const {key,label}=wbChord(e);
    let value;
    if(key==="Delete")value=defaults[pref];
    else if(key==="Backspace")value="";
    else {
      const basic=/^[A-Z0-9]$/.test(key);
      const special=/^(?:Home|End|Space|Enter|PageUp|PageDown|Arrow(?:Up|Down|Left|Right)|F(?:[1-9]|1[012]))$/.test(key);
      if(review?!(basic||special):!(basic&&(e.ctrlKey||e.altKey||e.metaKey)))return;
      value=label;
    }
    if(value && wbShortcutNames.some(name=>name!==pref && wbChordKey(getPref(name))===wbChordKey(value))){
      Services.prompt.alert(input.ownerDocument.defaultView,vt("title"),tr("该组合键已用于另一个单词本操作。","This shortcut is already assigned in Wordbook."));
      return;
    }
    setPref(pref,value);
    sync();
  });
}
function wbMenuIndex(key,length,index){
  if(!length)return;
  if(key==="Home")return 0;
  if(key==="End")return length-1;
  if(key==="ArrowUp")return (index+length-1)%length;
  if(key==="ArrowDown")return (index+1)%length;
}
function wbPanelKey(book,e){
  if(e.isComposing||e.repeat||e.defaultPrevented)return;
  const plain=!wbChord(e).modifiers.length;
  const consume=()=>{e.preventDefault();e.stopPropagation();};
  if(plain && book.scopeButton.contains(e.target) && ["ArrowUp","ArrowDown"].includes(e.key)){
    consume();
    book.openScope(e.key==="ArrowUp"?"last":"first");
    return;
  }
  if(plain && e.key==="Escape"){
    for(const name of ["scope","settings"])if(!book[name].hidden){
      consume();
      if(name==="scope")book.closeScope();else book.closeSettings();
      book[name+"Button"].focus({preventScroll:true});
      return;
    }
  }
  if(!book.scope.hidden&&book.scope.contains(e.target)){
    e.stopPropagation();
    const opts=Array.from(book.scope.querySelectorAll("button"));
    const next=plain?wbMenuIndex(e.key,opts.length,opts.indexOf(book.doc.activeElement)):undefined;
    if(next!==undefined){e.preventDefault();opts[next].focus({preventScroll:true});}
    return;
  }
  if(!book.review||!book.settings.hidden||e.target?.closest?.("input,select,textarea,[contenteditable=true]"))return;
  if(plain && [" ","Enter"].includes(e.key) && e.target?.closest?.("button,a[href]"))return;
  if(book.root.querySelector(".zvb-st-action-menu:not([hidden])"))return;
  const choices=book.review.revealed?["again","remembered"]:["reveal"];
  const action=plain&&e.key==="Escape"?"back":choices.find(name=>matchesVocabularyShortcut(e,getPref(reviewShortcutKeys[name])));
  if(!action)return;
  consume();
  book.recordUse();
  if(action==="back")book.back();
  else if(action==="reveal"){book.review.revealed=true;book.render();}
  else book.rate(action==="remembered");
}

function highlightHotkey(event,doc){
  if(!matchesVocabularyShortcut(event,getPref("highlightShortcut")))return false;
  // Respect shortcuts already assigned before this default was introduced.
  if(wbShortcutNames.some(key=>key!=="highlightShortcut"&&matchesVocabularyShortcut(event,getPref(key))))return false;
  event.preventDefault();
  event.stopPropagation();
  const enabled=!getPref("vocabulary.markWords");
  setPref("vocabulary.markWords",enabled);
  doc.getElementById("zvb-highlight-toast")?.remove();
  const message=el(doc,"div","",enabled?tr("已开启生词高亮","Word highlights on"):tr("已关闭生词高亮","Word highlights off"));
  message.id="zvb-highlight-toast";
  message.setAttribute("role","status");
  message.style.cssText="position:fixed;bottom:32px;left:50%;transform:translateX(-50%);background:#202630ed;color:white;font:14px system-ui;padding:8px 16px;border-radius:8px;z-index:2147483647;pointer-events:none";
  (doc.body||doc.documentElement).append(message);
  setTimeout(()=>message.remove(),1500);
  return true;
}
