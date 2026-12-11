import {PRODUCTS} from './products.js';

const eko=['garden200Modern','ekoGarden400'];
const mosaic=['scandinavianMosaic6Modern','komo8Modern','mitavaMosaic6Comfort'];
const industry=['polygon8Classic','tavr8Modern','tavr8Comfort','tavr8Classic','dekor300Tactile'];
const special=['victorian','bermuda8Classic','tetrisTModern','tetrisLModern'];
const grouped=new Set([...eko,...mosaic,...industry,...special]);
const byShape=shape=>Object.keys(PRODUCTS).filter(id=>!grouped.has(id)&&PRODUCTS[id].shape===shape);

export const PRODUCT_CATEGORIES=[
 {id:'eko',name:'EKO',icon:'eko',products:eko},
 {id:'square',name:'Kvadratas',icon:'square',products:byShape('square')},
 {id:'rectangle',name:'Stačiakampis',icon:'rectangle',products:byShape('rect')},
 {id:'mosaic',name:'Mozaika',icon:'mosaic',products:mosaic},
 {id:'industry',name:'Industry',icon:'tavr',products:industry},
 {id:'special',name:'Nestandartinės formos',icon:'bermuda',products:special},
];
const shortNames={garden200Modern:'EKO 200',ekoGarden400:'EKO 400'};
// Product photos are keyed by catalogue ID. A missing image uses a line drawing.
const PRODUCT_PHOTOS=new Set([
 'garden200Modern','ekoGarden400','nostal6Classic','nostal120Classic',
 'dekor150','dekor150Comfort','dekor160Classic','dekor200Modern',
 'dekor240Classic','dekor240Comfort','dekor300Modern','dekor300',
 'osaka600Modern','dekorBrikersModern','dekorDaileModern',
 'barons240Comfort','barons360Comfort','luna360',
 'scandinavianMosaic6Modern','mitavaMosaic6Comfort',
 'polo150','polo300','tile7','tile7PlusClassic',
 'urban6ModernModel','soho600Modern','prizma6Classic','prizma6Modern','prizma6Comfort',
 'komo8Modern','polygon8Classic','tavr8Classic','tavr8Comfort','tavr8Modern',
 'victorian','bermuda8Classic','tetrisTModern','tetrisLModern',
]);
const PHOTO_REFERENCE={polo300:'Polo 300+ Modern',tavr8Modern:'TAVR 10 Modern'};
const SVG_NS='http://www.w3.org/2000/svg';
const iconPath=icon=>'./assets/product-shapes/shape-'+icon+'.svg';
function productDimensions(product){
 return product.dimensionLabel??(product.shape==='triangle'
  ? 'Kraštinė '+product.dimensionsMm[0]+' mm · '+product.dimensionsMm[2]+' mm storis'
  : product.dimensionsMm.join(' × ')+' mm');
}

