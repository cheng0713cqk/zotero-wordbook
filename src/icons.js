function icon(doc,name){
  function create(tag,attrs){
    const element=doc.createElementNS("http://www.w3.org/2000/svg",tag);
    for(const attr in attrs)element.setAttribute(attr,String(attrs[attr]));
    return element;
  }
  const root=create("svg",{
    "aria-hidden":true,focusable:false,fill:"none",stroke:"currentColor",
    "stroke-linejoin":"round","stroke-linecap":"round","stroke-width":2,
    viewBox:"0 0 24 24"
  });
  root.classList.add("lucide","zvb-st-icon-"+name);
  for(const part of wbGlyphs[name]||wbGlyphs.alert)root.append(create(...part));
  return root;
}
