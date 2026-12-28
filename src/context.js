// PDF indices refer to glyphs. Snapshot offsets refer to UTF-16 text.
function normalizeFragments(input) {
  const byPage=new Map();
  for (const part of input) {
    const {pageIndex,from,to,chars}=part;
    if (!integer(pageIndex) || !integer(from) || !integer(to) || to<=from || chars?.length!==to-from) continue;
    if (!byPage.has(pageIndex)) byPage.set(pageIndex,[]);
    byPage.get(pageIndex).push(part);
  }
  const spans=[];
  for (const page of [...byPage.keys()].sort((x,y)=>x-y)) {
    let active;
    for (const piece of byPage.get(page).sort((x,y)=>x.from-y.from)) {
      if (!active || active.to<piece.from) {
        active={...piece,chars:[...piece.chars]};
        spans.push(active);
        continue;
      }
      for (let pos=active.to;pos<piece.to;pos++) active.chars.push(piece.chars[pos-piece.from]);
      if (active.to<piece.to) {
        for (const key of ["bottomRight","pageEnd","to"]) active[key]=piece[key];
      }
    }
  }
  return spans;
}
const isSnapshotSelection = parts => parts[0]?.kind!==undefined;
function wbGlyph(g) {
  if (g.ignorable) return "";
  return g.c + ((g.lineBreakAfter||g.spaceAfter||g.paragraphBreakAfter)?" ":"");
}
function fragmentText(part) { return part.chars.map(wbGlyph).join("").trim(); }
function selectionText(parts) {
  if (isSnapshotSelection(parts)) return parts[0].text;
  const spans=normalizeFragments(parts);
  const rank=span=>parts.findIndex(p=>p.pageIndex===span.pageIndex && span.from<=p.from && p.to<=span.to);
  spans.sort((a,b)=>rank(a)-rank(b));
  return spans.map((span,i)=>{
    if (!i) return fragmentText(span);
    const prev=spans[i-1];
    const joined=prev.pageEnd && span.pageIndex===prev.pageIndex+1 && span.from===0;
    return (joined?" ":"\n\n")+fragmentText(span);
  }).join("");
}
function splitSentences(text) {
  const sentences=[];
  let start=0;
  const boundary=/\n{2,}|(?:[。！？]+|[.?!]+(?=[”’"')\]]*(?:\s|$)))[”’"')\]]*[ \t]*/gu;
  for (const hit of text.matchAll(boundary)) {
    const stop=hit.index+hit[0].length;
    const prefix=text.slice(start,stop);
    if (hit[0][0]===".") {
      const abbreviated=/\b(?:Fig|Figs|Eq|Eqs|Ref|Refs|Dr|Prof|Mr|Mrs|vs|No|Sec|approx|ca|cf|Ch|Vol|pp|Dept|Univ|Tab|Tabs|et al|e\.g|i\.e)\.$/i;
      if (stop<text.length && (abbreviated.test(prefix.trimEnd()) || /\b[A-Z]\.$/.test(prefix.trimEnd()))) continue;
    }
    if (!hit[0].startsWith("\n") && (prefix.match(/[([]/g)?.length||0)>(prefix.match(/[)\]]/g)?.length||0)) continue;
    sentences.push(prefix);
    start=stop;
  }
  if (start<text.length) sentences.push(text.slice(start));
  return sentences;
}
function expandOffsets(chars,from,to,paragraph) {
  from=Math.min(chars.length,Math.max(0,from));
  to=Math.min(chars.length,Math.max(from,to));
  if (from===to) return {from,to};
  const pieces=[],owners=[];
  for (let i=0;i<chars.length;i++) {
    const glyph=chars[i], next=chars[i+1];
    let str=wbGlyph(glyph);
    if (glyph.paragraphBreakAfter && next) {
      const a=glyph.rect, b=next.rect;
      const wrapsColumn=a && b && b[1]>a[3] && b[0]>a[0] && !/[.。!?]$/.test(str.trim());
      if (!wrapsColumn) str+="\n\n";
    }
    pieces.push(str);
    for (let j=0;j<str.length;j++) owners.push(i);
  }
  const text=pieces.join("");
  const spans=paragraph ? text.split(/(?<=\n\n)/) : splitSentences(text);
  let offset=0, left=from, right=to;
  for (const segment of spans) {
    const first=offset+segment.search(/\S/);
    offset+=segment.length;
    if (!segment.trim()) continue;
    const last=offset-(segment.length-segment.trimEnd().length)-1;
    if (owners[first]<to && owners[last]>=from) {
      left=Math.min(left,owners[first]);
      right=Math.max(right,owners[last]+1);
    }
  }
  return {from:left,to:right};
}
