
const dictionaryGroupsCSS = /*css:dictionaryGroupsCSS*/;

  function renderVocabularyGloss(node,definition,render){
    if(!definition.groups.length){
      render(node,definition.meaning);
      return;
    }
    const doc=node.ownerDocument;
    const groups=el(doc,"div","zvb-dictionary-senses");
    for(const group of definition.groups){
      const row=el(doc,"div","zvb-dictionary-sense");
      const label=group.network?tr("网络释义","Web definitions"):group.label;
      if(label)row.append(el(doc,"strong","zvb-dictionary-sense-label",label));
      else row.classList.add("zvb-sense-unlabelled");
      const body=el(doc,"div");
      renderDictionaryMarkdown(body,group.text);
      row.append(body);
      groups.append(row);
    }
    node.append(groups);
  }

  const wordStateStyles = /*css:wordStateStyles*/;

  function wordStateToggle(doc, entry, setMastered) {
    const mastered = Boolean(entry.mastered);
    const button = el(doc, "button", "zvb-word-state zvb-state-toggle", vt(mastered ? "mastered" : "learning"));
    button.type = "button";
    button.dataset.mastered = String(mastered);
    button.title = vt(mastered ? "undo-mastered" : "mark-mastered");
    button.addEventListener("click", async () => {
      button.disabled = true;
      try {
        await setMastered(!mastered);
      } finally {
        button.disabled = false;
      }
    });
    return button;
  }
