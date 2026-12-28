const {test}=require("node:test");
const assert=require("node:assert/strict");
const vm=require("node:vm");
const {assemble}=require("./load.cjs");
test("speaker click in Zotero sandbox uses main window audio, shows errors and supports retry",async()=>{
  const requests=[];
  class MockAudio extends EventTarget {
    constructor(url){ super(); requests.push(url); }
    async play(){
      if(requests.length===1)throw Error("offline");
      setImmediate(()=>this.dispatchEvent(new Event("ended")));
    }
    pause(){}
    removeAttribute(){}
    load(){}
  }
  const win={AbortController,Audio:MockAudio};
  const binding=vm.runInNewContext(assemble().parts.get("speech.js")+"\n({WordPronunciation,playDictionaryAudio})",{
    Zotero:{getMainWindow:()=>win},URL,setTimeout,clearTimeout,
    createHTMLElement:()=>({dataset:{},setAttribute(){},append(){},replaceChildren(){}}),icon:()=>({})
  });
  const doc={defaultView:{}};
  const speaker=new binding.WordPronunciation(doc,{
    availableAudio:()=>[{url:"https://dict.youdao.com/dictvoice?audio=system&type=2"}],
    play:(...args)=>binding.playDictionaryAudio(doc,...args)
  },key=>key,{showVariants:false});
  speaker.update("system",true);
  speaker.button.onclick();
  await speaker.playback;
  assert.equal(speaker.message.hidden,false);
  assert.equal(speaker.status,"idle");
  speaker.button.onclick();
  await speaker.playback;
  assert.equal(requests.length,2);
  assert.equal(speaker.message.hidden,true);
  assert.equal(speaker.status,"idle");
});
