const wbDictionarySections=new Map();
for(const title of [
  "additional meaning",
  "additional meanings",
  "other meaning",
  "other meanings",
  "other sense",
  "other senses",
  "其他释义",
  "其他釋義",
  "更多释义",
  "更多釋義"
])wbDictionarySections.set(title,"additional");
for(const title of [
  "forme",
  "forme della parola",
  "formes du mot",
  "inflection",
  "inflections",
  "morphology",
  "word form",
  "word forms",
  "словоформы",
  "原形与变化",
  "原形与词形",
  "原形與詞形",
  "原形與變化",
  "派生詞",
  "派生词",
  "詞型",
  "詞形",
  "詞形與派生",
  "詞形變化",
  "词型",
  "词形",
  "词形与派生",
  "词形变化"
])wbDictionarySections.set(title,"forms");
for(const title of [
  "esempi",
  "example",
  "example sentence",
  "example sentences",
  "examples",
  "exemple",
  "exemples",
  "paper sentence",
  "примеры",
  "例句",
  "例句与用法",
  "例句與用法",
  "双语例句",
  "論文原句",
  "论文原句"
])wbDictionarySections.set(title,"examples");
function dictionarySection(label){
  return wbDictionarySections.get(label.replace(/^ai[- ]generated (?=examples?$)|^ai[- ]?生成(?=例句$)/,""));
}
const vocabularyPOS="(?:"+ "adj adv aux conj det interj n num prep pron v vi vt".split(" ").join("|")+")\\.";
function wbSoundPrefix(value){
  const prefix=/^(?:UK|US|英|美)\s*/.exec(value)?.[0]||"";
  const from=prefix.length;
  const first=value[from];
  if(first!=="["&&first!=="/")return;
  const end=value.indexOf(first==="["?"]":"/",from+1);
  if(end<=from+1||end-from>81||/[\n\r]/.test(value.slice(from,end)))return;
  const tail=value.slice(end+1);
  if(tail&&!/^[英美\s]/u.test(tail))return;
  return value.slice(0,value.length-tail.trimStart().length);
}
  const wbSpeechPrefix = new RegExp("^("+vocabularyPOS+")(?=\\s|\\p{Script=Han}|$)\\s*", "iu");
  function splitVocabularyDefinition(word, text) {
    const original=text.trim();
    const suffix=original.slice(word.length);
    const head=original.slice(0,word.length);
    const titled=/^(?:\s|英|美|\[|\/)/u.test(suffix) &&
      head.toLocaleLowerCase("en")===word.toLocaleLowerCase("en");
    let body=titled?suffix.trimStart():original;
    const sounds=[];
    while(sounds.length<2){
      const token=wbSoundPrefix(body);
      if(!token||!/[a-z\u0250-\u02ff]/iu.test(token))break;
      sounds.push(token.trim());
      body=body.slice(token.length);
    }
    const pos=wbSpeechPrefix.exec(body);
    const meaning=body.slice(pos?.[0].length??0).trim();
    if(!meaning||(!pos&&!sounds.length))
      return {metadata:"",pronunciation:"",meaning:original,partOfSpeech:""};
    const pronunciation=sounds.join(" ");
    return {metadata:[pronunciation,pos?.[1]].filter(Boolean).join(" "),
      pronunciation,meaning,partOfSpeech:pos?.[1].toLowerCase()??""};
  }
const wbFormLabels = new Set([
  "原型","原形","基本形","词形","词型","詞形","詞型","词形变化","詞形變化","动词原形","動詞原形",
  "当前词形","當前詞形","复数","複數","过去式","過去式","过去分词","過去分詞","现在分词",
  "現在分詞","动名词","動名詞","第三人称单数","第三人稱單數","比较级","比較級","最高级","最高級",
  "plural","lemma","base form","infinitive","inflected form","inflection","inflections","word form","word forms",
  "present participle","past tense","past participle","comparative","superlative","third person singular",
  "forme de base","forma base","начальная форма"
]);
function isMorphologyField(line){
  if(/^ {4}/.test(line))return false;
  const key=line.trimStart().replace(/^(?:[+*-]|[0-9]+[.)])\s+/,"")
    .replace(/[_*\x60]/g,"").toLowerCase().replace(/^third-person/,"third person");
  const colon=key.search(/[:：–—-]/);
  return colon>0 && wbFormLabels.has(key.slice(0,colon).trimEnd());
}
function vocabularyDefinitionHeader(word,text){
    const raw=text.trim(),breakAt=raw.indexOf("\n");
    const titled=breakAt>2 && raw.startsWith("# ") &&
      raw.substring(2,breakAt).trim().toLocaleLowerCase()===word.toLocaleLowerCase();
    const definition2=splitVocabularyDefinition(word,titled?raw.substring(breakAt+1):raw);
    const lines=definition2.meaning.split("\n");
    const label=lines.shift().trimEnd();
    const rest=lines.join("\n").replace(/^\n+/,"");
    if(!rest.trim()||label.length>34||!/^\x60[^\x60]+\x60$/.test(label))return definition2;
    const value=label.slice(1,-1);
    if(new RegExp("^"+vocabularyPOS+"$","i").test(value.trim())){
      if(definition2.partOfSpeech)return definition2;
      definition2.partOfSpeech=value.trim().toLowerCase();
      definition2.metadata=(definition2.pronunciation+" "+definition2.partOfSpeech).trim();
    }else if(definition2.metadata)definition2.metadata+=" "+value;
    else return definition2;
    definition2.meaning=rest;
    return definition2;
  }
  function groupVocabularyMeaning(meaning, firstPOS) {
    if(!meaning||/^\s{0,3}(?:```|~~~|#{1,6}\s|>|[-*+]\s)/m.test(meaning))
      return [];
    const token=new RegExp("(?:^|[;；\\n])[ \\t]*(?:("+vocabularyPOS+")(?=[ \\t]|\\p{Script=Han})|(网络释义|網絡釋義|網路釋義)[ \\t]*[:：])[ \\t]*","giu");
    const groups=[];
    let label=firstPOS,network=false,start=0;
    function append(end){
      const text=meaning.slice(start,end).trim();
      if(text)groups.push({label,network,text});
      return !!text;
    }
    for(const match of meaning.matchAll(token)){
      if(!meaning.slice(match.index+match[0].length).trim())break;
      if(match.index===0||append(match.index)){
        label=match[1]?.toLowerCase()??"";
        network=!!match[2];
        start=match.index+match[0].length;
        if(network)break;
      }
    }
    append(meaning.length);
    return groups.some(group=>group.label||group.network)?groups:[];
  }

  function extractYoudaoForms(meaning) {
    if(/^ {0,3}(?:```|~~~)/m.test(meaning))return {meaning,forms:""};
    const brackets=/(?:\[([^\[\]\n]{1,512})\]|［([^［］\n]{1,512})］|【([^【】\n]{1,512})】)(?=[ \t]*(?:$|(?:网络释义|網絡釋義|網路釋義)\s*[:：]))/gmu;
    const field=/(第三人称单数|第三人稱單數|现在分词|現在分詞|过去分词|過去分詞|过去式|過去式|比较级|比較級|最高级|最高級|复数|複數|动名词|動名詞|原形)[ \t]*(?:[:：][ \t]*)?(?=\p{Script=Latin})/gu;
    const forms=[];
    const cleaned=meaning.replace(brackets,(block,basic,full,wide)=>{
      const text=(basic??full??wide).trim();
      const fields=[...text.matchAll(field)];
      if(!fields.length||fields[0].index!==0)return block;
      const items=fields.map((match,index)=>{
        const value=text.slice(match.index+match[0].length,fields[index+1]?.index??text.length)
          .trim().replace(/[,，;；、]+$/u,"").trim();
        if(!/^[\p{Script=Latin}\p{M}][\p{Script=Latin}\p{M}\s'’‐‑\-/,，;；、]*$/u.test(value))return;
        return "- "+match[1]+"："+value;
      });
      if(items.some(item=>!item))return block;
      forms.push(...items);
      return "\n";
    });
    return forms.length?{meaning:cleaned.trim(),forms:[...new Set(forms)].join("\n")}:{meaning,forms:""};
  }

  function vocabularyReadingContent(word, text4, omitFormsHeading = false) {
    const definition2 = vocabularyDefinitionHeader(word, text4);
    const lines = wbReadSections(definition2.meaning,omitFormsHeading);
    const result={metadata:definition2.metadata};
    for(const key of ["meaning","additional","forms"])result[key]=lines[key].join("\n").trim();
    return wbFormatSections(result,definition2);
  }
function wbSectionHeading(row){
  const hashes=/^(#{1,6})\s+(.+)$/.exec(row);
  const strong=hashes?null:/^ {0,3}(\*\*|__)(.+)\1[:：]?\s*$/.exec(row);
  if(!hashes&&!strong)return null;
  const title=(hashes||strong)[2].replace(/#+$/,"").replace(/[_*\x60]/g,"")
    .trim().replace(/[:：]$/,"").trim().toLocaleLowerCase();
  return {level:hashes?hashes[1].length:0,kind:dictionarySection(title)};
}
// Delimit syntax before assigning paragraphs. Literal code never moves between sections.
function* wbDictionaryBlocks(text){
  const rows=text.split("\n");
  const fence=line=>/^ {0,3}([~]{3,}|\x60{3,})/.exec(line)?.[1];
  for(let cursor=0;cursor<rows.length;){
    const first=cursor, row=rows[cursor++];
    const marker=fence(row);
    if(marker){
      while(cursor<rows.length){
        const next=rows[cursor++].trimEnd();
        const closing=fence(next);
        if(closing?.startsWith(marker)&&next.trimStart()===closing)break;
      }
      yield {lines:rows.slice(first,cursor),literal:true};
      continue;
    }
    const heading=wbSectionHeading(row);
    if(row.trim()&&(!heading||isMorphologyField(row))){
      while(cursor<rows.length){
        const next=rows[cursor];
        if(fence(next)||wbSectionHeading(next))break;
        cursor++;
        if(!next.trim())break;
      }
    }
    yield {lines:rows.slice(first,cursor),heading};
  }
}
function wbReadSections(body,hideForms){
  const output={meaning:[],forms:[],additional:[],examples:[]};
  let destination=output.meaning,level=0;
  for(const {lines,heading,literal} of wbDictionaryBlocks(body)){
    if(heading?.kind){
      while(destination.length&&/^(?:([-_*])\1{2,})?$/.test(destination.at(-1).trim()))destination.pop();
      level=heading.level||3;
      destination=output[heading.kind];
      if(hideForms&&destination===output.forms)continue;
    }else if(heading?.level&&heading.level<=level){
      destination=output.meaning;
    }
    const boundary=literal||destination===output.forms?-1:lines.findIndex(isMorphologyField);
    for(let i=0;i<lines.length;i++){
      if(i===boundary&&output.forms.at(-1)?.trim())output.forms.push("");
      const target=boundary<0||i<boundary?destination:output.forms;
      target.push(lines[i]);
    }
  }
  return output;
}
  function wbFormatSections(result,definition2){
    const primaryForms=extractYoudaoForms(result.meaning);
    const extraForms=extractYoudaoForms(result.additional);
    result.meaning=primaryForms.meaning;
    result.additional=extraForms.meaning;
    const extractedForms=primaryForms.forms===extraForms.forms?primaryForms.forms:[primaryForms.forms,extraForms.forms].filter(Boolean).join("\n");
    if(extractedForms)result.forms=[result.forms,extractedForms].filter(Boolean).join("\n\n");
    const firstBreak=result.meaning.indexOf("\n");
    if(firstBreak>3&&result.meaning.startsWith("## ")){
      const following=result.meaning.slice(firstBreak+1);
      if(/^[ \t]*\n/.test(following)){
        const detail=following.slice(following.indexOf("\n")+1);
        result.additional=detail+(result.additional?"\n\n"+result.additional:"");
        result.meaning=result.meaning.slice(0,firstBreak);
      }
    }
    if(!result.meaning)[result.meaning,result.additional]=[result.additional,""];
    result.groups=groupVocabularyMeaning(result.meaning,definition2.partOfSpeech);
    const parts=[definition2.partOfSpeech,...result.groups.map(group=>group.label)].filter(Boolean);
    result.partOfSpeech=[...new Set(parts)].join(" · ");
    if(result.partOfSpeech&&result.partOfSpeech!==definition2.partOfSpeech)
      result.metadata=[definition2.pronunciation,result.partOfSpeech].filter(Boolean).join(" ");
    return result;
  }

  function vocabularyEntryReading(entry,meaning=entry.meaning) {
    const result=vocabularyReadingContent(entry.word,meaning,true);
    if(entry.edited&&(!result.partOfSpeech||!result.metadata||!result.forms)){
      const original=vocabularyReadingContent(entry.word,entry.sources.find(source=>source.meaning)?.meaning||"",true);
      if(!result.partOfSpeech&&original.partOfSpeech){
        result.partOfSpeech=original.partOfSpeech;
        result.metadata=result.metadata
          ? [result.metadata,result.partOfSpeech].join(" ")
          : original.metadata;
      }else result.metadata ||= original.metadata;
      result.forms ||= original.forms;
    }
    return result;
  }


  
