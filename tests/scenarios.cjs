const vm=require("node:vm"),{assemble}=require("./load.cjs");
function sandbox(extra={}){
  const {order,parts}=assemble();
  const code=order.slice(0,-1).map(f=>parts.get(f)).join("\n").split("return {start,stop,attach:")[0];
  return vm.runInNewContext("(function(){"+code+`
    running=true;
    return {relationGroups,relationMessages,parseRelationAI,appendRelationAI,queueRelationAI,VocabularyStore,wordbookDisk,collectWord,parseVocabulary,vocabularyView,tagFiltered,activeVocabularyRelations,
      vocabularyGraphData,removeVocabularyEntries,restoreVocabularyEntries,defaults,aiJobs,clearAIJobs,
      setup:(fetcher,button)=>{requestAIFormsForEntry=fetcher;parseAIForms=x=>x;btnWB=button;offerUndo=()=>{};},
      aiProfiles,aiDefault,aiEndpointURL,requestWordbookAI,aiSavedLogin,saveAIKey,addAIFormsButton,queueAutoAIForms,enqueueAIJob};
  })()`,{Zotero:{logError(){},locale:"zh",Prefs:{get(){}},getMainWindow:()=>({AbortController,document:{},setTimeout,clearTimeout})},
    Services:{},PathUtils:{join:require('node:path').join,filename:require('node:path').basename},...extra});
}
function sample(api,n){
  const data={version:1,entries:[],relations:[],trash:[],tags:[]};
  for(let i=0;i<100;i++)data.tags.push({id:"t"+i,name:"tag"+i,color:"#2255ff",style:"background",opacity:50,width:1});
  for(let i=0;i<n;i++){
    const word="sample"+i;
    const entry=api.collectWord({entries:[]},{word,language:"en",meaning:"n. 测试 "+i,source:{
      attachmentKey:"P",libraryID:1,title:"Paper",sentence:"This is "+word+".",pageIndex:0,pageLabel:"1",rects:[[0,0,2,2]],from:0,to:2}},i+1);
    entry.relationId="r"+i;entry.tagIds=["t"+(i%100)];data.entries.push(entry);
    if(n>4)for(const d of [1,2])data.relations.push({a:"r"+i,b:"r"+((i+d)%n),type:"family",note:""});
  }
  return data;
}
module.exports={sandbox,sample};
