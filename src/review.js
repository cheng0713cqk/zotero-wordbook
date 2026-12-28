// Only the regular review queue persists. A retry round is deliberately temporary.
const wbReviewMethods={
  reviewScope(){
    const paper=this.all?null:this.actions.paper();
    const scope=this.all?"all":paper?JSON.stringify([paper.libraryID,paper.attachmentKey]):"paper-unavailable";
    const f=this.tagFilter??{},include=[...(f.include??[])].sort(),exclude=[...(f.exclude??[])].sort();
    const query=wbKey(this.search.value);
    if(!query&&!include.length&&!exclude.length&&!f.empty&&this.filter!=="mastered")return scope;
    // Keep search text out of persisted scopes and stay within the schema limit.
    const key=JSON.stringify([scope,query,include,exclude,!!f.empty,!!f.any,!!f.first,this.filter==="mastered"]);
    let hash=14695981039346656037n;
    for(let i=0;i<key.length;i++)hash=BigInt.asUintN(64,(hash^BigInt(key.charCodeAt(i)))*1099511628211n);
    return "filtered-"+hash.toString(16);
  },
  savedReview(){
    const key=this.reviewScope();
    const state=this.pendingReviews.get(key)??this.data.reviewSessions?.find(r=>r.scope===key);
    return resumableReview(state,this.data.entries);
  },
  startReview(custom,restart=false){
    const persistent=custom===undefined;
    const resume=persistent && !restart && this.savedReview();
    const ids=resume?.ids??custom?.slice()??this.entries().filter(row=>!row.mastered).map(row=>row.id);
    this.closeScope();
    this.closeSettings();
    this.selected=undefined;
    const state=resume||{
      scope:this.reviewScope(),id:wbId(),updatedAt:Date.now(),
      ids,
      again:[],index:0
    };
    this.review={...state,persistent:persistent&&state.ids.length>0,revealed:!this.actions.setting("hideMeaning")};
    this.persistReview(!resume);
    this.render();
    this.root.tabIndex=-1;
    this.root.focus();
  },
  persistReview(initial=false){
    if(!this.review?.persistent)return;
    const {scope,id,again,ids,index}=this.review;
    if(initial){
      const existing=this.data.reviewSessions?.find(row=>row.scope===scope);
      this.reviewBases.set(id,existing?.id);
    }
    const pending={scope,id,index,updatedAt:Date.now(),ids:ids.slice(),again:again.slice()};
    this.saveReview(pending).catch(()=>this.reviewWarning("review-save-error"));
  },
  reviewWarning(key){
    if(!this.alive)return;
    this.notice=vt(key);
    this.renderStatus();
  },
  async saveReview(progress){
    const {scope,id}=progress;
    this.pendingReviews.set(scope,progress);
    const success=await this.store.update(data=>wbReviewCommit(data,progress,this.reviewBases));
    this.reviewBases.delete(id);
    if(this.pendingReviews.get(scope)===progress)this.pendingReviews.delete(scope);
    if(!success)this.reviewWarning("review-session-changed");
  },
  rate(known){
    const state=this.review;
    if(this.busy || !state?.revealed || state.index>=state.ids.length)return;
    const current=state.ids[state.index++];
    if(!known)state.again.push(current);
    state.revealed=!this.actions.setting("hideMeaning");
    this.persistReview();
    this.render();
  },
  renderReview(){
    const state=this.review, body=this.body;
    body.append(this.wbBackButton());
    const live=new Map(this.data.entries.map(item=>[item.id,item]));
    const start=state.index;
    while(state.index<state.ids.length && !live.has(state.ids[state.index]))state.index++;
    if(state.index!==start){
      state.revealed=!this.actions.setting("hideMeaning");
      this.persistReview();
    }
    const item=live.get(state.ids[state.index]);
    if(!item){
      body.append(this.wbNode("h2","",vt("review-complete")),this.wbNode("p","zvb-muted",vt("review-session-only")));
      const repeat=state.again.filter(id=>live.has(id));
      if(repeat.length)body.append(this.button("review-again","retry",()=>this.startReview(repeat),true));
      return;
    }
    const progress=this.wbNode("progress");
    progress.max=state.ids.length;
    progress.value=state.index;
    progress.setAttribute("aria-label",vt("review"));
    const paper=this.all?null:this.actions.paper();
    const ref=item.sources.find(source=>inVocabularyPaper(source,paper))??item.sources[0];
    body.append(this.wbNode("p","zvb-muted",this.wbCounter(state.index,state.ids)),progress,
      this.wordHeading(item),this.source(ref,item.word),this.wbNode("hr","zvb-review-divider"));
    if(!state.revealed){
      body.append(this.button("reveal","original",()=>{
        state.revealed=true;
        this.render();
      },true));
      return;
    }
    const meaning=this.wbNode("div","zvb-definition");
    this.renderDefinition(meaning,item,this.meaning(item).replace(/^\s*# [^\n]+\n+/,""));
    const controls=this.wbNode("div","zvb-actions zvb-review-actions");
    for(const [action,glyph,known] of [["again","undo",false],["remembered","check",true]])
      controls.append(this.button(action,glyph,()=>this.rate(known),true));
    body.append(meaning,controls);
  }
};
