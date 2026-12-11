import {patternsFor,resolvePattern,PATTERN_NAMES} from './laying-patterns.js';
import {validQuad,validMask,inside,squareToQuad,inverse,project} from './photo-geometry.js';
import {makePlan} from './photo-paving.js';
import {lightField,overlay} from './photo-render.js';
const $=id=>document.getElementById(id),frame=$('frame'),view=$('photo'),ctx=view.getContext('2d');
const sources=new Map(),select=(el,options,value)=>{el.replaceChildren(...options.map(([id,name])=>new Option(name,id)));el.value=options.some(([k])=>k===value)?value:options[0][0];};
const show=(id,v)=>$(id).hidden=!v, text=(id,v)=>$(id).textContent=v;
let previewFacade='original',samplePhoto=false,catalogue,photo,light,quad=[],mask=null,draft=[],mode='quad',before=false,revision=0,photoRev=0,accepted=false,planCache=null,lastOutput=null,drag=null;
let readyResolve;const initialized=new Promise(resolve=>readyResolve=resolve);
function message(value='',error=false){text('status',value);$('status').classList.toggle('error',error);}
const pic=src=>new Promise((resolve,reject)=>{const i=new Image();i.onload=()=>resolve(i);i.onerror=reject;i.src=src;});
const clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n));
const dims=()=>['width','depth'].map((id,i)=>clamp($(id).valueAsNumber||[3,4][i],.5,16));
async function start(){
 const res=await fetch('./assets/photo-catalogue.json');if(!res.ok)throw Error();catalogue=await res.json();
 const q=new URLSearchParams(location.search);let saved={};try{saved=JSON.parse(localStorage.getItem('brikers-victorian-studio-v1'))||{};}catch{}
 previewFacade=q.get('facade')||saved.facadeColor||'original';
 for(const cat of catalogue.categories){const group=document.createElement('optgroup');group.label=cat.name;for(const id of cat.products)group.append(new Option(catalogue.items[id].name,id));$('model').append(group);}
 const candidate=q.get('product')||saved.product||'victorian';$('model').value=Object.hasOwn(catalogue.items,candidate)?candidate:'victorian';
 modelChanged(q.get('main')||saved.main||'grey',q.get('pattern')||saved.patterns?.[$('model').value]);readyResolve(true);
}
function modelChanged(color,pattern){
 const id=$('model').value,p=catalogue.items[id],colors=p.colors.map(k=>[k,catalogue.finishes[k].name]);
 const match=p.colors.find(k=>k===color)||p.colors.find(k=>catalogue.finishes[k].name===catalogue.finishes[color]?.name)||p.colors.find(k=>catalogue.finishes[k].name==='Pilka');
 select($('finish'),colors,match);select($('pattern'),patternsFor(id).map(k=>[k,PATTERN_NAMES[k]]),resolvePattern(id,pattern));$('pattern').disabled=patternsFor(id).length===1;text('dimensions',p.label);materialChanged();
}
function materialChanged(){
 const f=catalogue.finishes[$('finish').value];$('swatch').style.backgroundImage='url("./assets/photo-surfaces/'+f.texture+'")';
 $('back').href='./?'+new URLSearchParams({facade:previewFacade,product:$('model').value,main:$('finish').value,pattern:$('pattern').value});
 before=false;draw();
}
async function loadPhoto(url,sample=false){
 const rev=++photoRev;message('Atveriama nuotrauka…');try{
  const img=await pic(url);if(!img.naturalWidth||!img.naturalHeight)throw Error();
  const s=Math.min(1,1800/Math.max(img.naturalWidth,img.naturalHeight)),c=document.createElement('canvas');
  c.width=Math.max(2,Math.round(img.naturalWidth*s));c.height=Math.max(2,Math.round(img.naturalHeight*s));
  const g=c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height);g.drawImage(img,0,0,c.width,c.height);
  if(!(await initialized)||rev!==photoRev)return;
  samplePhoto=sample;photo=c;light=lightField(photo);quad=[];mask=null;draft=[];before=false;mode='quad';lastOutput=null;drag=null;
  $('width').value=sample?'1.8':'3';$('depth').value=sample?'1.2':'4';$('rotate').value=0;text('degrees','0°');planCache=null;
  const scale=Math.min(1,1100/Math.max(c.width,c.height));view.width=Math.round(c.width*scale);view.height=Math.round(c.height*scale);
  frame.style.setProperty('--ratio',c.width/c.height);show('empty',false);show('stage',true);show('stage-foot',true);
  text('view-title',sample?'Grindinio pavyzdys':'Jūsų kiemo nuotrauka');message();draw();
 }catch{if(rev===photoRev)message('Nepavyko atverti nuotraukos. Pabandykite JPG, PNG arba WebP failą.',true);}
}
for(const [button,input] of [['pick','file'],['shoot','camera'],['replace','file']])$(button).onclick=()=>$(input).click();
for(const id of ['file','camera'])$(id).onchange=async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;if(f.size>55*1024*1024){message('Nuotrauka per didelė. Pasirinkite mažesnį nei 55 MB failą.',true);return;}const u=URL.createObjectURL(f);try{await loadPhoto(u);}finally{URL.revokeObjectURL(u);}};
$('example').onclick=()=>loadPhoto('./assets/photo-example.webp',true);
$('model').onchange=()=>modelChanged($('finish').value,$('pattern').value);$('finish').onchange=materialChanged;$('pattern').onchange=materialChanged;
for(const id of ['width','depth'])$(id).onchange=()=>{const n=$(id).valueAsNumber;$(id).value=Number.isFinite(n)?clamp(n,.5,16):(id==='width'?3:4);draw();};
$('rotate').oninput=()=>{text('degrees',$('rotate').value+'°');draw();};
function sync(){
 const valid=validQuad(quad),mark=mode==='quad',cut=mode==='mask';
 show('compare',valid&&mode==='view');$('original').setAttribute('aria-pressed',String(before));$('result').setAttribute('aria-pressed',String(!before));
 show('undo',cut||mark&&quad.length<4);$('undo').disabled=!(cut?draft.length:quad.length);
 show('preset',mark&&quad.length<4);show('edit',mode==='view'||mark&&valid);text('edit',mark?'Baigti taisyti':'Taisyti kampus');
 show('mask',mode==='view');show('clear-mask',mode==='view'&&!!mask);show('finish-mask',cut);$('finish-mask').disabled=draft.length<3;show('cancel-mask',cut);$('download').disabled=!accepted||mode!=='view';
 const corners=['tolimąjį kairįjį','tolimąjį dešinįjį','artimąjį dešinįjį','artimąjį kairįjį'];
 text('instruction',cut?'Apibrėžkite dangą keturkampio viduje: paeiliui spauskite jos kraštus, tada užbaikite kontūrą.':mark?(valid?'Vilkite pažymėtus kampus iki dangos kraštų. Klaviatūroje naudokite rodykles.':'Pažymėkite '+corners[quad.length]+' dangos kampą ('+(quad.length+1)+' iš 4).'):before?'Pradinė nuotrauka. Paspauskite „Po“, kad matytumėte grindinį.':'Keiskite gaminį, spalvą ar raštą. Palyginimui paspauskite „Prieš“.');
 frame.classList.toggle('marking',cut||mark);guides();
}
function guides(){
 const svg=$('guides'),handles=$('handles');svg.replaceChildren();
 function line(pts,closed,fill,dash){
  if(pts.length<2)return;const l=document.createElementNS('http://www.w3.org/2000/svg',closed?'polygon':'polyline');
  l.setAttribute('points',pts.map(p=>p.map(v=>v*1000).join(',')).join(' '));l.setAttribute('stroke','#f6fff4');l.setAttribute('stroke-width','2');l.setAttribute('vector-effect','non-scaling-stroke');l.setAttribute('fill',fill);if(dash)l.setAttribute('stroke-dasharray','6 4');svg.append(l);
 }
 if(!photo||mode==='view'){handles.replaceChildren();return;}
 line(quad,quad.length===4,quad.length<4?'#415d4630':'none',true);if(mode==='mask')line(draft,draft.length>2,'#45693f40',false);
 const list=mode==='mask'?draft:quad;while(handles.children.length>list.length)handles.lastElementChild.remove();
 list.forEach(([x,y],i)=>{let b=handles.children[i];if(!b){b=document.createElement('button');b.type='button';b.className='handle';const v=document.createElement('span');v.textContent=i+1;b.append(v);b.dataset.i=i;b.setAttribute('aria-label','Taškas '+(i+1)+' – perkelti rodyklių klavišais');handles.append(b);}b.style.left=x*100+'%';b.style.top=y*100+'%';});
}
function draw(){
 const job=++revision;accepted=false;sync();if(!photo)return;
 if(before)ctx.drawImage(photo,0,0,view.width,view.height);
 if(!validQuad(quad)||mode==='mask'){ctx.drawImage(photo,0,0,view.width,view.height);accepted=!!lastOutput&&validQuad(quad);sync();return;}
 requestAnimationFrame(async()=>{
  if(job!==revision)return;
  try{
   const id=$('model').value,pat=$('pattern').value,f=catalogue.finishes[$('finish').value],size=dims(),a=+$('rotate').value;
   const key=[id,pat,f.texture,...size,a].join('/');
   if(planCache?.key!==key){
    if(!sources.has(f.texture)){
     if(sources.size>=5)sources.delete(sources.keys().next().value);
     sources.set(f.texture,pic('./assets/photo-surfaces/'+f.texture).catch(e=>{sources.delete(f.texture);throw e;}));
    }
    const image=await sources.get(f.texture);if(job!==revision)return;
    planCache={key,data:makePlan(id,catalogue.items[id],pat,f,image,...size,a)};
   }
   if(job!==revision)return;
   if(!before)overlay(view,photo,planCache.data,quad,mask,light);accepted=true;lastOutput=planCache;message();sync();
  }catch(e){if(job===revision){lastOutput=null;ctx.drawImage(photo,0,0,view.width,view.height);message('Nepavyko parodyti dangos. Pasirinkite kitą paviršių arba bandykite dar kartą.',true);sync();}console.warn(e);}
 });
}
function position(e){const b=frame.getBoundingClientRect();return [clamp((e.clientX-b.left)/b.width,0,1),clamp((e.clientY-b.top)/b.height,0,1)];}
function addPoint(p){
 message();
 if(mode==='quad'&&quad.length<4){if(quad.length===3&&!validQuad([...quad,p])){message('Kampai turi sudaryti nesusikertantį keturkampį. Patikslinkite paskutinį tašką.',true);return;}quad.push(p);if(quad.length===4)mode='view';}
 else if(mode==='mask'){if(!inside(quad,p)){message('Kontūro taškas turi būti pažymėto keturkampio viduje.',true);return;}if(draft.length>=48){message('Užbaikite jau pažymėtą kontūrą.');return;}draft.push(p);}else return;
 draw();
}
frame.addEventListener('click',e=>{if(e.target.closest('.handle'))return;addPoint(position(e));});
function replacePoint(i,p){const list=mode==='mask'?draft:quad;if(mode==='mask'&&!inside(quad,p))return false;const n=list.slice();n[i]=p;if(mode==='quad'&&n.length===4&&!validQuad(n))return false;if(mode==='quad'&&mask&&n.length===4){const old=inverse(squareToQuad(quad)),next=squareToQuad(n);mask=mask.map(pt=>project(next,...project(old,...pt)));}list[i]=p;return true;}
frame.addEventListener('pointerdown',e=>{const b=e.target.closest('.handle');if(!b)return;drag={id:e.pointerId,i:+b.dataset.i};b.setPointerCapture(e.pointerId);});
frame.addEventListener('pointermove',e=>{if(!drag||drag.id!==e.pointerId)return;if(replacePoint(drag.i,position(e)))guides();});
function release(e){if(!drag||drag.id!==e.pointerId)return;drag=null;draw();}
frame.addEventListener('pointerup',release);frame.addEventListener('pointercancel',release);
frame.addEventListener('keydown',e=>{const i=e.target.closest('.handle')?.dataset.i,d=({ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]})[e.key];if(i===undefined||!d)return;e.preventDefault();const p=(mode==='mask'?draft:quad)[i],n=e.shiftKey?.02:.003;replacePoint(+i,p.map((v,j)=>clamp(v+d[j]*n,0,1)));draw();requestAnimationFrame(()=>{const b=$('handles').children[i];if(b)b.focus({preventScroll:true});});});
$('preset').onclick=()=>{quad=samplePhoto?[[.12,.14],[.87,.14],[.87,.88],[.12,.88]]:[[.26,.4],[.72,.4],[.91,.87],[.085,.87]];mode='quad';before=false;draw();};
$('undo').onclick=()=>{(mode==='mask'?draft:quad).pop();draw();};
$('edit').onclick=()=>{mode=mode==='quad'?'view':'quad';before=false;draw();};
$('mask').onclick=()=>{draft=[];mode='mask';before=false;draw();};
$('clear-mask').onclick=()=>{mask=null;before=false;draw();};
$('cancel-mask').onclick=()=>{draft=[];mode='view';draw();};
$('finish-mask').onclick=()=>{if(!validMask(draft)){message('Kontūro kraštai negali kirstis. Atšaukite arba perkelkite tašką.',true);return;}mask=draft.slice();draft=[];mode='view';draw();};
$('original').onclick=()=>{before=true;draw();};$('result').onclick=()=>{before=false;draw();};
$('download').onclick=()=>{if(!accepted||!lastOutput||mode!=='view')return;
 const c=document.createElement('canvas');c.width=photo.width;c.height=photo.height;overlay(c,photo,lastOutput.data,quad,mask,light);
 const name=catalogue.items[$('model').value].name.replace(/[^a-z0-9]+/gi,'-');
 c.toBlob(blob=>{if(!blob){message('Nepavyko išsaugoti vaizdo.',true);return;}
 const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='Brikers-'+name+'-mano-kiemas.jpg';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);},'image/jpeg',.93);};
start().catch(()=>{readyResolve(false);message('Nepavyko įkelti katalogo. Atnaujinkite puslapį ir bandykite dar kartą.',true);});
