export const FACADE_COLOURS=Object.freeze([
 {id:'original',name:'Pradinė',hex:'#d7d3c9'},
 {id:'#f0efe9',name:'Balta',hex:'#f0efe9'},
 {id:'#d9cbb5',name:'Smėlio',hex:'#d9cbb5'},
 {id:'#c6c8c7',name:'Šviesiai pilka',hex:'#c6c8c7'},
 {id:'#929592',name:'Pilka',hex:'#929592'},
 {id:'#424744',name:'Antracito',hex:'#424744'},
 {id:'#a5ad9d',name:'Šalavijų',hex:'#a5ad9d'},
 {id:'#b98773',name:'Molio',hex:'#b98773'},
]);
export function validFacadeColour(value){
 return typeof value==='string'&&/^#[0-9a-f]{6}$/i.test(value)?value.toLowerCase():'original';
}
export function facadeColourLabel(value){
 const colour=validFacadeColour(value);
 return FACADE_COLOURS.find(option=>option.id===colour)?.name??colour.toUpperCase();
}
export function createFacadePainter(root){
 // Read live materials: the daylight loader may replace them with clones later.
 return value=>{
  const colour=validFacadeColour(value),seen=new Set();
  root.traverse(object=>{
   if(!object.isMesh)return;
   for(const material of [object.material].flat()){
    if(!material.userData.facadePaint||seen.has(material))continue;
    seen.add(material);
    material.color.set(colour==='original'?'#'+material.userData.facadeOriginal:colour);
   }
  });
  return seen.size;
 };
}
export function installFacadeControls(doc,{value,onChange}){
 const grid=doc.getElementById('facade-colours'),custom=doc.getElementById('facade-custom');
 const label=doc.getElementById('facade-selection'),reset=doc.getElementById('facade-reset');
 let selected=validFacadeColour(value);
 const buttons=FACADE_COLOURS.map(option=>{
  const button=doc.createElement('button');button.type='button';button.className='facade-option';
  button.setAttribute('aria-label','Fasado spalva: '+option.name);
  const chip=doc.createElement('span');chip.className='facade-chip';chip.style.backgroundColor=option.hex;chip.setAttribute('aria-hidden','true');
  const name=doc.createElement('span');name.textContent=option.name;
  button.append(chip,name);button.addEventListener('click',()=>select(option.id));return button;
 });
 grid.replaceChildren(...buttons);
 function reflect(){
  buttons.forEach((button,i)=>button.setAttribute('aria-pressed',String(FACADE_COLOURS[i].id===selected)));
  custom.value=selected==='original'?FACADE_COLOURS[0].hex:selected;
  label.textContent=facadeColourLabel(selected);
  reset.disabled=selected==='original';
 }
 function select(value){selected=validFacadeColour(value);reflect();onChange(selected);}
 custom.disabled=false;custom.addEventListener('input',()=>select(custom.value));
 reset.addEventListener('click',()=>select('original'));reflect();
}
