function createVocabularyHoverHitTest(doc,markers){
  let generation;
  let pages;
  function invalidate(){pages=undefined;}
  function wordAt(x,y){
    if(!pages||generation!==markers.geometryVersion){
      generation=markers.geometryVersion;
      const view=doc.defaultView;
      pages=markers.overlays.filter(overlay=>overlay.ownerDocument===doc).flatMap(overlay=>{
        const bounds=overlay.getBoundingClientRect();
        if(view&&(bounds.right<0||bounds.bottom<0||bounds.left>view.innerWidth||bounds.top>view.innerHeight))return [];
        return [{overlay,bounds,marks:null}];
      });
    }
    let best,nearest=Infinity;
    for(const page of pages){
      const {bounds}=page;
      if(x<bounds.left-5||x>bounds.right+5||y<bounds.top-5||y>bounds.bottom+5)continue;
      page.marks??=Array.from(page.overlay.children).flatMap(node=>{
        const word=node.getAttribute("data-word");
        if(!word)return [];
        return [{word,rect:node.getBoundingClientRect(),margin:node.localName==="path"?5:0}];
      });
      for(const {word,rect,margin} of page.marks){
        const horizontal=Math.max(rect.left-x,x-rect.right,0);
        const vertical=Math.max(rect.top-y,y-rect.bottom,0);
        const distance=Math.hypot(horizontal,vertical);
        if(distance<=margin&&distance<nearest){
          best=word;
          nearest=distance;
        }
      }
    }
    return best;
  }
  return {wordAt,invalidate};
}

