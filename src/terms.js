// Segment with Unicode word boundaries. Source offsets are UTF-16 indices.
let wbSegmenter;
function wbSegments(value){
  if(!Intl.Segmenter)return [];
  wbSegmenter??=new Intl.Segmenter(undefined,{granularity:"word"});
  return wbSegmenter.segment(value);
}
function dictionaryWord(value){
  let result;
  for(const {segment,isWordLike} of wbSegments(value.trim().normalize())){
    if(!isWordLike){
      if(/[^\s\p{P}]/u.test(segment))return;
    }else{
      if(result || !/\p{L}/u.test(segment))return;
      result=segment;
    }
  }
  return result;
}
function vocabularyTerm(value){
  const single=dictionaryWord(value);
  if(single)return {word:single,manualOnly:false};
  const word=value.normalize().trim().replace(/\s+/gu," ");
  if(word.length>80 || !/\p{L}/u.test(word) || /[^\p{L}\p{M}\p{N} '’‐‑-]/u.test(word))return;
  const count=Array.from(wbSegments(word)).filter(token=>token.isWordLike).length;
  if(count>=2 && count<=6)return {word,manualOnly:true};
}
function vocabularyHighlightForms(value){
  const forms=[value];
  if(/^[a-z]{3,}$/i.test(value)&&/[a-z]/.test(value)){
    const plural=/[^aeiou]y$/i.test(value)?value.slice(0,-1)+"ies":value+(/(ch|sh|[sxz])$/i.test(value)?"es":"s");
    forms.push(plural,value+"'s",value+"’s");
  }
  return forms;
}
function vocabularyTextMatches(text,words){
  if(!words.length)return [];
  const key=str=>wordKey(str.replace(/\s+/gu," "),"");
  const tokens=str=>Array.from(wbSegments(str)).filter(row=>row.isWordLike);
  const index=new Map();
  for(const word of words){
    const parts=tokens(word),size=parts.length;
    if(size<1||size>6)continue;
    for(const variant of size===1?vocabularyHighlightForms(word):[word]){
      const prefix=key(size===1?variant:parts[0].segment);
      if(!index.has(prefix))index.set(prefix,new Map());
      const bucket=index.get(prefix),name=key(variant);
      const previous=bucket.get(name);
      if(!previous || (variant===word && !previous.exact))bucket.set(name,{word,size,exact:variant===word});
    }
  }
  const stream=tokens(text),hits=[];
  for(let i=0;i<stream.length;i++){
    const bucket=index.get(key(stream[i].segment));
    if(!bucket)continue;
    const from=stream[i].index;
    for(let count=Math.min(6,stream.length-i);count>0;count--){
      const last=stream[i+count-1],to=last.index+last.segment.length;
      const slice=text.slice(from,to);
      const match=bucket.get(key(slice));
      if(match?.size!==count || /\n\s*\n/u.test(slice))continue;
      hits.push({word:match.word,from,to});
      i+=count-1;
      break;
    }
  }
  return hits;
}
function vocabularyMatches(chars,words){
  if(!words.length)return [];
  const owners=[],pieces=[];
  chars.forEach((glyph,i)=>{
    const piece=wbGlyph(glyph);
    pieces.push(piece);
    for(let n=0;n<piece.length;n++)owners.push(i);
  });
  return vocabularyTextMatches(pieces.join(""),words).map(hit=>({
    word:hit.word,from:owners[hit.from],to:owners[hit.to-1]+1
  }));
}
function snapshotPosition(selector){
  const offset=obj=>{
    if(obj?.type!=="TextPositionSelector"||obj.refinedBy!==undefined)return;
    const {type,start,end}=obj;
    if(integer(start)&&integer(end)&&end>start)return {type,start,end};
  };
  if(selector?.type!=="CssSelector")return offset(selector);
  const {value,type}=selector;
  if(!text3(value,8192)||!value.trim())return;
  if(selector.refinedBy===undefined)return {type,value};
  const refinedBy=offset(selector.refinedBy);
  if(refinedBy)return {type,value,refinedBy};
}
