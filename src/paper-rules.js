const paperPolicies=[
  ["fallback","已标注优先，仅无匹配时扩大范围"],
  ["fill","已标注优先，不足时补充"],
  ["marked","仅已标注"],["plain","仅未标注"],["all","全部文献"]
];
const paperFields={
  year:["发表年份","从新到旧","从旧到新"],
  annotations:["标注数量","从多到少","从少到多"],
  latest:["最近标注时间","从新到旧","从旧到新"],
  added:["添加时间","从新到旧","从旧到新"],
  words:["单词本收藏数量","从多到少","从少到多"]
};
function defaultPaperRules(reset=false){
  return {policy:"fallback",minimum:1,sort:[["year",!reset&&getPref("paperYear")==="asc"?"asc":"desc"],["annotations","desc"],["latest","desc"]]};
}
function readPaperRules(){
  try{
    const r=JSON.parse(getPref("paperRules"));
    if(paperPolicies.some(([id])=>id===r.policy)&&Number.isSafeInteger(r.minimum)&&r.minimum>0&&
      Array.isArray(r.sort)&&r.sort.length&&r.sort.every(([k,d])=>Object.hasOwn(paperFields,k)&&["asc","desc"].includes(d))&&
      new Set(r.sort.map(([k])=>k)).size===r.sort.length)return r;
  }catch{}
  return defaultPaperRules();
}
// Include sibling PDFs even when only one attachment is a full-text candidate.
async function rankPapers(rows,rules,alive){
  const parents=new Map(),attachments=new Map();
  const byKey=new Map(),pending=new Map();
  const useWords=rules.sort.some(([k])=>k==="words");
  for(const row of rows){
    if(parents.has(row.parent))continue;
    const parent=Zotero.Items.get(row.parent);
    const stats={annotations:0,latest:"",words:0,added:parent.dateAdded||""};
    parents.set(row.parent,stats);
    for(const id of parent.getAttachments?.(false)||[row.id]){
      pending.set(id,stats);
    }
  }
  const files=[...pending.keys()];
  for(let i=0;i<files.length;i+=400){
    if(!alive())return [];
    for(const file of await Zotero.Items.getAsync(files.slice(i,i+400))){
      if(!file||file.deleted||!file.isPDFAttachment())continue;
      const stats=pending.get(file.id);
      attachments.set(file.id,stats);
      if(useWords)byKey.set(file.libraryID+"/"+file.key,stats);
    }
  }
  if(useWords){
    for(const entry of getVocabularyStore().snapshot().entries){
      const counted=new Set();
      for(const s of entry.sources){
        const stats=byKey.get(s.libraryID+"/"+s.attachmentKey);
        if(stats&&!counted.has(stats)){counted.add(stats);stats.words++;}
      }
    }
  }
  const ids=[...attachments.keys()];
  for(let start=0;start<ids.length;start+=400){
    if(!alive())return [];
    const batch=ids.slice(start,start+400);
    const sql="SELECT a.parentItemID AS attachment, COUNT(*) AS total, MAX(i.dateAdded) AS recent "+
      "FROM itemAnnotations a JOIN items i ON i.itemID=a.itemID "+
      "WHERE a.parentItemID IN ("+batch.map(()=>"?").join(",")+") "+
      "AND NOT EXISTS (SELECT 1 FROM deletedItems d WHERE d.itemID=a.itemID) GROUP BY a.parentItemID";
    for(const stat of await Zotero.DB.queryAsync(sql,batch)){
      const p=attachments.get(Number(stat.attachment));
      p.annotations+=Number(stat.total);
      if(stat.recent>p.latest)p.latest=stat.recent;
    }
  }
  const result=[];
  for(const row of rows){
    Object.assign(row,parents.get(row.parent));
    row.marked=row.annotations>=rules.minimum;
    if((rules.policy==="marked"&&!row.marked)||(rules.policy==="plain"&&row.marked))continue;
    result.push(row);
  }
  return result.sort((a,b)=>{
    if(rules.policy!=="all"&&a.marked!==b.marked)return a.marked?-1:1;
    for(const [key,dir] of rules.sort){
      const x=a[key],y=b[key];
      if(x===y)continue;
      if(["year","latest","added"].includes(key)&&(!x||!y))return x?-1:1;
      return (x<y?-1:1)*(dir==="asc"?1:-1);
    }
    return a.parent-b.parent||a.id-b.id;
  });
}
function paperRuleEditor(root,rules,changed,reset){
  const n=nodeWB,b=btnWB;
  function draw(){
    root.replaceChildren();
    function row(label){
      const line=lineWB(root);
      n(line,"span",label,"flex:1;min-width:95px");
      return line;
    }
    selectWB(row("检索策略"),paperPolicies,rules.policy,value=>{rules.policy=value;changed(rules);});
    const minimum=inputWB(row("最低标注数量"),"number",rules.minimum,value=>{
      if(Number.isSafeInteger(+value)&&+value>0){rules.minimum=+value;changed(rules);}
      minimum.value=rules.minimum;
    });
    minimum.min=1;minimum.style.width="76px";
    n(root,"small","同一文献的 PDF 标注合计达到门槛才算已标注。","display:block;color:GrayText");
    const head=row("排序优先级");
    const keys=Object.keys(paperFields);
    const available=k=>!rules.sort.some(([field])=>field===k);
    function commit(){changed(rules);draw();}
    b(head,"＋ 添加",()=>{const k=keys.find(available);if(k){rules.sort.push([k,"desc"]);commit();}}).disabled=rules.sort.length>=keys.length;
    let drag;
    rules.sort.forEach(([key,direction],i)=>{
      const line=lineWB(root);
      const grip=n(line,"span","⠿ "+(i+1),"cursor:grab;user-select:none");
      grip.draggable=true;grip.title="拖动调整优先级";
      grip.ondragstart=e=>{drag=i;e.dataTransfer.setData("text/plain",key);};
      grip.ondragend=()=>{drag=undefined;};
      function move(from,to){
        rules.sort.splice(to,0,rules.sort.splice(from,1)[0]);commit();
      }
      line.ondragover=e=>{if(drag!==undefined)e.preventDefault();};
      line.ondrop=e=>{if(drag!==undefined){e.preventDefault();move(drag,i);}};
      selectWB(line,keys.filter(k=>k===key||available(k)).map(k=>[k,paperFields[k][0]]),key,v=>{rules.sort[i][0]=v;commit();});
      selectWB(line,[["desc",paperFields[key][1]],["asc",paperFields[key][2]]],direction,v=>{rules.sort[i][1]=v;changed(rules);});
      b(line,"↑",()=>move(i,i-1)).disabled=i===0;
      b(line,"↓",()=>move(i,i+1)).disabled=i===rules.sort.length-1;
      b(line,"×",()=>{rules.sort.splice(i,1);commit();}).disabled=rules.sort.length===1;
    });
    b(lineWB(root),"恢复默认",()=>{rules=reset();commit();});
  }
  draw();
}