function bindHover(win,markers){
  const doc=win.document;
  let timer,card,activeWord,hoverPoint,leave,nextMove,audio,stopBackground;
  const hide=(keepPlaying=true)=>{
    clearTimeout(leave);leave=null;clearTimeout(timer);
    const player=audio;
    audio=undefined;
    if(keepPlaying&&player?.status!=="idle"&&player?.playback){
      stopBackground?.();
      const host=el(doc,"div");
      host.hidden=true;
      doc.body.append(host);
      host.append(player.root,player.message);
      const finish=()=>{
        if(stopBackground!==finish)return;
        stopBackground=undefined;
        player.destroy();
        host.remove();
      };
      stopBackground=finish;
      void player.playback.then(finish,finish);
    }else player?.destroy();
    card?.remove();card=activeWord=hoverPoint=nextMove=null;
  };
  const hitTest=createVocabularyHoverHitTest(doc,markers);
  const wordAt=(x,y)=>hitTest.wordAt(x,y);
  function cancelClose(){
    clearTimeout(leave);leave=null;nextMove=null;
  }
  function scheduleClose(event){
    if(!card){hide();return;}
    nextMove=event??null;
    leave??=setTimeout(()=>{
      const next=nextMove;
      hide();
      if(next)move(next);
    },getPref("hoverCloseDelay"));
  }
  function move(event){
    if(card?.contains(event.target)){cancelClose();return;}
    if(!getPref("hover")){hide();return;}
    if(event.buttons){scheduleClose();return;}
    const {clientX:x,clientY:y}=event;
    const word=wordAt(x,y);
    if(card){
      if(word===activeWord)cancelClose();
      else scheduleClose(event);
      return;
    }
    if(!word){hide();return;}
    if(word===activeWord){hoverPoint={x,y};return;}
    hide();
    activeWord=word;
    hoverPoint={x,y};
    timer=setTimeout(()=>{
      if(!markers.alive||!getPref("hover")||wordAt(hoverPoint.x,hoverPoint.y)!==word)return hide();
      const {x,y}=hoverPoint;
      const entry=getVocabularyStore().snapshot().entries.find(item=>item.word===word);
      if(!entry)return;
      const paper=vocabularyPaper(markers.reader.itemID);
      const meaning=vocabularyMeaning(entry,paper);
      card=el(doc,"section","zvb-hover");
      card.style.cssText="position:fixed;pointer-events:auto;width:min(300px,90vw);max-height:55vh;overflow:auto;box-sizing:border-box;background:Canvas;color:CanvasText;border:1px solid #8886;box-shadow:0 4px 20px #0003;border-radius:10px;padding:14px;z-index:2147483647;font:14px/1.55 system-ui;overflow-wrap:anywhere;white-space:pre-wrap";
      const header=el(doc,"div","zvb-hover-title");
    header.style.cssText="display:flex;align-items:center;gap:6px;flex-wrap:wrap";
    header.append(el(doc,"strong","",entry.word));
    const actionsForAudio=notebookActions(doc,()=>markers.reader).pronunciation(entry);
    audio=new WordPronunciation(doc,actionsForAudio,key=>getString(key),{showVariants:false});
    audio.root.addEventListener("click",event=>{
      event.stopPropagation();
      stopBackground?.();
    });
    audio.message.style.cssText="color:GrayText;font-size:11px;margin-top:3px";
    header.append(audio.root);
    const styles=el(doc,"style");
    styles.textContent=`
      .zvb-hover .zvb-st-pronunciation button{display:grid;place-items:center;width:25px;height:24px;padding:0;color:inherit;background:#8882;border:0;border-radius:5px;cursor:pointer}
      .zvb-hover .zvb-st-pronunciation button:hover{background:#8884}
      .zvb-hover .zvb-st-pronunciation button[aria-pressed=true]{color:LinkText}
      .zvb-hover .zvb-st-pronunciation svg{display:block;width:15px;height:15px}
      .zvb-hover .zvb-st-loading-dots{display:flex;gap:2px}
      .zvb-hover .zvb-st-loading-dots>span{width:3px;height:3px;border-radius:50%;background:currentColor}
    `;
    card.append(styles,header,audio.message);
    audio.update(entry.id,true);
      readTags(card,entry,getVocabularyStore().data);
      card.append(el(doc,"div","",dictionaryMarkdownPreview(meaning||tr("待补充释义","Pending")).slice(0,150)));
      const forms=hoverFormsSummary(entry,meaning);
      const note=entry.note&&dictionaryMarkdownPreview(entry.note,true);
      if(forms||note){
        const extra=el(doc,"div");
        extra.style.cssText="margin:8px 0;padding:0 0 8px;border-block:1px solid #8884";
        for(const [label,value] of [[vt("forms"),forms],[vt("notes"),note]]){
          if(!value)continue;
          const title=el(doc,"div","",label);
          title.style.cssText="font:600 12px/1.5 system-ui;color:GrayText;margin:7px 0 2px";
          const body=el(doc,"div","",value);
          body.style.cssText="font:13px/1.5 system-ui;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:3;overflow:hidden;max-height:4.5em";
          extra.append(title,body);
        }
        card.append(extra);
      }
      card.append(el(doc,"small","",tr("收藏出处 ","Sources ")+entry.sources.length+" · "+tr("涉及文献 ","Documents ")+new Set(entry.sources.map(s=>s.libraryID+"/"+s.attachmentKey)).size));
      const actions=el(doc,"div");
      actions.style.cssText="display:flex;gap:8px;margin-top:8px";
      function action(label,fn){
        const btn=el(doc,"button","",label);
        btn.style.cssText="color:inherit;background:#8882;border:0;border-radius:6px;padding:5px 9px;cursor:pointer";
        btn.addEventListener("click",e=>{e.preventDefault();e.stopPropagation();hide();Promise.resolve(fn()).catch(report);});
        actions.append(btn);
      }
      action(entry.mastered?tr("重新学习","Learn again"):tr("已掌握","Mark mastered"),()=>setVocabularyMastered(getVocabularyStore(),new Set([entry.id]),!entry.mastered));
      action(tr("查看详情","View entry"),()=>openVocabularyNotebook(markers.reader,entry.id));
      card.append(actions);
      doc.body.append(card);
      card.style.left=Math.max(4,Math.min(x,win.innerWidth-card.offsetWidth-8))+"px";
      card.style.top=(y+22+card.offsetHeight<win.innerHeight?y+22:Math.max(4,y-card.offsetHeight-12))+"px";
    },getPref("hoverDelay"));
  }
  const events={
    mousemove:move,
    mousedown:event=>{if(!card?.contains(event.target))hide();},
    scroll:event=>{
      if(card?.contains(event.target))return;
      hitTest.invalidate();
      hide();
    },
    resize:()=>hitTest.invalidate(),
    blur:event=>{if(event.target===win)scheduleClose();},
    mouseout:event=>{if(!event.relatedTarget)scheduleClose();}
  };
  for(const [k,f] of Object.entries(events))win.addEventListener(k,f,true);
  return ()=>{
    hide(false);
    stopBackground?.();
    for(const [k,f] of Object.entries(events))win.removeEventListener(k,f,true);
  };
}
function appendStats(book,host){
  const reader=book.actions.reader(),paper=book.actions.paper();
  if(!paper||!isPDFReader(reader))return;
  const entries=getVocabularyStore().snapshot().entries.filter(e=>e.sources.some(s=>s.libraryID===paper.libraryID&&s.attachmentKey===paper.attachmentKey));
  const doc=book.doc,box=el(doc,"details","zvb-stats");
  const total=entries.length, mastered=entries.filter(e=>e.mastered).length;
  const percent=total?Math.round(mastered*100/total):0;
  const summary=el(doc,"summary");
  summary.append(el(doc,"span","",tr("本篇论文统计","PDF statistics")+" · "+total+tr(" 词条"," entries")+" · "+tr("已掌握 ","Mastered ")+percent+"%"));
  box.append(summary);
  const progress=el(doc,"progress");progress.max=100;progress.value=percent;
  const results=el(doc,"div");
  box.append(progress,el(doc,"div","",tr("已掌握 ","Mastered ")+mastered+tr("　学习中 ","　Learning ")+(total-mastered)+tr("　短语 ","　Phrases ")+entries.filter(e=>/\s/.test(e.word)).length),results);
  (host||book.body).append(box);
  let scanning=false;
  box.ontoggle=async()=>{
    if(!box.open||scanning||!total)return;
    scanning=true;
    const win=getReaderSelectionViews(reader)[0]?.window;
    const pdf=win?.PDFViewerApplication?.pdfDocument;
    if(!pdf?.numPages){results.textContent=tr("全文暂不可用","Text unavailable");scanning=false;return;}
    const words=entries.map(e=>e.word),counts=new Map();
    let skipped=0;
    for(let i=1;i<=pdf.numPages;i++){
      if(!box.isConnected||!box.open||!running){scanning=false;return;}
      results.textContent=tr("正在统计 ","Scanning ")+i+" / "+pdf.numPages;
      try{
        let matches;
        const chars=(await pdf.getPageData(copyIntoReaderRealm(win,{pageIndex:i-1})))?.chars;
        if(!chars?.length)skipped++;
        else matches=vocabularyMatches(Array.from(chars),words);
        for(const m of matches||[])counts.set(m.word,1+(counts.get(m.word)||0));
      }catch{skipped++;}
      await new Promise(resolve=>setTimeout(resolve,0));
    }
    results.textContent=tr("全文高频生词","Most frequent saved words");
    for(const [word,n] of [...counts].sort((a,b)=>b[1]-a[1]).slice(0,10)){
      const line=el(doc,"div","",word+"  ·  "+n+tr(" 次"," occurrences"));
      results.append(line);
    }
    if(skipped)results.append(el(doc,"small","",skipped+tr(" 页无可读文本，未计入"," pages without text excluded")));
    else if(!counts.size)results.append(el(doc,"div","",tr("没有匹配项","No matches")));
  };
}


function hoverFormsSummary(entry,meaning){
  const raw=entry.forms??vocabularyEntryReading(entry,meaning).forms??"";
  const parts=new Set();
  if(entry.baseForm)parts.add("原形："+entry.baseForm);
  let section="";
  for(const line of raw.split(/\r?\n/)){
    const text=line.trim();
    if(!text)continue;
    const header=/^#{1,6}\s+(.+)$/.exec(text);
    if(header){section=header[1].trim();continue;}
    if(/^来自 .* · .* · \d{4}-\d{2}-\d{2}$/.test(text)||/^(AI 补全|派生词|词根|补充说明|相关派生词)/.test(section))continue;
    const form=section==="原形"||section==="词形变化"?/\*\*([^*]+)\*\*/.exec(text):null;
    let value=dictionaryMarkdownPreview(form?text.slice(0,form.index+form[0].length):text,true).replace(/： +/g,"：");
    if(!value)continue;
    if(section==="原形"){
      if(entry.baseForm)continue;
      if(!/^原形[：:]/.test(value))value="原形："+value;
    }
    parts.add(value);
    if(parts.size>=10)break;
  }
  return [...parts].join(" · ");
}
