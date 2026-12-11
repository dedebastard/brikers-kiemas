const TITLES={house:'Namo spalva',paving:'Gaminys ir klojimo raštas',colors:'Spalvos ir paviršiai',kerbs:'Bortai'};

export function installMobileControls(doc,onChoose) {
  const panel=doc.getElementById('config-panel');
  const title=doc.getElementById('mobile-panel-title');
  const done=doc.getElementById('mobile-panel-done');
  const model=doc.getElementById('mobile-selection-model');
  const colour=doc.getElementById('mobile-selection-color');
  const buttons=[...doc.querySelectorAll('.mobile-choices [data-mobile-pane]')];
  const narrow=doc.defaultView.matchMedia('(max-width:820px), (max-width:980px) and (max-height:500px) and (pointer:coarse)');
  let active=null,opener=null;

  function reflect(){
    buttons.forEach(button=>button.setAttribute('aria-expanded',String(button.dataset.mobilePane===active)));
    if(active)panel.dataset.activePane=active;
    else delete panel.dataset.activePane;
  }

  function close(returnFocus=true){
    if(!active)return;
    active=null;
    reflect();
    if(returnFocus&&narrow.matches)opener?.focus({preventScroll:true});
    opener=null;
  }

  function open(section,{trigger=null,focus=true}={}){
    if(!narrow.matches||doc.fullscreenElement||!Object.hasOwn(TITLES,section))return false;
    const changed=active!==section;
    active=section;
    opener=trigger||buttons.find(button=>button.dataset.mobilePane===section);
    title.textContent=TITLES[section];
    reflect();
    if(changed){
      panel.scrollTop=0;
      onChoose(section);
    }
    if(focus)title.focus({preventScroll:true});
    panel.scrollIntoView({block:'end',behavior:'instant'});
    return true;
  }

  buttons.forEach(button=>button.addEventListener('click',()=>{
    const section=button.dataset.mobilePane;
    if(section===active)close();
    else open(section,{trigger:button});
  }));
  done.addEventListener('click',()=>close());
  doc.addEventListener('keydown',event=>{
    if(event.key==='Escape'&&active&&narrow.matches&&!doc.fullscreenElement){
      event.preventDefault();
      close();
    }
  });
  narrow.addEventListener('change',event=>{if(!event.matches)close(false);});

  return {
    get active(){return active;},
    get compact(){return narrow.matches;},
    open,
    setSummary(name,label){
      model.textContent=name;
      colour.textContent=label;
    }
  };
}
