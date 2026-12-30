// Convert Markdown tokens directly into DOM nodes. Never attach remote media.
const wbMarkdown = new MarkdownItCallable({breaks:true,html:false,linkify:false});
Object.assign(wbMarkdown.renderer.rules, {
  link_open: () => "", link_close: () => "",
  image: (list,i) => wbMarkdown.utils.escapeHtml(list[i].content)
});
function dictionaryMarkdownHTML(value) { return wbMarkdown.render(value); }
function dictionaryMarkdownPreview(value,full=false) {
  const stream = wbMarkdown.parse(value,{});
  const title = stream.findIndex(t => t.tag==="h2" && t.nesting===1);
  const parts = [];
  function collect(tokens) {
    for (const t of tokens) {
      if (t.children) collect(t.children);
      else parts.push(t.content || " ");
    }
  }
  collect(full||title<0 ? stream : stream.slice(title+1,title+2));
  return parts.join("").trim().replace(/\s+/g," ");
}
const wbMarkdownCache = new WeakMap();
function renderDictionaryMarkdown(target, value) {
  if (target.childNodes.length && wbMarkdownCache.get(target)===value) return;
  const doc=target.ownerDocument, tree=doc.createDocumentFragment();
  const make=tag=>createHTMLElement(doc,tag);
  const stack=[tree];
  const supported=new Set("p h1 h2 h3 h4 h5 h6 ul ol li pre code em strong s hr blockquote table thead tbody tr td th".split(" "));
  function walk(tokens) {
    for (const token of tokens) {
      const at=stack.at(-1);
      if (token.hidden) continue;
      switch (token.type) {
        case "inline": walk(token.children); break;
        case "softbreak": case "hardbreak": at.append(make("br")); break;
        case "image": case "text": at.append(doc.createTextNode(token.content)); break;
        case "code_inline": case "fence": case "code_block": {
          const code=make("code");
          code.textContent=token.content;
          if (token.type==="code_inline") at.append(code);
          else { const pre=make("pre"); pre.append(code); at.append(pre); }
          break;
        }
        default:
          if (!supported.has(token.tag)) continue;
          if (token.nesting<0) { stack.pop(); continue; }
          const child=make(token.tag);
          if (token.tag==="ol" && token.attrGet("start")) child.start=Number(token.attrGet("start"));
          at.append(child);
          if (token.nesting) stack.push(child);
      }
    }
  }
  walk(wbMarkdown.parse(value,{}));
  target.classList.add("zvb-dictionary-markdown");
  for(const heading of tree.querySelectorAll?.("h1,h2")||[]){
    const source=heading.nextElementSibling;
    if(heading.textContent==="AI 补全"&&source?.localName==="p"&&source.textContent.startsWith("来自 ")){
      // Keep preview-build headings consistent without rewriting editable notes.
      if(heading.localName==="h1"&&/ · \d{4}-\d{2}-\d{2}$/.test(source.textContent)){
        const title=make("h2");
        title.textContent=heading.textContent;
        heading.replaceWith(title);
      }
      source.classList.add("zvb-ai-source");
    }
  }
  target.replaceChildren(tree);
  wbMarkdownCache.set(target,value);
}
let wbDefinitionIndex=0;
function renderDictionaryResponse(box, value, opts) {
  const build=tag=>createHTMLElement(box.ownerDocument,tag);
  const body=build("div");
  body.id="wb-definition-"+(++wbDefinitionIndex);
  box.classList.add("zvb-dictionary-response");
  renderDictionaryMarkdown(body,value);
  box.replaceChildren(body);
  const large=value.trim().length>700 || (value.match(/^.*\S.*$/gm)?.length||0)>14;
  box.dataset.collapsed=String(large && !opts.expanded);
  if (!large || opts.streaming) return;
  const control=build("button");
  control.type="button";
  control.className="zvb-dictionary-toggle";
  control.setAttribute("aria-controls",body.id);
  function display(open) {
    control.textContent=open ? opts.collapse : opts.expand;
    control.setAttribute("aria-expanded",String(open));
    box.dataset.collapsed=String(!open);
  }
  control.onclick=()=>{
    const open=box.dataset.collapsed==="true";
    display(open);
    opts.onToggle?.(open);
  };
  display(Boolean(opts.expanded));
  box.append(control);
}
