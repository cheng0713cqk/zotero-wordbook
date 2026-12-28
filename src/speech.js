class PronunciationError extends Error {
  constructor(reason) { super(reason); this.code=reason; }
}
function dictionaryAudio(raw) {
  const accepted=new Map();
  if (Array.isArray(raw)) for (const row of raw.slice(0,32)) {
    if (typeof row?.url!=="string" || row.url.length>4096) continue;
    let address;
    try { address=new URL(row.url); } catch { continue; }
    if (address.protocol!=="https:" || address.password || address.username) continue;
    const label=typeof row.text==="string" ? row.text.replace(/<[^>]*>/g,"").trim().replace(/\s+/g," ").slice(0,120) : "";
    if (!accepted.has(address.href)) accepted.set(address.href,{label,url:address.href});
    if (accepted.size===8) break;
  }
  return Array.from(accepted.values());
}
function directWordAudio(value,locale,names) {
  if (locale && !/^en(?:[-_]\w+)*$/i.test(locale)) return [];
  const term=dictionaryWord(value)?.replaceAll("’","'");
  if (!term || term.length>80 || !/^[a-z]+('[a-z]+)*$/i.test(term)) return [];
  return ["uk","us"].map((accent,i)=>({
    label:names[accent],accent,
    url:"https://dict.youdao.com/dictvoice?audio="+encodeURIComponent(term)+"&type="+(i+1)
  }));
}
function wbAccent(voice) {
  if (voice.accent) return voice.accent;
  const url=new URL(voice.url);
  if (url.origin+url.pathname==="https://dict.youdao.com/dictvoice")
    return ({1:"uk",2:"us"})[url.searchParams.get("type")];
}
async function playDictionaryAudio(doc,clip,signal,started,make) {
  if (signal.aborted) return;
  const safe=dictionaryAudio([clip]).at(0);
  if (!safe) throw new PronunciationError("failed");
  const main=globalThis.Zotero?.getMainWindow?.();
  const host=main && !main.closed && typeof main.Audio==="function" ? main : doc.defaultView;
  const player=make ? make(safe.url) : new host.Audio(safe.url);
  let timer, closed=false;
  const listeners=[];
  try {
    await new Promise((ok,fail)=>{
      function listen(obj,name,fn) {
        obj.addEventListener(name,fn);
        listeners.push(()=>obj.removeEventListener(name,fn));
      }
      function deadline(ms) {
        clearTimeout(timer);
        timer=setTimeout(()=>fail(new PronunciationError("timeout")),ms);
      }
      listen(signal,"abort",()=>ok());
      listen(player,"ended",()=>ok());
      listen(player,"error",()=>fail(new PronunciationError("failed")));
      deadline(10000);
      Promise.resolve(player.play()).then(()=>{
        if (signal.aborted || closed) return;
        deadline(30000);
        started?.();
      }).catch(fail);
    });
  } finally {
    closed=true;
    clearTimeout(timer);
    listeners.forEach(off=>off());
    player.pause();
    player.removeAttribute("src");
    player.load();
  }
}

class WordPronunciation {
  status="idle";
  voices=[];
  index=0;
  constructor(doc,actions,translate,options={}) {
    this.doc=doc;
    this.make=tag=>createHTMLElement(doc,tag);
    this.drawIcon=name=>icon(doc,name);
    this.actions=actions;
    this.t=translate;
    this.root=this.make("div");
    this.root.className="zvb-st-pronunciation";
    this.message=this.make("div");
    this.message.className="zvb-st-pronunciation-message";
    this.message.hidden=true;
    this.button=this.control("",()=>this.status==="idle" ? this.play() : this.stop());
    this.root.append(this.button);
    if (options.showVariants!==false) this.buildMenu(doc);
    this.root.hidden=true;
    this.paint("idle");
  }
  control(label,click) {
    const b=this.make("button");
    b.type="button";
    b.title=label;
    b.onclick=click;
    return b;
  }
  buildMenu(doc) {
    const group=this.make("div"), list=this.make("div");
    this.menu=list;
    group.className="zvb-st-menu-container zvb-st-pronunciation-variants";
    list.className="zvb-st-action-menu";
    list.hidden=true;
    list.setAttribute("role","menu");
    const toggle=this.control(this.t("pronunciation-variants"),()=>show(list.hidden));
    toggle.setAttribute("aria-haspopup","menu");
    toggle.setAttribute("aria-expanded","false");
    toggle.append(this.drawIcon("chevronDown"));
    const outside=event=>{if(!group.contains(event.target))show(false);};
    const show=(open,last=false)=>{
      list.hidden=!open;
      toggle.setAttribute("aria-expanded",String(open));
      doc.removeEventListener("pointerdown",outside,true);
      if (!open) return;
      doc.addEventListener("pointerdown",outside,true);
      const anchor=toggle.getBoundingClientRect(), view=doc.defaultView;
      const panel=list.offsetParent;
      const origin=panel && panel!==doc.body ? panel.getBoundingClientRect() : {left:0,top:0};
      const left=Math.max(4,Math.min(view.innerWidth-list.offsetWidth-4,anchor.right-list.offsetWidth));
      const top=anchor.bottom+list.offsetHeight+4>view.innerHeight ? anchor.top-list.offsetHeight-4 : anchor.bottom+4;
      list.style.left=(left-origin.left)+"px";
      list.style.top=(Math.max(4,top)-origin.top)+"px";
      (last?list.lastChild:list.firstChild)?.focus();
    };
    this.hide=()=>show(false);
    this.setChoices=()=>{
      this.hide();
      group.hidden=this.voices.length<2;
      list.replaceChildren(...this.voices.map((voice,i)=>{
        const b=this.control(voice.label,()=>{show(false);toggle.focus();this.play(i);});
        b.setAttribute("role","menuitem");
        b.append(this.drawIcon("volume"),voice.label || this.t("pronunciation")+" "+(i+1));
        return b;
      }));
    };
    group.onfocusout=e=>{if (!group.contains(e.relatedTarget)) show(false);};
    group.onkeydown=e=>{
      const k=e.key;
      if (!["ArrowUp","ArrowDown","Escape","Home","End"].includes(k)) return;
      e.preventDefault();e.stopPropagation();
      if (k==="Escape") { show(false);toggle.focus();return; }
      if (list.hidden) return show(true,k==="ArrowUp");
      const items=[...list.children], n=items.length;
      const i=items.indexOf(doc.activeElement);
      items[k==="Home"?0:k==="End"?n-1:(i+n+(k==="ArrowUp"?-1:1))%n]?.focus();
    };
    group.append(toggle,list);
    this.root.append(group);
  }
  choose(voices) {
    this.voices=voices || [];
    const preferred=this.actions.preferredAccent?.();
    this.index=Math.max(0,this.voices.findIndex(v=>wbAccent(v)===preferred));
    this.setChoices?.();
  }
  update(id,visible) {
    if (this.id!==id || !visible) {
      this.stop();
      this.message.textContent="";
      this.message.hidden=true;
      this.id=id;
      this.choose(this.actions.availableAudio?.());
      this.paint("idle");
    }
    this.root.hidden=!visible;
  }
  paint(state) {
    this.status=state;
    const b=this.button;
    b.dataset.state=state;
    b.title=this.t(state==="idle"?"pronunciation":"pronunciation-stop");
    const name=this.voices[this.index]?.label;
    if (name) b.title+=" · "+name;
    b.setAttribute("aria-label",b.title);
    b.setAttribute("aria-busy",String(state==="loading"));
    b.setAttribute("aria-pressed",String(state!=="idle"));
    if (state==="loading") {
      const loader=this.make("span");
      loader.className="zvb-st-loading-dots";
      for(let i=0;i<3;i++) loader.append(this.make("span"));
      b.replaceChildren(loader);
    } else b.replaceChildren(this.drawIcon(state==="idle"?"volume":"volumeStop"));
  }
  play(selection) {
    this.stop();
    this.message.textContent="";
    this.message.hidden=true;
    // Zotero's bootstrap sandbox may have fetch without AbortController.
    try {
      const Controller=this.doc.defaultView?.AbortController ??
        globalThis.Zotero?.getMainWindow?.()?.AbortController ?? globalThis.AbortController;
      this.task=new Controller();
    } catch {
      this.message.textContent=this.t("pronunciation-error-failed");
      this.message.hidden=false;
      return Promise.resolve();
    }
    this.paint("loading");
    return this.playback=this.run(this.task.signal,selection);
  }
  async run(signal,selection) {
    try {
      if (!this.voices.length) {
        const clips=await this.actions.lookup(signal);
        if (signal.aborted) return;
        this.choose(clips);
      }
      this.index=selection ?? this.index;
      const chosen=this.voices[this.index];
      if (!chosen) throw new PronunciationError("empty");
      const accent=wbAccent(chosen);
      if (accent) this.actions.rememberAccent?.(accent);
      await this.actions.play(chosen,signal,()=>{if(!signal.aborted)this.paint("playing");});
    } catch (e) {
      if (!signal.aborted) {
        this.message.textContent=this.t("pronunciation-error-"+(e instanceof PronunciationError?e.code:"failed"));
        this.message.hidden=false;
      }
    } finally {
      if (!signal.aborted) this.paint("idle");
    }
  }
  stop() {
    this.task?.abort();
    this.hide?.();
    this.paint("idle");
  }
  destroy() { this.stop();this.root.remove();this.message.remove(); }
}