export function installProductPicker(doc,{selected,onSelect}){
 const picker=doc.getElementById('product-picker');
 const panel=doc.getElementById('config-panel');
 const categories=doc.getElementById('product-categories');
 const section=doc.getElementById('category-products');
 const title=doc.getElementById('category-products-title');
 const count=doc.getElementById('category-products-count');
 const list=doc.getElementById('product-options');
 // Optional browser mode: the card opens the catalogue in place of the other steps.
 const browseButton=doc.getElementById('product-browse');
 const closeButtons=['product-browse-close','product-browse-done'].map(id=>doc.getElementById(id)).filter(Boolean);
 let open=null,ready=false,cards=[],browsing=false;
 function element(tag,cls,content){
  const el=doc.createElement(tag);
  if(cls)el.className=cls;
  if(content)el.textContent=content;
  return el;
 }
 function image(src,cls){
  const img=element('img',cls);
  img.src=src;img.alt='';img.decoding='async';
  return img;
 }
 function categoryIcon(category){
  // The line drawing is used as a mask, so the icon takes the button's text colour.
  const icon=element('span','category-icon');
  icon.setAttribute('aria-hidden','true');
  icon.style?.setProperty('--icon',`url("${iconPath(category.icon)}")`);
  return icon;
 }
 function lineDrawing(product,category){
  if(!product.iconPath&&category.id==='mosaic')return image(iconPath(category.icon),'model-drawing');
  const svg=doc.createElementNS(SVG_NS,'svg'),path=doc.createElementNS(SVG_NS,'path');
  const scale=54/Math.max(product.width,product.depth),w=product.width*scale,h=product.depth*scale,x=(72-w)/2,y=(66-h)/2;
  const outline=product.iconPath??(product.shape==='hex'?'M18 5H54L70 33L54 61H18L2 33Z':`M${x} ${y}h${w}v${h}h-${w}Z`);
  svg.setAttribute('viewBox','0 0 72 66');svg.setAttribute('class','model-drawing');svg.setAttribute('aria-hidden','true');
  path.setAttribute('d',outline);path.setAttribute('vector-effect','non-scaling-stroke');svg.append(path);
  return svg;
 }
 function reflect(){
  for(const [category,button] of buttons){
   button.setAttribute('aria-expanded',String(category===open));
   button.classList.toggle('contains-selection',category.products.includes(selected));
  }
  for(const [id,button] of cards){
   button.disabled=!ready;
   button.setAttribute('aria-pressed',String(id===selected));
  }
 }
 function show(category){
  open=category;section.hidden=!category;cards=[];
  if(category){
   title.textContent=category.name;count.textContent=String(category.products.length);
   cards=category.products.map(id=>{
    const product=PRODUCTS[id],button=element('button','model-option'),thumb=element('span','model-thumb');
    const label=element('span','model-option-copy'),name=shortNames[id]??product.name,details=productDimensions(product);
    const check=element('span','model-option-check');
    button.type='button';button.dataset.product=id;button.title=name+' · '+details;
    if(PHOTO_REFERENCE[id])button.title+=' · Iliustracinė nuotrauka: '+PHOTO_REFERENCE[id];
    check.setAttribute('aria-hidden','true');thumb.setAttribute('aria-hidden','true');
    const fallback=()=>thumb.replaceChildren(lineDrawing(product,category));
    if(PRODUCT_PHOTOS.has(id)){
     const photo=image('./assets/product-thumbnails/'+id+'.webp','model-photo');
     photo.width=256;photo.height=144;
     photo.loading='lazy';photo.addEventListener('error',fallback,{once:true});thumb.append(photo);
    }else fallback();
    label.append(element('strong','',name),element('small','',product.summaryDimensions??details));
    button.append(thumb,label,check);
    button.addEventListener('click',()=>{if(ready)onSelect(id);});
    return [id,button];
   });
  }
  list.replaceChildren(...cards.map(([,button])=>button));
  list.scrollTop=0;reflect();
  // Reveal the first row below the category buttons in the short mobile panel.
  if(panel?.dataset.activePane==='paving'&&cards.length&&panel.getBoundingClientRect){
   const firstRowBottom=cards[0][1].getBoundingClientRect().bottom;
   const visibleBottom=panel.getBoundingClientRect().top+panel.clientHeight;
   const obscured=firstRowBottom-visibleBottom+8;
   if(obscured>0)panel.scrollTop+=obscured;
  }
 }
 const buttons=PRODUCT_CATEGORIES.map(category=>{
  const button=element('button','category-option');
  button.type='button';button.dataset.category=category.id;
  button.setAttribute('aria-controls','category-products');
  button.append(categoryIcon(category),element('span','category-name',category.name));
  // While browsing, one category always stays open.
  button.addEventListener('click',()=>show(open===category&&!browsing?null:category));
  return [category,button];
 });
 categories.replaceChildren(...buttons.map(([,button])=>button));
 function openBrowser(fromKeyboard=false){
  if(!browseButton||browsing)return;
  browsing=true;panel.dataset.browsing='true';browseButton.setAttribute('aria-expanded','true');
  const current=buttons.find(([category])=>category.products.includes(selected))??buttons[0];
  show(current[0]);
  if(panel.dataset.activePane)panel.scrollTop=0;
  const card=cards.find(([id])=>id===selected)?.[1];
  // Keyboard users land on the current product; a click only moves focus into the drawer.
  if(fromKeyboard)(card??current[1]).focus({preventScroll:true});
  else (doc.getElementById('product-picker-title')??current[1]).focus({preventScroll:true});
  card?.scrollIntoView?.({block:'nearest'});
 }
 function closeBrowser(returnFocus=true){
  if(!browsing)return;
  browsing=false;delete panel.dataset.browsing;browseButton.setAttribute('aria-expanded','false');
  show(null);
  if(returnFocus)browseButton.focus({preventScroll:true});
 }
 browseButton?.addEventListener('click',event=>browsing?closeBrowser():openBrowser(event.detail===0));
 closeButtons.forEach(button=>button.addEventListener('click',()=>closeBrowser()));
 picker.addEventListener('keydown',event=>{
  if(event.key!=='Escape'||!open)return;
  event.preventDefault();event.stopPropagation();
  if(browsing){closeBrowser();return;}
  const trigger=buttons.find(([category])=>category===open)[1];
  show(null);trigger.focus();
 });
 reflect();
 return {
  setProduct(id){selected=id;reflect();},
  enableSelection(){ready=true;reflect();},
  get browsing(){return browsing;},
  openBrowser,closeBrowser
 };
}
