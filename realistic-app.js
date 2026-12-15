import {upgradeArchitecture} from './architecture.js';
import {createMeadow,createGarden,createLawn,enableLawnGround} from './planting.js';
import {createGardenBeds} from './garden-beds.js';
import {createHouseLight} from './house-light.js';
import {createContactMap,applyGroundLighting} from './surface-light.js';
import {PreviewAO} from './preview-ao.js';
import {afternoonSky} from './afternoon-sky.js';
import {installSoftSunShadows,fitSunPenumbra,separateSunFromSky,dimInteriors,loadSkyBackdrop,BACKDROP_SCALE,createYardEnvironment,lightHouseFromYard,yardAlbedo} from './realistic-light.js';
import {LensPass,LENS} from './lens.js';
import {createSkyOcclusion} from './sky-occlusion.js';
import {makeMineralNormal,tuneRealHouse} from './realistic-geometry.js';
import { installMobileControls } from './mobile-controls.js';
import { installProductPicker, PRODUCT_CATEGORIES } from './product-picker.js';
import {createGarageDaylight, enableGarageDaylight, loadGarageDaylight} from './garage-daylight.js';
import {createGarageTufts} from './garage-grass.js';
import {enableStandardTone} from './standard-tone.js';
import {enableColourmixGrain, loadColourmixGrain} from './colourmix-grain.js';
import { scenePixelRatio, SCENE_QUALITY, fitHouseShadows } from './scene-quality.js';
import { loadTestHouse, makeTestHouseSand } from './test-house.js';
import { createPavingBuilder } from './paving-build-client.js';
import { IA_COLORS } from './ia-profile.js';
import { QUADRO, QUADRO_COLORS } from './quadro-profile.js';
import { makeQuadroData } from './quadro.js';
import { PRODUCTS } from './products.js';
import { COLOUR_GROUPS, colourGroupOf } from './colour-range.js';
import { makeFinishPicker } from './paving-colour-layout.js';
import { PATTERN_NAMES, patternsFor, resolvePattern } from './laying-patterns.js';
import * as THREE from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ContactAOPass, hdrSamples } from './contact-ao.js';
import { TACTILE_COLORS, TACTILE_PROFILE } from './tactile-profile.js';
import { createTactileRelief, enableTactileUV } from './tactile.js';
import { GARDEN_COLORS } from './garden-profile.js';
import { createGardenInstances, isGardenOpening } from './garden.js';
import { PAVING_JOINT_WIDTH, JOINT_FILL_COLOR, JOINT_FILL_LEVEL } from './paving-joints.js';
import { enableJointShade } from './joint-shade.js';
import { enablePlainStones, PLAIN_STONE_STRENGTH } from './plain-stone.js';
import { createStillFrame, STILL_OFFSETS, halton } from './still-frame.js';
import { BEAUTY, createBeautySky, createAccumulator, skyDirection } from './beauty-render.js';
import { installStudioServices } from './studio-services.js';

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];
const COLOUR_LAYOUT_NAMES={single:'Viena spalva',regular:'Tvarkingas raštas',mixed:'Laisvas mišinys'};
const MAX_PAVING_COLOURS=4;
const validColourLayout=value=>Object.hasOwn(COLOUR_LAYOUT_NAMES,value)?value:'single';
const state = { house:'test', product:'victorian', zone: 'main', main: 'grey', colourLayout:'single', extraColours:[], border: 'quadro-grey', kerb:'quadroLow', mode: 'yard', camera: 'perspective' };
const STORAGE_KEY = 'brikers-victorian-studio-realistic-v1';
const SUN_ANGULAR_RADIUS=.01; // radians, about twice the real sun: shadow edges soften with distance from what casts them
const rememberedPatterns=Object.create(null);
const COLOURMIX_IDS = {silver:'silver','komo-silver':'silver','dekor240-comfort-silver':'silver',moon:'moon','komo-moon':'moon','dekor240-comfort-moon':'moon','soho-moon':'moon','quadro-silver':'silver','quadro-moon':'moon',
 bronze:'bronze','dekor240-comfort-bronze':'bronze','tetris-bronze':'bronze','tetris-t-bronze':'bronze',
 mercury:'mercury','dekor240-comfort-mercury':'mercury','tetris-mercury':'mercury','tetris-t-mercury':'mercury',
 amber:'amber','mitava-amber':'amber','dekor240-comfort-amber':'amber'};
const COLOURMIX_SURFACES = Object.fromEntries(Object.entries({
 silver:'silver-photo-v2',moon:'moon-photo-v2',bronze:'shared-bronze',mercury:'shared-mercury-v2',amber:'shared-amber'
}).map(([key,stem])=>[key,{
 texture:stem+'-albedo.webp',normalFile:stem+'-normal.webp',swatchFile:stem+'-swatch.webp',atlas:true,lazy:true,
 ...((key==='silver'||key==='moon')?{grainFile:stem+'-grain.webp'}:{})
}]));
function colourmixKey(id){return Object.hasOwn(COLOURMIX_IDS,id)?COLOURMIX_IDS[id]:null;}
const VENERA_SURFACE = {id:'venera',name:'Venera',surface:'Colourmix',texture:'venera-albedo.webp',
 normalFile:'venera-normal.webp',swatchFile:'venera-swatch.webp',atlas:true,lazy:true};
function usesPhotoAtlas(id){return !!colourmixKey(id)||id===VENERA_SURFACE.id;}
function amberVariation(id){return colourmixKey(id)==='amber';}
function sharedColourmixRecord(c){const key=colourmixKey(c.id);return key?{...c,...COLOURMIX_SURFACES[key]}:c;}
// The five Colour and five Abrasive faces from the Dekor 240 Classic photos.
const STANDARD_FINISHES = Object.fromEntries(Object.entries({
 grey:'Pilka',black:'Juoda',brown:'Ruda',red:'Raudona',white:'Balta',
 'grey-abrasive':'Grey Abrasive','black-abrasive':'Black Abrasive','brown-abrasive':'Brown Abrasive',
 'red-abrasive':'Red Abrasive','white-abrasive':'White Abrasive'
}).map(([key,name])=>[key,{
 name,surface:key.endsWith('-abrasive')?'Abrasive':'Colour',
 texture:(key.endsWith('-abrasive')?'standard-dekor240-':'plain-photo-')+key+'.webp',
 swatchFile:(key.endsWith('-abrasive')?'dekor240-':'plain-photo-')+key+'-swatch.webp',
 physicalSizeM:[1728/3875,1152/3875],atlas:false,lazy:true
}]));
const STANDARD_FINISH_KEYS = Object.keys(STANDARD_FINISHES);
// Photo relief strength: slope per unit of photo brightness change between pixels.
const PHOTO_RELIEF={colour:1.2,abrasive:1.8};
function standardFinishKey(id){
 if(typeof id!=='string')return null;
 const key=id.replace(/^(dekor240-(?:comfort-)?|komo-|tetris-(?:t-)?|daile-|osaka-|brikers-|polygon-|mitava-|garden-|tactile-)/,'');
 return Object.hasOwn(STANDARD_FINISHES,key)?key:null;
}
const YELLOW_PHOTO={texture:'plain-photo-yellow.webp',swatchFile:'plain-photo-yellow-swatch.webp',physicalSizeM:[1728/3875,1152/3875],lazy:true};
function plainPhotoVariation(id){
 const key=standardFinishKey(id);
 return id==='tactile-yellow'||id==='yellow'||isRetro(id)||(!!key&&!key.endsWith('-abrasive'));
}
function standardColorId(product,key){return product.colors?.find(id=>standardFinishKey(id)===key)||key;}
function sharedStandardFinishRecord(c){const key=standardFinishKey(c.id);return key?{...c,...STANDARD_FINISHES[key]}:c;}
const MITAVA_COLORS = [{id:'mitava-amber',name:'Amber',surface:'Colourmix',onlyProduct:'mitavaMosaic6Comfort'},{id:'mitava-grey',name:'Pilka',surface:'Comfort',texture:'grey.webp',physicalSizeM:[.15,.10],swatch:'grey',onlyProduct:'mitavaMosaic6Comfort'},{id:'mitava-black',name:'Juoda',surface:'Comfort',texture:'garden-black.webp',physicalSizeM:[.15,.10],swatch:'garden-black',onlyProduct:'mitavaMosaic6Comfort'}].map(sharedStandardFinishRecord).map(sharedColourmixRecord);
const BLACK_PEARL_SURFACE = {"texture":"shared-signature-black-pearl.webp","swatchFile":"shared-signature-black-pearl-swatch.webp","physicalSizeM":[2.0166666202833343,1.016399720405377],"atlas":false};
function isBlackPearl(id){return typeof id==='string'&&id.endsWith('signature-black-pearl');}
function sharedBlackPearlRecord(c){return isBlackPearl(c.id)?{...c,...BLACK_PEARL_SURFACE}:c;}
const QUADRO8_COLORS = QUADRO.quadro8.colors.map(id=>{
 const key=colourmixKey(id);
 if(key)return {id,name:key==='silver'?'Silver':'Moon',surface:'Colourmix',lazy:true};
 if(isBlackPearl(id))return {id,name:'Signature Black Pearl',surface:'Signature',lazy:true};
 const source=IA_COLORS.find(c=>c.id===id.replace('quadro-signature-','ia-'));
 return {...source,id,sourceId:source.id,swatchFile:source.id+'-swatch.webp',lazy:true};
});
const TETRIS_COLORS = [
 {id:'tetris-mercury',name:'Mercury',surface:'Colourmix'},
 {id:'tetris-bronze',name:'Bronze',surface:'Colourmix'},
 {id:'tetris-grey',name:'Pilka',surface:'Colour',texture:'tetris-grey.png',atlas:true},
 {id:'tetris-black',name:'Juoda',surface:'Colour',texture:'tetris-black.png',atlas:true},
 {id:'tetris-brown-abrasive',name:'Brown Abrasive',surface:'Abrasive',texture:'tetris-brown-abrasive.png',atlas:true},
 {id:'tetris-black-abrasive',name:'Black Abrasive',surface:'Abrasive',texture:'tetris-black-abrasive.png',atlas:true},
 {id:'tetris-signature-black-pearl',name:'Black Pearl',surface:'Signature',texture:'tetris-signature-black-pearl.png',atlas:true}
].map(sharedBlackPearlRecord).map(sharedStandardFinishRecord).map(sharedColourmixRecord);
const TETRIS_T_COLORS = [
 {id:'tetris-t-grey',name:'Pilka',surface:'Colour'},
 {id:'tetris-t-black',name:'Juoda',surface:'Colour'},
 {id:'tetris-t-mercury',name:'Mercury',surface:'Colourmix'},
 {id:'tetris-t-bronze',name:'Bronze',surface:'Colourmix'},
 {id:'tetris-t-grey-abrasive',name:'Grey Abrasive',surface:'Abrasive'},
 {id:'tetris-t-black-abrasive',name:'Black Abrasive',surface:'Abrasive'},
 {id:'tetris-t-white-abrasive',name:'White Abrasive',surface:'Abrasive'},
 {id:'tetris-t-brown-abrasive',name:'Brown Abrasive',surface:'Abrasive'},
 {id:'tetris-t-signature-black-pearl',name:'Black Pearl',surface:'Signature'}
].map(c=>({...c,texture:c.id+'.webp',swatchFile:c.id+'-swatch.webp',atlas:true,lazy:true})).map(sharedBlackPearlRecord).map(sharedStandardFinishRecord).map(sharedColourmixRecord);
const POLYGON_COLORS = [{id:'polygon-grey',name:'Pilka',surface:'Colour',physicalSizeM:[.080,.065]},{id:'polygon-black',name:'Juoda',surface:'Colour',physicalSizeM:[40*3.224/1800,40*2.604/1454]}].map(c=>({...c,texture:c.id+'.webp',swatchFile:c.id+'-swatch.webp',lazy:true})).map(sharedStandardFinishRecord).map(sharedColourmixRecord);
const SOHO_COLORS = [{id:'soho-moon',name:'Moon',surface:'Colourmix',physicalSizeM:[.600,.200],texture:'soho-moon.webp',swatchFile:'soho-moon-swatch.webp',lazy:true}];
const OSAKA_COLORS = [{id:'osaka-grey',name:'Pilka',surface:'Colour',physicalSizeM:[.600,.300],texture:'osaka-grey.webp',swatchFile:'osaka-grey-swatch.webp',lazy:true}];
const BRIKERS_COLORS = [{id:'brikers-grey',name:'Pilka',surface:'Colour',physicalSizeM:[.750,.500],texture:'brikers-grey.webp',swatchFile:'brikers-grey-swatch.webp',lazy:true}];
const DAILE_COLORS = [
 {id:'daile-grey',name:'Pilka',surface:'Colour',physicalSizeM:[.723,.363]},
 {id:'daile-black',name:'Juoda',surface:'Colour',physicalSizeM:[.240,.160]},
 {id:'daile-white',name:'Balta',surface:'Colour',physicalSizeM:[.240,.160]},
 {id:'daile-signature-black-marble',name:'Black Marble',surface:'Signature',physicalSizeM:[.490,.210]},
 {id:'daile-signature-black-pearl',name:'Black Pearl',surface:'Signature',physicalSizeM:[.490,.210]},
 {id:'daile-signature-white-marble',name:'White Marble',surface:'Signature',physicalSizeM:[.490,.210]},
 {id:'daile-signature-white-pearl',name:'White Pearl',surface:'Signature',physicalSizeM:[.490,.210]}
].map(c=>({...c,texture:c.id+'.webp',swatchFile:c.id+'-swatch.webp',lazy:true})).map(sharedBlackPearlRecord).map(sharedStandardFinishRecord).map(sharedColourmixRecord);
const DEKOR240_COMFORT_COLORS = [
 {id:'dekor240-comfort-grey',name:'Pilka',surface:'Colour'},
 {id:'dekor240-comfort-black',name:'Juoda',surface:'Colour'},
 {id:'dekor240-comfort-brown',name:'Ruda',surface:'Colour'},
 {id:'dekor240-comfort-red',name:'Raudona',surface:'Colour'},
 {id:'dekor240-comfort-white',name:'Balta',surface:'Colour'},
 {id:'dekor240-comfort-silver',name:'Silver',surface:'Colourmix'},
 {id:'dekor240-comfort-moon',name:'Moon',surface:'Colourmix'},
 {id:'dekor240-comfort-amber',name:'Amber',surface:'Colourmix'},
 {id:'dekor240-comfort-bronze',name:'Bronze',surface:'Colourmix'},
 {id:'dekor240-comfort-mercury',name:'Mercury',surface:'Colourmix'}
].map(c=>({...c,texture:c.id+'.webp',swatchFile:c.id+'-swatch.webp',atlas:true,lazy:true})).map(sharedStandardFinishRecord).map(sharedColourmixRecord);
const DEKOR240_COLORS = STANDARD_FINISH_KEYS.map(key=>({id:'dekor240-'+key,...STANDARD_FINISHES[key]}));
const KOMO_COLORS = [
 {id:'komo-grey',name:'Pilka',surface:'Colour'},
 {id:'komo-black',name:'Juoda',surface:'Colour'},
 {id:'komo-white',name:'Balta',surface:'Colour'},
 {id:'komo-red',name:'Raudona',surface:'Colour'},
 {id:'komo-silver',name:'Silver',surface:'Colourmix'},
 {id:'komo-moon',name:'Moon',surface:'Colourmix'},
 {id:'komo-grey-abrasive',name:'Grey Abrasive',surface:'Abrasive'},
 {id:'komo-black-abrasive',name:'Black Abrasive',surface:'Abrasive'},
 {id:'komo-white-abrasive',name:'White Abrasive',surface:'Abrasive'},
 {id:'komo-brown-abrasive',name:'Brown Abrasive',surface:'Abrasive'},
 {id:'komo-signature-black-marble',name:'Black Marble',surface:'Signature'},
 {id:'komo-signature-black-pearl',name:'Black Pearl',surface:'Signature'},
 {id:'komo-signature-white-marble',name:'White Marble',surface:'Signature'},
 {id:'komo-signature-white-pearl',name:'White Pearl',surface:'Signature'}
].map(c=>({...c,texture:c.id+'.webp',swatchFile:c.id+'-swatch.webp',atlas:true,lazy:true})).map(sharedBlackPearlRecord).map(sharedStandardFinishRecord).map(sharedColourmixRecord);
// Shared colours of the Brikers colour lines that no older palette listed: Yellow
// (the plain yellow photo), the Colormix photo atlases under their own names, and
// the Signature pearl/marble photos from Dekor Daile for every product.
const SHARED_LINE_COLORS = [
 {id:'yellow',name:'Geltona',surface:'Colour',...YELLOW_PHOTO},
 {id:'amber',name:'Amber',surface:'Colourmix'},
 {id:'mercury',name:'Mercury',surface:'Colourmix'},
 {id:'bronze',name:'Bronze',surface:'Colourmix'},
 {id:'signature-white-pearl',name:'White Pearl',surface:'Signature',texture:'daile-signature-white-pearl.webp',swatchFile:'daile-signature-white-pearl-swatch.webp',physicalSizeM:[.490,.210],lazy:true},
 {id:'signature-black-marble',name:'Black Marble',surface:'Signature',texture:'daile-signature-black-marble.webp',swatchFile:'daile-signature-black-marble-swatch.webp',physicalSizeM:[.490,.210],lazy:true}
].map(sharedColourmixRecord);
// Retro: worn pavers with broken corners (Saul's photos, 2026-12-15). Choosing one also
// lays chipped, battered stones (retro-stone.js) for the products that have the line.
const RETRO_SIZES={'retro-grey':[0.5226,0.3484],'retro-red':[0.5226,0.3484],'retro-brown':[0.5254,0.3503],'retro-black':[0.5084,0.3389],'retro-mercury':[0.5088,0.3392]};
const RETRO_COLORS = [['grey','Retro Grey'],['red','Retro Red'],['brown','Retro Brown'],['black','Retro Black'],['mercury','Retro Mercury']]
 .map(([key,name])=>{const id='retro-'+key;return {id,name,surface:'Retro',texture:id+'.webp',swatchFile:id+'-swatch.webp',physicalSizeM:RETRO_SIZES[id],lazy:true};});
function isRetro(id){return typeof id==='string'&&id.startsWith('retro-');}
const colorIds = [VENERA_SURFACE.id,...SHARED_LINE_COLORS.map(c=>c.id),...RETRO_COLORS.map(c=>c.id),...POLYGON_COLORS.map(c=>c.id),...SOHO_COLORS.map(c=>c.id),...OSAKA_COLORS.map(c=>c.id),...BRIKERS_COLORS.map(c=>c.id),...DAILE_COLORS.map(c=>c.id),...DEKOR240_COMFORT_COLORS.map(c=>c.id),...DEKOR240_COLORS.map(c=>c.id),...KOMO_COLORS.map(c=>c.id),...TETRIS_T_COLORS.map(c=>c.id),...TETRIS_COLORS.map(c=>c.id),...MITAVA_COLORS.map(c=>c.id),...STANDARD_FINISH_KEYS,'silver','moon','signature-white-marble','signature-black-pearl','signature-quartz','barons-white-mix','tactile-yellow','tactile-white','tactile-black','garden-grey','garden-black','quadro-grey','quadro-black',...IA_COLORS.map(c=>c.id),...QUADRO8_COLORS.map(c=>c.id)];
// Keep old saved choices and shared links usable when a catalogue model retires.
const productRedirects={
  urban6:'urban6ModernModel',tile8:'tile7',tile8PlusClassic:'tile7PlusClassic',
  prizma5Classic:'prizma6Classic',prizma8Classic:'prizma6Classic',prizma8Comfort:'prizma6Comfort',
};
function availableProduct(id){
  if(Object.hasOwn(productRedirects,id))return productRedirects[id];
  return Object.hasOwn(PRODUCTS,id)?id:null;
}
try {
  const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || localStorage.getItem('brikers-victorian-studio-v1') || 'null');
  if (saved) {
    for(const [product,pattern] of Object.entries(saved.patterns||{})){
      const id=availableProduct(product);
      if(id&&typeof pattern==='string'&&(id===product||rememberedPatterns[id]===undefined))rememberedPatterns[id]=pattern;
    }
    for (const key of ['main','border']) if (colorIds.includes(saved[key])) state[key] = saved[key];
    state.colourLayout=validColourLayout(saved.colourLayout);
    if(Array.isArray(saved.extraColours))state.extraColours=saved.extraColours.filter(id=>colorIds.includes(id));
    if (QUADRO[saved.kerb]) state.kerb=saved.kerb;
    state.product=availableProduct(saved.product)??state.product;
  }
} catch { /* Storage is optional. */ }
const query = new URLSearchParams(location.search);
for (const key of ['main','border']) if (colorIds.includes(query.get(key))) state[key] = query.get(key);
state.product=availableProduct(query.get('product'))??state.product;
// Legacy house parameters are ignored: every link opens the current house.
if(QUADRO[query.get('kerb')])state.kerb=query.get('kerb');
if(query.has('main')||query.has('colourLayout')||query.has('extraColours')){
  state.colourLayout=validColourLayout(query.get('colourLayout'));
  state.extraColours=(query.get('extraColours')||'').split(',').filter(id=>colorIds.includes(id));
}
if(query.has('pattern'))rememberedPatterns[state.product]=query.get('pattern');
normalizeProductColors();

// The same chart colour under another product's id: komo-moon, soho-moon and moon are all Moon.
function lineColourKey(id){
  if(typeof id!=='string')return null;
  const mix=colourmixKey(id);if(mix)return 'colourmix-'+mix;
  if(id===VENERA_SURFACE.id)return 'colourmix-venera';
  const signature=id.match(/signature-(.+)$/);if(signature)return 'signature-'+signature[1];
  if(id==='tactile-yellow')return 'yellow';
  return standardFinishKey(id)||id;
}

function normalizeProductColors(){
  const product=PRODUCTS[state.product];
  if(product.colors&&!isPavingColorAllowed(state.main,product)){
    // Same colour, else the same hue in the Color line (Black Abrasive -> Black).
    const wanted=lineColourKey(state.main),hue=wanted?.replace(/-abrasive$/,'').replace(/^retro-/,'');
    const match=product.colors.find(id=>lineColourKey(id)===wanted)||product.colors.find(id=>lineColourKey(id)===hue);
    if(match)state.main=match;
  }
  if(amberVariation(state.main)){
    state.main=product.colors?.find(amberVariation)??state.main;
  }
  if(!standardFinishKey(state.main)){
    if(state.main==='soho-moon'&&state.product!=='soho600Modern')state.main='moon';
    if(state.product==='soho600Modern'&&['moon','komo-moon','dekor240-comfort-moon'].includes(state.main))state.main='soho-moon';
    if((state.product==='dekorDaileModern'||state.product==='dekorBrikersModern'||state.product==='osaka600Modern'||state.product==='soho600Modern')&&!product.colors.includes(state.main)){
      const plain=state.main.replace(/^(daile-|dekor240-(comfort-)?|komo-|tetris-(t-)?|mitava-|garden-)/,'');
      const candidate='daile-'+plain;
      if(product.colors.includes(candidate))state.main=candidate;
    }
    if(state.main.startsWith('daile-')&&!product.colors?.includes(state.main)){
      const plain=state.main.slice(6),prefix=state.product==='komo8Modern'?'komo-':state.product==='dekor240Classic'?'dekor240-':state.product==='dekor240Comfort'?'dekor240-comfort-':product.shape?.startsWith('tetris-')?(product.shape==='tetris-t'?'tetris-t-':'tetris-'):'';
      const candidate=prefix+plain;
      state.main=product.colors?.includes(candidate)?candidate:(colorIds.includes(plain)?plain:'grey');
    }
    if((state.product==='dekor240Classic'||state.product==='dekor240Comfort')&&!product.colors.includes(state.main)){
      const prefix=state.product==='dekor240Comfort'?'dekor240-comfort-':'dekor240-';
      const candidate=prefix+state.main.replace(/^(dekor240-(comfort-)?|komo-|tetris-(t-)?|mitava-|garden-)/,'');
      if(product.colors.includes(candidate))state.main=candidate;
    }
    if(state.main.startsWith('dekor240-')&&!product.colors?.includes(state.main)){
      const plain=state.main.replace(/^dekor240-(comfort-)?/,''),candidate=state.product==='komo8Modern'?'komo-'+plain:product.shape?.startsWith('tetris-')?(product.shape==='tetris-t'?'tetris-t-':'tetris-')+plain:plain;
      state.main=product.colors?.includes(candidate)?candidate:(colorIds.includes(plain)?plain:'grey');
    }
    if(state.product==='komo8Modern'&&!product.colors.includes(state.main)){
      const candidate='komo-'+state.main.replace(/^(komo-|tetris-(t-)?|mitava-|garden-)/,'');
      if(product.colors.includes(candidate))state.main=candidate;
    }
    if(state.main.startsWith('komo-')&&!product.colors?.includes(state.main)){
      const plain=state.main.slice(5);
      state.main=colorIds.includes(plain)?plain:'grey';
    }
    if(product.shape?.startsWith('tetris-')&&!product.colors.includes(state.main)){
      const candidate=(product.shape==='tetris-t'?'tetris-t-':'tetris-')+state.main.replace(/^tetris-(t-)?/,'');
      if(product.colors.includes(candidate))state.main=candidate;
    }
    if(state.main.startsWith('tetris-')&&!product.colors?.includes(state.main))state.main=state.main.endsWith('signature-black-pearl')?'signature-black-pearl':'grey';
    if(state.main.startsWith('mitava-')&&!product.colors?.includes(state.main))state.main='grey';
    if(state.product!=='barons240Comfort'&&state.main==='barons-white-mix')state.main='white-abrasive';
  }
  const standard=standardFinishKey(state.main);
  if(standard||!isPavingColorAllowed(state.main,product))state.main=standardColorId(product,standard||'grey');
  if(!isPavingColorAllowed(state.main,product)){
    const hue=lineColourKey(state.main)?.replace(/-abrasive$/,'').replace(/^retro-/,'');
    state.main=product.colors?.find(id=>lineColourKey(id)===hue)??product.colors?.[0]??'grey';
  }
  state.border=kerbColorFor(state.kerb,state.border);
  const remap=id=>{
    const standard=standardFinishKey(id);
    if(standard)return standardColorId(product,standard);
    if(isPavingColorAllowed(id,product))return id;
    const wanted=lineColourKey(id);
    return (product.colors||colorIds).find(candidate=>lineColourKey(candidate)===wanted&&isPavingColorAllowed(candidate,product));
  };
  state.extraColours=[...new Set(state.extraColours.map(remap))].filter(id=>id&&id!==state.main&&isPavingColorAllowed(id,product)).slice(0,MAX_PAVING_COLOURS-1);
}
function kerbColors(kerb=state.kerb){return QUADRO[kerb].colors||['quadro-grey','quadro-black'];}
function kerbColorFor(kerb,color){
  const allowed=kerbColors(kerb);
  return allowed.includes(color)?color:allowed.find(id=>id.endsWith(color.endsWith('-black')?'-black':'-grey'))||allowed[0];
}
function isPavingColorAllowed(id,product){if(id===VENERA_SURFACE.id)return product.venera===true;const standard=standardFinishKey(id);if(standard)return product.colors?product.colors.find(c=>standardFinishKey(c)===standard)===id:standardColorId(product,standard)===id;if(id.startsWith('quadro-')||id.startsWith('ia-'))return false;return product.colors?product.colors.includes(id):!id.startsWith('polygon-')&&!id.startsWith('soho-')&&!id.startsWith('osaka-')&&!id.startsWith('brikers-')&&!id.startsWith('daile-')&&!id.startsWith('dekor240-')&&!id.startsWith('komo-')&&!id.startsWith('tetris-')&&!id.startsWith('mitava-')&&!id.startsWith('tactile-')&&!id.startsWith('garden-')&&(id!=='barons-white-mix'||state.product==='barons240Comfort');}
function isColorAllowed(id,zone=state.zone){return zone==='border'?kerbColors().includes(id):isPavingColorAllowed(id,PRODUCTS[state.product]);}
function usesAtlas(id,productId=state.product){return usesPhotoAtlas(id)||(productId==='barons240Comfort'&&id==='barons-white-mix');}


let testHouse,realismNormal,meadow,contactMap;
let renderer, controls, camera, yardScene, catalogue, colorRecords;
let paving, border, productMaterial, mainMaterial, borderMaterial, toastTimer;
let animation, pointerStart, hovered = false, frameRequested = false;
let composer, ssaoPass, lensPass, concreteGrain, yardLight=null;
const skyOcclusion=createSkyOcclusion(),houseLight=createHouseLight();
let stillFrame=null, nextStillFrame=0, beautySky=null, beautyAccum=null, beauty=null;
const stillSize=new THREE.Vector2();
let pavingBuilder,pavingRevision=0,landscapeModel,shadowFraming,sceneReady=false,pavingLoading=false;
const textures = new Map();
const surfaceNormals = new Map();
const surfaceGrains = new Map();
const pendingTextureLoads=new Map();
const grainControls = new WeakMap();
const extraPavingMaterials=new Map();
let colourmixGrainTexture, colourmixGrainPending;
// Paving and kerbs are changed from separate steps, so a later kerb click must not cancel a paving change still loading.
const surfaceRequests={main:0,border:0};
let loadingSurfaces=0,surfaceIntentTimer;
let pavingColourQueue=Promise.resolve();
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const pickingPlane = new THREE.Plane(new THREE.Vector3(0,1,0),-.06);
const pickingPoint = new THREE.Vector3();
const view = $('#viewer');
const canvas = $('#scene');
const clock = new THREE.Clock();
let landscape, shadowLight, lawnGroundMaterial, lawnBlades, garageLight, garageTufts, mobileControls, productPicker, studioServices;

function toast(message) {
  $('#toast').textContent = message;
  $('#toast').classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('#toast').classList.remove('show'), 3200);
}

function persist() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify({house:state.house,product:state.product,kerb:state.kerb,main:state.main,border:state.border,colourLayout:state.colourLayout,extraColours:state.extraColours,patterns:rememberedPatterns})); } catch {}
  studioServices?.selectionChanged();
}

// The current choice with display names, for analytics, the cart and a page that embeds the studio.
function selectionSnapshot(){
  const product=PRODUCTS[state.product],kerb=kerbPresentation(state.kerb),pattern=currentPattern(),kerbColour=selectedRecord('border');
  const absolute=path=>new URL(path,location.href).href;
  const params=new URLSearchParams({product:state.product,main:state.main,border:state.border,kerb:state.kerb,pattern});
  if(state.colourLayout!=='single'){params.set('colourLayout',state.colourLayout);params.set('extraColours',state.extraColours.join(','));}
  return {
    product:{id:state.product,name:product.name,category:PRODUCT_CATEGORIES.find(category=>category.products.includes(state.product))?.name??'',dimensions:product.dimensionLabel||product.dimensionsMm.join(' × ')+' mm'},
    colours:selectedPavingIds().map(id=>{const record=colorRecords.find(c=>c.id===id);return {id,name:record.name,surface:product.tactile?'Taktilinis':record.surface,swatch:absolute(colorSwatch(id==='silver'?'silver-300':id))};}),
    colourLayout:{id:state.colourLayout,name:COLOUR_LAYOUT_NAMES[state.colourLayout]},
    pattern:{id:pattern,name:PATTERN_NAMES[pattern]},
    kerb:{id:state.kerb,name:kerb.name,dimensions:kerb.dimensionsMm.join(' × ')+' mm'},
    kerbColour:{id:state.border,name:kerbColour.name,surface:kerbColour.surface,swatch:absolute(colorSwatch(state.border))},
    link:`${location.origin}${location.pathname}?${params}`
  };
}

function makeColorRecords(data) {
  return [
    ...STANDARD_FINISH_KEYS.map(id=>({id,...STANDARD_FINISHES[id]})),
    ...data.colors.filter(c=>!standardFinishKey(c.id)),
    VENERA_SURFACE,...SHARED_LINE_COLORS,...RETRO_COLORS,...MITAVA_COLORS,...TETRIS_COLORS,...TETRIS_T_COLORS,...KOMO_COLORS,
    ...DEKOR240_COLORS,...DEKOR240_COMFORT_COLORS,...DAILE_COLORS,...BRIKERS_COLORS,...OSAKA_COLORS,...SOHO_COLORS,...POLYGON_COLORS,
    {id:'barons-white-mix',name:'White + White Abrasive',surface:'Mix',texture:'barons-white-mix-atlas.webp',atlas:true,onlyProduct:'barons240Comfort'},
    ...TACTILE_COLORS.map(c=>c.id==='tactile-yellow'?{...c,...YELLOW_PHOTO}:c),...GARDEN_COLORS,...QUADRO_COLORS,...IA_COLORS,...QUADRO8_COLORS
  ].map(sharedBlackPearlRecord).map(sharedStandardFinishRecord).map(sharedColourmixRecord).map(signatureName);
}

// The swatches stand in a "Signature" line, so the name itself drops the word: "White Marble".
function signatureName(c){
  if(c.surface!=='Signature'||!/^signature /i.test(c.name))return c;
  return {...c,name:c.name.replace(/^signature /i,'').replace(/(^|\s)\p{Ll}/gu,letter=>letter.toUpperCase())};
}

function selectedRecord(zone=state.zone) { return colorRecords.find(c => c.id === state[zone]); }
function selectedPavingIds(selection=state){return selection.colourLayout==='single'?[selection.main]:[selection.main,...selection.extraColours];}
function pavingColourNames(){return selectedPavingIds().map(id=>colorRecords.find(c=>c.id===id).name).join(' · ');}
function colorSwatch(id){if(id==='tactile-yellow')return './assets/'+YELLOW_PHOTO.swatchFile;if(id===VENERA_SURFACE.id)return './assets/'+VENERA_SURFACE.swatchFile;const key=colourmixKey(id==='silver-300'?'silver':id);if(key)return './assets/'+COLOURMIX_SURFACES[key].swatchFile;const standard=standardFinishKey(id);if(standard)return './assets/'+STANDARD_FINISHES[standard].swatchFile;if(isBlackPearl(id)||id==='urban-black-pearl')return './assets/'+BLACK_PEARL_SURFACE.swatchFile;const record=SHARED_LINE_COLORS.find(c=>c.id===id)||MITAVA_COLORS.find(c=>c.id===id&&c.swatchFile)||QUADRO8_COLORS.find(c=>c.id===id)||POLYGON_COLORS.find(c=>c.id===id)||SOHO_COLORS.find(c=>c.id===id)||OSAKA_COLORS.find(c=>c.id===id)||BRIKERS_COLORS.find(c=>c.id===id)||DAILE_COLORS.find(c=>c.id===id)||DEKOR240_COMFORT_COLORS.find(c=>c.id===id)||DEKOR240_COLORS.find(c=>c.id===id)||KOMO_COLORS.find(c=>c.id===id)||TETRIS_COLORS.find(c=>c.id===id)||TETRIS_T_COLORS.find(c=>c.id===id);return record?'./assets/'+(record.swatchFile||record.texture):'./assets/'+(MITAVA_COLORS.find(c=>c.id===id)?.swatch||id)+'-swatch.webp';}

function paletteFor(zone){
  const ids=zone==='border'?kerbColors():PRODUCTS[state.product].colors||colorIds;
  return ids.map(id=>colorRecords.find(c=>c.id===id)).filter(color=>color&&isColorAllowed(color.id,zone));
}

function swatchButton(zone,color){
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'color-button';
  button.dataset.color = color.id;
  button.dataset.zone = zone;
  button.title = color.name;
  button.setAttribute('aria-label', color.name);
  button.setAttribute('aria-pressed', 'false');
  const chip = document.createElement('span');
  chip.className = 'color-chip';
  chip.style.backgroundImage = `url("${colorSwatch(color.id)}")`;
  const label = document.createElement('span');
  label.className = 'color-name';
  label.textContent = color.name;
  button.append(chip,label);
  const preview=()=>previewStepValue(zone==='border'?'#kerb-colour-value':'#colour-value',color.name);
  button.addEventListener('pointerenter', () => {warmSurfaceOnIntent(color.id);preview();});
  button.addEventListener('pointerleave', () => {clearTimeout(surfaceIntentTimer);endPreview();});
  button.addEventListener('focus', () => {warmSurfaceOnIntent(color.id);preview();});
  button.addEventListener('blur', endPreview);
  button.addEventListener('click', () => pickColour(zone,color.id));
  return button;
}

// Paving and kerbs each have their own swatches, so both are visible at once. The
// swatches sit in the Brikers colour lines (Color, Abrasive, Colormix, Signature),
// one row per line with its name in front, as on the Brikers colour chart.
function buildPalette() {
  for(const [zone,container] of [['main',$('#color-grid')],['border',$('#kerb-color-grid')]]){
    const palette=paletteFor(zone),lines=[];
    for(const group of COLOUR_GROUPS){
      const colours=palette.filter(color=>colourGroupOf(color)===group.id);
      if(!colours.length)continue;
      const line=document.createElement('div');
      line.className='colour-line';line.dataset.line=group.id;
      line.setAttribute('role','group');
      const name=document.createElement('span');
      name.className='colour-line-name';name.textContent=group.name;
      name.id=zone+'-line-'+group.id;line.setAttribute('aria-labelledby',name.id);
      const swatches=document.createElement('div');
      swatches.className='colour-line-swatches';
      swatches.append(...colours.map(color=>swatchButton(zone,color)));
      line.append(name,swatches);lines.push(line);
    }
    container.replaceChildren(...lines);
  }
}

function pickColour(zone,id){
  state.zone=zone;
  return applyColor(id);
}

// Hovering a swatch or pattern shows its name where the current choice is written.
let previewedValue=null;
function previewStepValue(selector,text){
  endPreview();
  const target=$(selector);if(!target)return;
  previewedValue={target,html:target.innerHTML};
  target.textContent=text;target.classList.add('previewing');
}
function endPreview(){
  if(!previewedValue)return;
  const {target,html}=previewedValue;previewedValue=null;
  target.innerHTML=html;target.classList.remove('previewing');
}

// Nominal catalogue lengths are for display only; geometry uses QUADRO directly.
function kerbPresentation(id) {
  const model=QUADRO[id], [length,depth,height]=model.dimensionsMm;
  return {...model,name:id==='ia8'?'Kerbstone 8':model.name,dimensionsMm:[length===998?1000:length,depth,height]};
}

function currentPattern(){
  const choice=rememberedPatterns[state.product];
  return resolvePattern(state.product,choice);
}

function updatePatternPicker(){
  const picker=$('#pattern-grid'),ids=patternsFor(state.product),active=currentPattern();
  if(picker.dataset.product!==state.product){
    picker.replaceChildren(...ids.map(id=>{
      const button=document.createElement('button');
      button.type='button';button.className='pattern-button';
      button.dataset.pattern=id;button.disabled=ids.length<2;
      const chip=document.createElement('span');
      chip.className='pattern-chip';
      const image=document.createElement('img');
      image.src='./assets/laying-patterns/'+state.product+'-'+id+'.webp';
      image.alt='';image.width=252;image.height=168;image.decoding='async';
      const label=document.createElement('span');
      label.className='pattern-name';label.textContent=PATTERN_NAMES[id];
      button.title=PATTERN_NAMES[id];
      chip.append(image);button.append(chip,label);
      button.addEventListener('click',()=>selectPattern(id));
      button.addEventListener('pointerenter',()=>previewStepValue('#pattern-value',PATTERN_NAMES[id]));
      button.addEventListener('pointerleave',endPreview);
      return button;
    }));
    picker.dataset.product=state.product;
  }
  for(const button of picker.children){button.disabled=!sceneReady||ids.length<2;button.setAttribute('aria-pressed',String(button.dataset.pattern===active));}
  $('#pattern-note').hidden=ids.length>1;
  $('#current-pattern').textContent=PATTERN_NAMES[active];
  if(previewedValue?.target.id!=='pattern-value')$('#pattern-value').textContent=PATTERN_NAMES[active];
}

function selectPattern(id){
  if(!patternsFor(state.product).includes(id)||id===currentPattern())return;
  rememberedPatterns[state.product]=id;
  if(sceneReady)createPaving(false);
  updatePatternPicker();persist();
}

const EDGE_NOTES={modern:'„Modern“ – mikro nuožulna. ',comfort:'„Comfort“ – be nuožulnos. ',classic:'„Classic“ – ryški V formos nuožulna. '};
function surfaceLabel(product,color){
  if(product.tactile)return 'Taktilinis paviršius';
  if(color.surface==='Mix')return 'White / White Abrasive · 50/50';
  return COLOUR_GROUPS.find(group=>group.id===colourGroupOf(color)).name;
}

function updateUI() {
  endPreview();
  const kerb=kerbPresentation(state.kerb);
  const product=PRODUCTS[state.product];
  $('#kerb-select').value=state.kerb;
  productPicker?.setProduct(state.product);
  updatePatternPicker();
  $('#product-name').textContent=product.name;
  $('#product-dimensions').textContent=$('#product-dimensions').title=(product.dimensionLabel?product.dimensionLabel:product.shape==='triangle'?'Kraštinė 200 mm · aukštis 80 mm':product.dimensionsMm.join(' × ')+' mm');
  $('#product-category').textContent=PRODUCT_CATEGORIES.find(category=>category.products.includes(state.product))?.name??'';
  $('#panel-note').textContent=(product.domed?'Išgaubtas („bulkutės“) paviršius. ':'')+(product.permeable?'Betoninis gaminys su veja užpildytomis ertmėmis. ':product.tactile?'25 iškilūs taktiliniai taškai. ':'')+(EDGE_NOTES[product.edge]||'')+(product.approximateEdge?'Krašto profilio vizualizacija orientacinė. ':'')+'Naudojamos pateiktos „Brikers“ tekstūros.';
  const iconHeight=66*product.depth/product.width,iconY=(66-iconHeight)/2;
  const outline=product.iconPath?product.iconPath:product.shape==='rect'?`M3 ${iconY}H69V${iconY+iconHeight}H3Z`:product.shape==='square'?'M7 5H65V61H7Z':'M18 4h36l17 29-17 29H18L1 33Z';
  $('#product-fill').setAttribute('d',outline);$('#product-outline').setAttribute('d',outline);
  $('#product-relief').setAttribute('d',product.tactile?TACTILE_PROFILE.centres.map(([x,z])=>{const cx=36+x*190,cy=33+z*190,r=2.35;return `M${cx-r},${cy}a${r},${r} 0 1 0 ${r*2},0a${r},${r} 0 1 0 ${-r*2},0`;}).join(' '):'');
  const color = selectedRecord('main'),kerbColour=selectedRecord('border'),pavingColours=selectedPavingIds();
  $('#colour-layout-help').textContent=state.colourLayout==='single'?'Norėdami derinti spalvas, pasirinkite išdėstymą.':
    pavingColours.length===1?'Pasirinkite dar bent vieną spalvą.':
      'Pasirinkta '+pavingColours.length+' iš '+MAX_PAVING_COLOURS+'. Paspaudę pasirinktą spalvą, ją nuimsite.';
  for(const button of $$('[data-colour-layout]')){
    const active=button.dataset.colourLayout===state.colourLayout;
    button.classList.toggle('active',active);button.setAttribute('aria-pressed',String(active));
  }
  for (const button of $$('.color-button')) {
    const zone=button.dataset.zone;
    button.setAttribute('aria-pressed',String(zone==='main'?pavingColours.includes(button.dataset.color):button.dataset.color===state.border));
    const chip=button.dataset.color==='silver'?'silver-300':button.dataset.color;
    button.querySelector('.color-chip').style.backgroundImage=`url("${colorSwatch(chip)}")`;
  }
  for (const button of $$('[data-camera]')) {
    const active = state.mode === 'yard' && button.dataset.camera === state.camera;
    button.classList.toggle('active',active); button.setAttribute('aria-pressed',String(active));
    button.disabled = state.mode === 'product';
  }
  const mixed=pavingColours.length>1;
  $('#chosen-color').textContent = mixed?pavingColourNames():color.name;
  $('#chosen-finish').textContent = mixed?COLOUR_LAYOUT_NAMES[state.colourLayout]:surfaceLabel(product,color);
  $('#colour-value').title=$('#chosen-color').textContent+' · '+$('#chosen-finish').textContent;
  $('#kerb-colour-value').textContent=kerbColour.name;
  mobileControls?.setSummary(product.name,mixed?pavingColours.length+' spalvos':color.name);
  $('#hex-image').setAttribute('href',colorSwatch(color.id==='silver'?'silver-300':color.id));
  for (const zone of ['main','border']) {
    const record = selectedRecord(zone);
    const chip=record.id==='silver'?'silver-300':record.id;
    const swatch=$(`#${zone}-swatch`),ids=zone==='main'&&mixed?pavingColours:[chip];
    swatch.style.backgroundImage=ids.map(id=>`url("${colorSwatch(id)}")`).join(',');
    swatch.style.backgroundSize=ids.length===1?'':`${100/ids.length}% 100%`;
    swatch.style.backgroundPosition=ids.length===1?'':ids.map((_,i)=>`${100*i/(ids.length-1)}% center`).join(',');
    swatch.style.backgroundRepeat=ids.length===1?'':'no-repeat';
    const summary=$(`#${zone}-color-name`);
    summary.textContent = zone==='border'?kerb.name+' · '+record.name:mixed?pavingColours.length+' spalvos':record.name;
    summary.title=zone==='main'&&mixed?pavingColourNames():summary.textContent;
  }
  $('#interaction-hint').textContent = state.camera==='kerb'
    ? 'Pasirinkite borto modelį ir spalvą'
    : 'Spauskite dangą arba bortus';
  $('#paving-hotspot').hidden = state.mode === 'product';
}

function chooseZone(zone, announce=false) {
  if(state.zone!==zone){
    state.zone = zone;
    updateUI();
  }
  if (announce) {
    // Show where this surface is changed: leave the catalogue and point at the step.
    if(productPicker?.browsing)productPicker.closeBrowser(false);
    const step=$(zone==='border'?'#step-kerb':'#step-colour');
    step.classList.remove('flash');void step.offsetWidth;step.classList.add('flash');
    if(!mobileControls?.compact)step.scrollIntoView({block:'nearest',behavior:'smooth'});
  }
}

function applyColourmixGrain(material,id) {
  const key=colourmixKey(id),personalGrain=surfaceGrains.get(key);
  grainControls.get(material)?.(key?(personalGrain||colourmixGrainTexture||null):null,personalGrain?.72:1);
}

function setSurface(material, id) {
  const shaderInputs=[!!material.map,!!material.normalMap,!!material.bumpMap];
  const key=colourmixKey(id),standard=standardFinishKey(id);
  applyColourmixGrain(material,id);
  if(key&&!surfaceGrains.has(key)&&grainControls.has(material))prepareConcreteDetail();
  if(material.userData.garageGrainWeight)material.userData.garageGrainWeight.value=surfaceGrains.has(key)?.25:key?.59:1;
  if(material.userData.standardToneEnabled)material.userData.standardToneEnabled.value=standard?.endsWith('-abrasive')?1:0;
  material.userData.colourmixAtlasUniform ||= {value:0};material.userData.colourmixAtlasUniform.value=amberVariation(id)?2:usesPhotoAtlas(id)?1:0;
  if(material.userData.plainPhotoUniform)material.userData.plainPhotoUniform.value=plainPhotoVariation(id)?1:0;
  if(material.userData.plainStoneStrength)material.userData.plainStoneStrength.value=plainPhotoVariation(id)?PLAIN_STONE_STRENGTH:0;
  material.color.set('#ffffff');
  material.map = textures.get(key||standard||id);
  material.normalMap = surfaceNormals.get(key||id) || null;
  // In a paver photo the light grains are the exposed aggregate. The photo relief in
  // colourmix-grain.js turns them into relief from the colour sample itself; the low
  // sun picks them out up close and mip levels flatten them with distance. Marble and
  // pearl veins are colour, not relief. Photo atlases bring their own normal maps.
  // (three.js ignores a bumpMap next to a normal map, so no surface uses one.)
  const veined=id.includes('signature-')||id.startsWith('ia-')&&/marble|pearl/.test(id);
  const photoRelief=!!material.map&&!veined&&!material.normalMap;
  material.bumpMap=null;
  if(material.userData.photoRelief)material.userData.photoRelief.value=!photoRelief?0:id.includes('abrasive')?PHOTO_RELIEF.abrasive:PHOTO_RELIEF.colour;
  material.roughness = usesPhotoAtlas(id)?.95:veined ? .92 : id.includes('abrasive') ? .96 : .86;
  // The fine noise normal map only stands in where no photo relief is drawn.
  if(!material.normalMap&&realismNormal&&!photoRelief){material.normalMap=realismNormal;material.normalScale.set(.55,.55);}
  if(shaderInputs[0]!==!!material.map||shaderInputs[1]!==!!material.normalMap||shaderInputs[2]!==!!material.bumpMap)material.needsUpdate=true;
  if(material.normalMap!==realismNormal)material.normalScale.set(1.25,1.25);
  if(contactMap&&material!==productMaterial)applyGroundLighting(material,contactMap,true);
  if(material===mainMaterial)updateYardLight();
}

// The house sees the chosen paving below the horizon: lighter paving lights the walls more.
function updateYardLight(){
  if(!yardLight||!mainMaterial?.map?.image)return;
  const albedo=yardAlbedo(mainMaterial.map);
  if(yardLight.albedo&&Math.abs(albedo.r-yardLight.albedo.r)+Math.abs(albedo.g-yardLight.albedo.g)+Math.abs(albedo.b-yardLight.albedo.b)<.006)return;
  const previous=yardLight.texture;
  yardLight.albedo=albedo;
  yardLight.texture=createYardEnvironment(yardLight.source,{sun:yardLight.sun,sunElevation:yardLight.sunElevation,skyScale:yardScene.environmentIntensity,albedo});
  lightHouseFromYard(testHouse.root,yardScene,yardLight.texture);
  previous?.dispose();
  requestRender();
}

function prepareConcreteDetail(){
  if(colourmixGrainTexture||colourmixGrainPending)return;
  colourmixGrainPending=loadColourmixGrain(renderer.capabilities.getMaxAnisotropy()).then(texture=>{
    colourmixGrainTexture=texture;
    garageLight.grain.value=texture;
    updateGarageView();
    // Read the current choices: the user may have switched while loading.
    for(const [material,color] of [[mainMaterial,state.main],[borderMaterial,state.border],[productMaterial,state[state.zone]],...[...extraPavingMaterials].map(([id,material])=>[material,id])]){
      applyColourmixGrain(material,color);
    }
    requestRender();
  }).catch(error=>console.warn('Nepavyko įkelti papildomos betono tekstūros.',error))
    .finally(()=>{colourmixGrainPending=null;});
}

function createConcreteGrain() {
  const size=256,surface=document.createElement('canvas');surface.width=surface.height=size;
  const ctx=surface.getContext('2d'),image=ctx.createImageData(size,size);
  let seed=9127;
  for(let i=0;i<size*size;i++) {
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    const value=100+(seed/4294967296)*55;
    image.data[i*4]=image.data[i*4+1]=image.data[i*4+2]=value;image.data[i*4+3]=255;
  }
  ctx.putImageData(image,0,0);
  const texture=new THREE.CanvasTexture(surface);
  texture.wrapS=texture.wrapT=THREE.RepeatWrapping;
  texture.repeat.set(1/.022,1/.022);texture.anisotropy=8;
  return texture;
}

function loadColorTexture(id){
  if(textures.has(id))return Promise.resolve(textures.get(id));
  const key=colourmixKey(id),standard=standardFinishKey(id),canonical=key||standard||QUADRO8_COLORS.find(c=>c.id===id)?.sourceId;
  if(canonical&&canonical!==id)return loadColorTexture(canonical).then(tex=>{textures.set(id,tex);return tex;});
  if(isBlackPearl(id)&&id!=='signature-black-pearl')return loadColorTexture('signature-black-pearl').then(tex=>{textures.set(id,tex);return tex;});
  if(pendingTextureLoads.has(id))return pendingTextureLoads.get(id);
  const color=key?{id,...COLOURMIX_SURFACES[key]}:id===VENERA_SURFACE.id?VENERA_SURFACE:standard?{id,...STANDARD_FINISHES[standard]}:isBlackPearl(id)?{id,...BLACK_PEARL_SURFACE}:colorRecords.find(c=>c.id===id);
  if(!color)return Promise.reject(new Error('Nerastas paviršius.'));
  const pending=(async()=>{
    const loader=new THREE.TextureLoader();
    const anisotropy=renderer.capabilities.getMaxAnisotropy();
    const [tex,normal,grain]=await Promise.all([
      loader.loadAsync('./assets/'+color.texture),
      color.normalFile ? loader.loadAsync('./assets/'+color.normalFile) : null,
      color.grainFile ? loadColourmixGrain(anisotropy,color.grainFile) : null
    ]);
    tex.colorSpace=THREE.SRGBColorSpace;
    if(!color.atlas){tex.wrapS=tex.wrapT=THREE.MirroredRepeatWrapping;tex.repeat.set(1/color.physicalSizeM[0],1/color.physicalSizeM[1]);tex.offset.set(.5,.5);}
    tex.anisotropy=Math.min(16,renderer.capabilities.getMaxAnisotropy());
    if(normal){
      normal.colorSpace=THREE.NoColorSpace;
      normal.anisotropy=tex.anisotropy;
      surfaceNormals.set(id,normal);
    }
    if(grain)surfaceGrains.set(id,grain);
    textures.set(id,tex);return tex;
  })().finally(()=>pendingTextureLoads.delete(id));
  pendingTextureLoads.set(id,pending);return pending;
}

function canWarmSurfaces(){
  const connection=navigator.connection;
  return !connection?.saveData && !/2g/.test(connection?.effectiveType??'');
}

function warmSurfaceOnIntent(id){
  clearTimeout(surfaceIntentTimer);
  if(canWarmSurfaces())surfaceIntentTimer=setTimeout(()=>loadColorTexture(id).catch(()=>{}),90);
}

function warmCommonSurfaces(){
  if(!canWarmSurfaces())return;
  const limit=mobileControls.compact?2:5;
  const ids=['grey','black','white','brown','red','white-abrasive','grey-abrasive']
    .filter(id=>!textures.has(id)).slice(0,limit);
  const next=()=>{
    const id=ids.shift();
    if(!id)return;
    const run=()=>loadColorTexture(id).catch(()=>{}).finally(next);
    if('requestIdleCallback' in window)window.requestIdleCallback(run,{timeout:1800});
    else setTimeout(run,240);
  };
  next();
}

async function ensureSurfaceTexture(id){
  if(textures.has(colourmixKey(id)||standardFinishKey(id)||id))return;
  return showWhileLoading(loadColorTexture(id));
}

function reflectBusy(){
  const badge=$('#paving-busy');
  if(badge)badge.hidden=!sceneReady||(!pavingLoading&&!loadingSurfaces);
}

async function showWhileLoading(task){
  loadingSurfaces++;reflectBusy();
  try{return await task;}finally{loadingSurfaces--;reflectBusy();}
}

function selectColourLayout(value){
  const layout=validColourLayout(value);
  state.zone='main';
  if(layout===state.colourLayout){updateUI();return;}
  surfaceRequests.main++;
  state.colourLayout=layout;
  if(testHouse&&state.extraColours.length)createPaving(false);
  updateUI();persist();
}

async function togglePavingColour(id,request){
  if(request!==surfaceRequests.main)return;
  const colours=selectedPavingIds(),index=colours.indexOf(id);
  if(index===0&&colours.length===1){toast('Palikite bent vieną spalvą.');return;}
  if(index===-1&&colours.length===MAX_PAVING_COLOURS){toast('Galima pasirinkti iki keturių spalvų.');return;}
  if(index===-1){
    try{await ensureSurfaceTexture(id);}catch{if(request===surfaceRequests.main)toast('Nepavyko įkelti paviršiaus. Bandykite dar kartą.');return;}
    if(request!==surfaceRequests.main)return;
    colours.push(id);
  }else colours.splice(index,1);
  [state.main,...state.extraColours]=colours;
  setSurface(mainMaterial,state.main);setSurface(productMaterial,state.main);
  createPaving(false);updateUI();persist();
}

async function applyColor(id) {
  if (!colorIds.includes(id)||!isColorAllowed(id)) return;
  if(state.zone==='main'&&state.colourLayout!=='single'){
    const request=surfaceRequests.main;
    const action=pavingColourQueue.then(()=>togglePavingColour(id,request));
    pavingColourQueue=action.catch(console.error);
    return action;
  }
  const zone=state.zone,request=++surfaceRequests[zone],product=state.product;
  if(id===state[zone])return;
  try{await ensureSurfaceTexture(id);}catch{if(request===surfaceRequests[zone])toast('Nepavyko įkelti paviršiaus. Bandykite dar kartą.');return;}
  if(request!==surfaceRequests[zone]||zone==='main'&&state.product!==product)return;
  const changeBorderUV=zone==='border'&&(!!colourmixKey(id)!==!!colourmixKey(state.border));
  // The plain finish family shares the same geometry, projection and scale.
  // Swapping these textures does not need to build the paving again.
  const samePlainProjection=zone==='main'&&JSON.stringify(pavingFinish(state.main,0))===JSON.stringify(pavingFinish(id,0));
  state[zone] = id;
  if(zone==='main')state.extraColours=state.extraColours.filter(colour=>colour!==id);
  if(zone==='border')setSurface(borderMaterial,id);
  if(samePlainProjection)setSurface(mainMaterial,id);
  setSurface(productMaterial,id);
  if(zone==='main'&&!samePlainProjection)createPaving(false);
  else{if(changeBorderUV)createBorder();requestRender();}
  updateUI();persist();
}

async function selectKerb(id){
  if(!Object.hasOwn(QUADRO,id))return;
  const request=++surfaceRequests.border,color=kerbColorFor(id,state.border);
  try{await ensureSurfaceTexture(color);}catch{
    if(request===surfaceRequests.border){updateUI();toast('Nepavyko įkelti borto paviršiaus. Bandykite dar kartą.');}
    return;
  }
  if(request!==surfaceRequests.border)return;
  state.kerb=id;state.border=color;state.zone='border';
  setSurface(borderMaterial,color);setSurface(productMaterial,color);
  buildPalette();createBorder();updateUI();persist();requestRender();
}

async function selectProduct(id){
  if(!PRODUCTS[id])return;
  if(id===state.product){chooseZone('main');return;}
  const request=++surfaceRequests.main,previous={product:state.product,main:state.main,border:state.border,zone:state.zone,extraColours:state.extraColours};
  state.product=id;state.zone='main';normalizeProductColors();
  const next={product:state.product,main:state.main,border:state.border,zone:state.zone,extraColours:state.extraColours};Object.assign(state,previous);
  const spec=pavingSpec({...state,...next});
  let data;
  try{
    [data]=await showWhileLoading(Promise.all([
      pavingBuilder(spec),
      Promise.all([next.main,...next.extraColours].map(loadColorTexture))
    ]));
  }catch{if(request===surfaceRequests.main){updateUI();toast('Nepavyko įkelti gaminio. Bandykite dar kartą.');}return;}
  if(request!==surfaceRequests.main)return;
  // The kerbs may have changed while the paving loaded; keep them.
  Object.assign(state,next,{border:state.border});buildPalette();createPaving(false,data);updateUI();persist();
}

async function buildHouse() {
  const [house, grassTex, turfTex] = await Promise.all([loadTestHouse(renderer,concreteGrain),createGroundTexture(),
    createGroundTexture('./assets/lawn-turf.webp',160/LAWN_TURF_METRES)]);
  tuneRealHouse(house.root,realismNormal);upgradeArchitecture(house.root);contactMap=createContactMap(house);houseLight.cover(house.root);house.root.traverse(o=>{if(/^00_LAWN/.test(o.name))o.visible=false;});testHouse=house;yardScene.add(house.root);
  // The lawn photo is half dry leaves; tinted, it reads as grass in a permeable paving's openings.
  lawnGroundMaterial=new THREE.MeshStandardMaterial({color:'#c2edba',map:grassTex,normalMap:realismNormal,normalScale:new THREE.Vector2(.5,.5),roughness:.96});
  // The lawn around the house: dense short grass (lawn-turf.webp) under the blade clumps.
  const turfMaterial=new THREE.MeshStandardMaterial({map:turfTex,normalMap:realismNormal,normalScale:new THREE.Vector2(.5,.5),roughness:.96});
  enableGarageDaylight(turfMaterial,garageLight,'lawn');
  applyGroundLighting(turfMaterial,contactMap);
  const views=lawnViews(house.info.presets);enableLawnGround(turfMaterial,views.views,{mean:LAWN_TURF_MEAN});
  meadow=createMeadow(grassTex);yardScene.add(meadow.group,createGarden());
  // Flower beds by the steps and along the walk, and drifts in the kerbside meadow.
  const beds=createGardenBeds({mulchTexture:grassTex});
  applyGroundLighting(beds.mulchMaterial,contactMap);
  yardScene.add(beds.group);meadow.group.add(beds.meadowGroup);
  const ground=new THREE.Mesh(new THREE.PlaneGeometry(160,160),turfMaterial);
  ground.rotation.x=-Math.PI/2;ground.position.y=-.012;ground.receiveShadow=true;yardScene.add(ground);
  lawnBlades=createLawn({...views,density:mobileControls.compact?.5:1,
    exclude:(x,z)=>house.surface.contains(x,z)||beds.contains(x,z)});
  enableGarageDaylight(lawnBlades.userData.material,garageLight,'blade');
  yardScene.add(lawnBlades);
  garageTufts=createGarageTufts(house.surface,garageLight);
  yardScene.add(garageTufts);
  landscape=new THREE.Group();yardScene.add(landscape);
}

// lawn-turf.webp covers 0.75 m; its mean colour (linear) from source/prepare-lawn-turf.py.
const LAWN_TURF_METRES=.75,LAWN_TURF_MEAN=[.2203,.4030,.1133];
async function createGroundTexture(url='./assets/lawn-ground.webp',repeat=133) {
  const texture = await new THREE.TextureLoader().loadAsync(url);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(repeat,repeat);
  texture.anisotropy = Math.min(16,renderer.capabilities.getMaxAnisotropy());
  return texture;
}

function createLawnBlades(bounds, count, exclude = () => false) {
  const positions=[],colors=[],indices=[];
  const dark=new THREE.Color('#30421d'),light=new THREE.Color('#7a8b4a');
  const shades=Array.from({length:5},(_,i)=>dark.clone().lerp(light,i/6));
  let seed=4731;
  const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
  for(let i=0;i<count;i++) {
    const x=THREE.MathUtils.lerp(bounds[0],bounds[1],random());
    const z=THREE.MathUtils.lerp(bounds[2],bounds[3],random());
    if(exclude(x,z))continue;
    const angle=random()*Math.PI*2,h=.025+random()*.045,w=.002+random()*.003;
    const dx=Math.cos(angle),dz=Math.sin(angle),bend=h*(.15+random()*.4);
    const n=positions.length/3;
    positions.push(x-dz*w,-.004,z+dx*w,x+dz*w,-.004,z-dx*w,
      x+dx*bend*.4-dz*w*.55,h*.58,z+dz*bend*.4+dx*w*.55,
      x+dx*bend*.4+dz*w*.55,h*.58,z+dz*bend*.4-dx*w*.55,
      x+dx*bend,h,z+dz*bend);
    indices.push(n,n+1,n+2,n+1,n+3,n+2,n+2,n+3,n+4);
    const variation=.72+random()*.5;
    for(const shade of shades)colors.push(shade.r*variation,shade.g*variation,shade.b*variation);
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  geometry.setIndex(indices);geometry.computeVertexNormals();geometry.computeBoundingSphere();
  const material=new THREE.MeshStandardMaterial({vertexColors:true,side:THREE.DoubleSide,roughness:.92});
  const grass=new THREE.Mesh(geometry,material);grass.receiveShadow=true;
  grass.name='Natural curved lawn blades';return grass;
}

function geometryFromPaving(data) {
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.BufferAttribute(data.positions instanceof Float32Array?data.positions:Float32Array.from(data.positions),3));
  geometry.setAttribute('normal',new THREE.BufferAttribute(data.normals instanceof Float32Array?data.normals:Float32Array.from(data.normals),3));
  geometry.setAttribute('uv',new THREE.BufferAttribute(data.uvs instanceof Float32Array?data.uvs:Float32Array.from(data.uvs),2));
  geometry.setAttribute('color',new THREE.BufferAttribute(data.colors instanceof Float32Array?data.colors:Float32Array.from(data.colors),3));
  geometry.computeBoundingSphere();return geometry;
}

function createBorder(){
  if(border){yardScene.remove(border);border.geometry.dispose();}
  const data=makeQuadroData(null,state.kerb,testHouse.info.kerbRuns,{colourmix:!!colourmixKey(state.border)});
  border=new THREE.Mesh(geometryFromPaving(data),borderMaterial);
  border.geometry.computeBoundingBox();
  if(meadow){meadow.group.position.y=border.geometry.boundingBox.max.y-.015;meadow.fitKerb(QUADRO[state.kerb].depth);}
  border.castShadow=border.receiveShadow=true;border.userData.zone='border';yardScene.add(border);
  shadowLight.shadow.needsUpdate=true;if(ssaoPass)ssaoPass.invalid=true;
}

function pavingFinish(id,index,productId=state.product){
  const colourmix=usesPhotoAtlas(id),atlas=usesAtlas(id,productId)||!!colorRecords.find(c=>c.id===id)?.atlas;
  return {index,atlas,colourmix,amberVariation:amberVariation(id),plainPhoto:plainPhotoVariation(id),retro:isRetro(id),worldMaterialUV:isBlackPearl(id)||!!standardFinishKey(id)||!atlas};
}
function pavingMaterial(id){
  if(id===state.main)return mainMaterial;
  if(!extraPavingMaterials.has(id)){
    const material=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.9,metalness:0});
    enableTactileUV(material);enableStandardTone(material);grainControls.set(material,enableColourmixGrain(material));enablePlainStones(material);
    enableGarageDaylight(material,garageLight,'paver');enableJointShade(material);
    material.userData.standardToneFloor.value=state.camera==='overhead'?.78:0;
    extraPavingMaterials.set(id,material);setSurface(material,id);
  }
  return extraPavingMaterials.get(id);
}

// Camera positions the fixed views can take, as segments: wide and tall screens move
// the kerb and overhead cameras closer (setCamera). Whole stones far from all of them
// get lighter meshes (stone-lod.js).
let pavingViews=null;
function stoneLodViews(presets){
  const closer=(name,nearest)=>{
    const view=presets[name];if(!view)return null;
    const target=new THREE.Vector3(...view.target),offset=new THREE.Vector3(...view.position).sub(target);
    return [...target.addScaledVector(offset,nearest).toArray(),...view.position];
  };
  return [[...TALL_VIEW.position,...WIDE_VIEW.position],closer('kerb',.5),closer('overhead',.3)].filter(Boolean).map(s=>s.map(v=>+v.toFixed(3)));
}

// Camera positions that look at the lawn: the general view from tall to wide screens
// (very narrow ones step back) and the kerb view (with its target), which wide screens
// bring closer.
function lawnViews(presets){
  const views=[],lowViews=[];
  for(let blend=0;blend<=1;blend+=.25){
    const target=new THREE.Vector3(...TALL_VIEW.target).lerp(new THREE.Vector3(...WIDE_VIEW.target),blend);
    const position=new THREE.Vector3(...TALL_VIEW.position).lerp(new THREE.Vector3(...WIDE_VIEW.position),blend);
    views.push(position.toArray());
    if(!blend)views.push(position.sub(target).multiplyScalar(1.6).add(target).toArray());
  }
  const kerb=presets.kerb;
  if(kerb)for(const scale of [1,.5])lowViews.push([...new THREE.Vector3(...kerb.position).sub(new THREE.Vector3(...kerb.target)).multiplyScalar(scale).add(new THREE.Vector3(...kerb.target)).toArray(),...kerb.target]);
  return {views,lowViews};
}

function pavingSpec(selection=state){
  const {product:productId}=selection,product=PRODUCTS[productId];
  const finishes=selectedPavingIds(selection).map((id,index)=>pavingFinish(id,index,productId));
  const layout=finishes.length>1?selection.colourLayout:'single';
  const options={...finishes[0],pattern:resolvePattern(productId,rememberedPatterns[productId]),
    compactBermuda:true,jointWidth:PAVING_JOINT_WIDTH,lodViews:pavingViews,
    // One Retro colour in the mix makes every stone a worn Retro stone.
    retro:finishes.some(f=>f.retro),
    instanceFull:(product.permeable||product.instanced)&&(!finishes[0].atlas||finishes[0].colourmix),
    allowFinishInstances:finishes.every(f=>!f.atlas||f.colourmix)};
  return {product:productId,options,layout,finishes};
}

async function createPaving(rebuildBorder=true,prepared=null){
  const revision=++pavingRevision,initial=!sceneReady;
  pavingViews??=stoneLodViews(testHouse.info.presets);
  const spec=pavingSpec(),{product:productId,layout,finishes}=spec;
  const product=PRODUCTS[productId],exclusions=[],mixed=finishes.length>1;
  pavingBuilder??=createPavingBuilder(testHouse.info.pavingTriangles);
  pavingLoading=true;reflectBusy();
  let data;
  try{data=prepared??await pavingBuilder(spec);}
  catch(error){
    if(revision!==pavingRevision)return;
    if(initial)throw error;
    console.warn('Nepavyko perkloti grindinio.',error);toast('Nepavyko pritaikyti grindinio. Bandykite dar kartą.');return;
  }finally{
    if(revision===pavingRevision){pavingLoading=false;reflectBusy();}
  }
  if(!data||revision!==pavingRevision)return;

  if(paving){yardScene.remove(paving);paving.traverse(child=>{child.geometry?.dispose();if(child.isInstancedMesh)child.dispose();});}
  const groundModel=product.permeable?productId:'sand',rebuildLandscape=landscapeModel!==groundModel;
  if(rebuildLandscape)for(const mesh of [...landscape.children]){landscape.remove(mesh);mesh.traverse(child=>{child.geometry?.dispose();if(child.material&&!Array.isArray(child.material))child.material.dispose();});}
  const ids=selectedPavingIds();
  setSurface(mainMaterial,ids[0]);
  const pickFinish=mixed&&product.tactile?makeFinishPicker(layout,finishes,product):null;
  for(const [id,material] of extraPavingMaterials)if(id===state.main||!ids.includes(id)){
    material.dispose();extraPavingMaterials.delete(id);
  }
  paving=new THREE.Group();paving.userData.zone='main';
  (data.finishes??[data]).forEach((part,i)=>{
    const material=pavingMaterial(ids[i]);
    if(part.positions.length){
      const mesh=new THREE.Mesh(geometryFromPaving(part),material);mesh.castShadow=mesh.receiveShadow=true;paving.add(mesh);
    }
    const modules=createGardenInstances(part,material);if(modules)paving.add(modules);
    if(product.tactile)paving.add(createTactileRelief(testHouse.surface.bounds,exclusions,product,material,{
      surface:testHouse.surface,plainPhoto:plainPhotoVariation(ids[i]),acceptTile:pickFinish?(x,z,col,row)=>pickFinish(x,z,col,row).index===i:undefined
    }));
  });
  if(rebuildBorder)createBorder();
  yardScene.add(paving);
  if(rebuildLandscape){
    landscapeModel=groundModel;
    const sand=product.permeable?lawnGroundMaterial.clone():new THREE.MeshStandardMaterial({color:JOINT_FILL_COLOR,roughness:1});
    enableGarageDaylight(sand,garageLight,product.permeable?'lawn':'joint');
    applyGroundLighting(sand,contactMap);
    if(!product.permeable){sand.color.multiplyScalar(.78);sand.normalMap=realismNormal;sand.normalScale.set(.7,.7);}
    const base=makeTestHouseSand(testHouse.info,exclusions,sand,product.permeable?.051:JOINT_FILL_LEVEL,product.permeable?null:testHouse.surface);if(product.permeable)base.position.y=-.004;landscape.add(base);
    if(product.permeable){const grass=createLawnBlades(testHouse.surface.bounds,mobileControls.compact?38000:65000,(x,z)=>!testHouse.surface.contains(x,z)||!isGardenOpening(x,z,.008,state.product));grass.geometry.scale(1,.45,1);grass.position.y=.047;enableGarageDaylight(grass.material,garageLight,'blade');landscape.add(grass);}
  }
  if(ssaoPass)ssaoPass.invalid=true;
  updatePavingShadows();
  if(isCloseView())shadowLight.shadow.needsUpdate=true;
  requestRender();
}

function isCloseView(){
  return state.camera==='detail'||state.camera==='kerb';
}

function updatePavingShadows(){
  const cast=true;
  paving?.traverse(mesh=>{if(mesh.isMesh)mesh.castShadow=cast;});
}

// "Bendras vaizdas". Wide screens show the house in three-quarter view with the drive
// filling the lower half. Tall screens (tablets, phones, narrow windows) turn toward
// the garage drive, so the garage stays whole and the paving stays close; very
// narrow ones step back a little. Shapes in between blend the two views.
const WIDE_VIEW={position:[15.15,3.3,11.75],target:[9.05,.62,.65]};
const TALL_VIEW={position:[16.15,3.7,14.37],target:[10.55,.65,.77]};
// Wider screens see further right, past the house's back corner to the lawn behind the
// garage. They turn the camera left (about the vertical) until the first ground points of
// that lawn (measured from phone to ultra-wide shapes) lie just outside the right edge.
// Turned so, the widest ones would show the open far end of the kerbside bed in the
// bottom-left corner; there the lens narrows until that end lies outside too.
const RIGHT_LAWN=[[12.6,-15.2],[12.9,-14.2],[13,-13.4],[12.8,-13]],BED_END=[[4.79,10.07],[8.8,10.07]];
function perspectiveView(aspect){
  const blend=THREE.MathUtils.smoothstep(aspect,.72,1.3);
  const target=new THREE.Vector3(...TALL_VIEW.target).lerp(new THREE.Vector3(...WIDE_VIEW.target),blend);
  const offset=new THREE.Vector3(...TALL_VIEW.position).lerp(new THREE.Vector3(...WIDE_VIEW.position),blend).sub(target);
  offset.multiplyScalar(aspect<.72?Math.pow(.72/aspect,.75):1);
  const position=target.clone().add(offset),up=new THREE.Vector3(0,1,0);
  const probe=new THREE.PerspectiveCamera(42,aspect,.025,250),point=new THREE.Vector3(),margin=.012;
  const lawn=RIGHT_LAWN.map(([x,z])=>new THREE.Vector3(x,.06,z));
  const [[x0,z0],[x1,z1]]=BED_END,bedEnd=Array.from({length:9},(_,i)=>new THREE.Vector3(x0+(x1-x0)*i/8,0,z0+(z1-z0)*i/8));
  const look=(fov,yaw)=>{
    probe.fov=fov;probe.updateProjectionMatrix();probe.position.copy(position);
    probe.lookAt(target.clone().sub(position).applyAxisAngle(up,yaw).add(position));probe.updateMatrixWorld();
  };
  const lawnShows=(fov,yaw)=>{look(fov,yaw);return lawn.some(p=>point.copy(p).project(probe).x<1+margin);};
  // The smallest left turn that hides the lawn (none if it is out of view already).
  const turn=fov=>{
    if(!lawnShows(fov,0))return 0;
    let low=0,high=.6;
    for(let i=0;i<20;i++){const mid=(low+high)/2;if(lawnShows(fov,mid))low=mid;else high=mid;}
    return high;
  };
  const bedShows=fov=>{look(fov,turn(fov));
    return bedEnd.some(p=>{point.copy(p).project(probe);return point.x>-1-margin&&point.y>-1-margin;});};
  let fov=42;
  if(bedShows(fov)){
    let low=30,high=42;
    for(let i=0;i<16;i++){const mid=(low+high)/2;if(bedShows(mid))high=mid;else low=mid;}
    fov=low;
  }
  const yaw=turn(fov);
  target.sub(position).applyAxisAngle(up,yaw).add(position);
  return {target,offset:position.sub(target),fov};
}

function setCamera(presetName,force=false) {
  const preset=testHouse?.info.presets[presetName];if(!preset)return;
  if(!force&&presetName===state.camera)return;
  state.mode='yard';state.camera=presetName;animation=null;
  const aspect=view.clientWidth/Math.max(1,view.clientHeight);
  camera.clearViewOffset();camera.aspect=aspect;camera.near=.025;camera.far=250;camera.fov=42;
  let target,position;
  if(presetName==='perspective'){let fov;({target,offset:position,fov}=perspectiveView(aspect));camera.fov=fov;}
  else{
    target=new THREE.Vector3(...preset.target);position=new THREE.Vector3(...preset.position).sub(target);
    // Keep the close crops from widening on landscape and fullscreen views.
    position.multiplyScalar(presetName==='overhead'?Math.min(1,1.1/aspect)
      :presetName==='kerb'?Math.min(1,1.8/aspect):Math.max(1,.95/aspect));
  }
  position.add(target);
  camera.updateProjectionMatrix();
  camera.position.copy(position);controls.target.copy(target);controls.update();
  applySceneQuality();
  updateUI();requestRender();
}

function setupDetailedRendering(){
  if(composer||!renderer.extensions.has('EXT_color_buffer_float'))return;
  const samples=mobileControls.compact?0:Math.min(2,hdrSamples(renderer));
  const target=new THREE.WebGLRenderTarget(view.clientWidth,view.clientHeight,{type:THREE.HalfFloatType,samples});
  composer=new EffectComposer(renderer,target);
  composer.addPass(new RenderPass(yardScene,camera));
  ssaoPass=new PreviewAO(yardScene,camera);
  lensPass=new LensPass();
  composer.addPass(ssaoPass);composer.addPass(lensPass);
  composer.setSize(view.clientWidth,view.clientHeight);
  composer.setPixelRatio(renderer.getPixelRatio());
  composer.renderToScreen=false;stillFrame=createStillFrame(renderer);
}

// After a change the usual frame is shown at once. While the view then stands still,
// a few more frames with sub-pixel camera shifts are averaged into it (still-frame.js).
function stillFrameCount(){return composer?16:1;}
function renderPreview(sample=0){
  if(!composer){renderer.render(yardScene,camera);return;}
  ssaoPass.detail=isCloseView();ssaoPass.overhead=state.camera==='overhead';
  // Looking straight down at the paving, the lens effects stay faint so its colour reads evenly.
  lensPass.uniforms.glow.value=state.camera==='overhead'?LENS.glow/2:LENS.glow;
  lensPass.uniforms.vignette.value=state.camera==='overhead'?LENS.vignette*.4:LENS.vignette;
  if(sample){
    const [x,y]=STILL_OFFSETS[sample],size=renderer.getDrawingBufferSize(stillSize);
    camera.setViewOffset(size.x,size.y,x,y,size.x,size.y);ssaoPass.hold=lensPass.hold=true;
  }else{skyOcclusion.cover(yardScene,testHouse.root);beautySky.cover(yardScene);}
  composer.render();
  if(sample){camera.clearViewOffset();ssaoPass.hold=lensPass.hold=false;}
  stillFrame.add(composer.readBuffer,sample);stillFrame.show();
}
function updateGarageView(){
  garageLight.blend.value=0;garageLight.detail.value=0;
  if(lawnBlades)lawnBlades.visible=true;
  if(garageTufts)garageTufts.visible=true;
}

function applySceneQuality(){
  const compact=mobileControls.compact,detail=isCloseView();
  // Frames are drawn only when something changes, so computers get the full screen
  // resolution (up to 4.2 MP, as in scene-quality.js); phones keep a lighter cap.
  const full=scenePixelRatio(view.clientWidth,view.clientHeight,devicePixelRatio,{compact,detail});
  const ratio=compact?Math.min(full,Math.sqrt(950000/Math.max(1,view.clientWidth*view.clientHeight))):full;
  if(Math.abs(renderer.getPixelRatio()-ratio)>.001){renderer.setPixelRatio(ratio);if(composer)composer.setPixelRatio(ratio);}
  const size=Math.min(SCENE_QUALITY.shadow,renderer.capabilities.maxTextureSize);
  if(shadowLight.shadow.mapSize.x!==size){
    shadowLight.shadow.map?.dispose();shadowLight.shadow.map=null;shadowLight.shadow.mapSize.setScalar(size);
  }
  setupDetailedRendering();
  for(const material of [mainMaterial,...extraPavingMaterials.values()])material.userData.standardToneFloor.value=state.camera==='overhead'?.78:0;
  const framing=detail?'detail':'yard';
  if(shadowFraming!==framing||!shadowLight.shadow.map){
    shadowFraming=framing;
    updatePavingShadows();
    fitHouseShadows(shadowLight,state.camera);fitSunPenumbra(shadowLight,SUN_ANGULAR_RADIUS);
  }
  updateGarageView();
}

// Downloads take the settled frame: the remaining still frames are drawn at once.
function renderScene(){
  if(!composer){renderPreview();return;}
  while(nextStillFrame<stillFrameCount())renderPreview(nextStillFrame++);
  stillFrame.show();
}

// "Gražus vaizdas" (beauty-render.js): the view as it stands, averaged over many frames,
// each with its own sub-pixel shift, point of the sun's disc and two sky directions.
// Any change of the view (requestRender) ends it and the usual picture returns.
const beautyLimits={seconds:BEAUTY.seconds,min:BEAUTY.minSamples,max:BEAUTY.maxSamples};
const beautyDirections=[new THREE.Vector3(),new THREE.Vector3()],beautySun=new THREE.Vector3();
function startBeauty(){
  if(!composer||!sceneReady||pavingLoading||beauty)return;
  if(animation){camera.position.copy(animation.to);controls.target.copy(animation.targetTo);animation=null;controls.update();}
  // The usual still frames stop; this picture takes over the canvas.
  nextStillFrame=stillFrameCount();
  beautyAccum??=createAccumulator(renderer);
  const target=shadowLight.target.position,offset=shadowLight.position.clone().sub(target);
  const distance=offset.length(),dir=offset.normalize();
  const side=new THREE.Vector3().crossVectors(dir,new THREE.Vector3(0,1,0)).normalize(),up=new THREE.Vector3().crossVectors(side,dir);
  beauty={sample:0,total:0,shown:false,done:false,frame:0,measured:0,
    saved:{sun:shadowLight.position.clone(),sky:skyOcclusion.uniforms.skyStrength.value,house:houseLight.uniforms.houseSkyStrength.value},
    sun:{dir,distance,side,up}};
  // The sky directions replace both baked sky maps; the sun's disc replaces most of the
  // soft-shadow filter.
  skyOcclusion.uniforms.skyStrength.value=0;houseLight.uniforms.houseSkyStrength.value=0;
  beautySky.uniforms.beautyOn.value=1;
  fitSunPenumbra(shadowLight,SUN_ANGULAR_RADIUS*.35);
  lensPass.enabled=false;
  updateBeautyButton();
  beauty.frame=requestAnimationFrame(beautyFrame);
}
function beautySample(index){
  const size=renderer.getDrawingBufferSize(stillSize),{dir,distance,side,up}=beauty.sun;
  camera.setViewOffset(size.x,size.y,halton(index+1,2)-.5,halton(index+1,3)-.5,size.x,size.y);
  // A point of the sun's disc, spread evenly over the frames.
  const radius=SUN_ANGULAR_RADIUS*Math.sqrt(halton(index+1,5)),angle=2*Math.PI*halton(index+1,7);
  beautySun.copy(dir).addScaledVector(side,radius*Math.cos(angle)).addScaledVector(up,radius*Math.sin(angle)).normalize();
  beautySky.render(renderer,yardScene,[skyDirection(2*index,beautyDirections[0]),skyDirection(2*index+1,beautyDirections[1])],[paving]);
  shadowLight.position.copy(shadowLight.target.position).addScaledVector(beautySun,distance);
  shadowLight.shadow.needsUpdate=true;
  camera.updateMatrixWorld();
  beautySky.uniforms.beautyViewInverse.value.copy(camera.matrixWorld);
  ssaoPass.hold=index>0;
  composer.render();
  beautyAccum.add(composer.readBuffer,index);
}
function showBeauty(){
  lensPass.renderToScreen=true;lensPass.hold=false;
  lensPass.render(renderer,null,beautyAccum.target);
  lensPass.renderToScreen=false;
}
function beautyFrame(){
  if(!beauty||beauty.done)return;
  try{beautySample(beauty.sample++);}
  catch(error){console.warn('Gražus vaizdas:',error);endBeauty();requestRender();toast('Nepavyko paruošti gražaus vaizdo.');return;}
  // Frames are counted for a few seconds of this device's own speed.
  if(beauty.sample===2)beauty.measured=performance.now();
  if(beauty.sample===6){
    const each=(performance.now()-beauty.measured)/4;
    beauty.total=Math.max(beautyLimits.min,Math.min(beautyLimits.max,Math.round(beautyLimits.seconds*1000/Math.max(1,each))));
  }
  if(beauty.sample>=Math.min(BEAUTY.firstShown,beauty.total||Infinity)){showBeauty();beauty.shown=true;}
  canvas.dataset.beautyFrames=beauty.sample;
  if(beauty.total&&beauty.sample>=beauty.total){
    restoreAfterBeauty();beauty.done=true;canvas.dataset.beautyDone='1';
    updateBeautyButton();toast('Gražus vaizdas paruoštas. Jį galite atsisiųsti.');
    return;
  }
  updateBeautyButton();
  beauty.frame=requestAnimationFrame(beautyFrame);
}
function restoreAfterBeauty(){
  cancelAnimationFrame(beauty.frame);
  camera.clearViewOffset();
  shadowLight.position.copy(beauty.saved.sun);
  fitSunPenumbra(shadowLight,SUN_ANGULAR_RADIUS);
  skyOcclusion.uniforms.skyStrength.value=beauty.saved.sky;houseLight.uniforms.houseSkyStrength.value=beauty.saved.house;
  beautySky.uniforms.beautyOn.value=0;
  lensPass.enabled=true;ssaoPass.hold=false;ssaoPass.invalid=true;
}
function endBeauty(){
  if(!beauty)return;
  if(!beauty.done)restoreAfterBeauty();
  beauty=null;delete canvas.dataset.beautyFrames;delete canvas.dataset.beautyDone;
  updateBeautyButton();
}
function updateBeautyButton(){
  const button=$('#beauty-render');if(!button)return;
  const running=!!beauty&&!beauty.done,share=running?Math.min(1,beauty.sample/(beauty.total||beautyLimits.max)):0;
  button.classList.toggle('running',running);button.classList.toggle('done',!!beauty?.done);
  button.style.setProperty('--progress',`${Math.round(share*100)}%`);
  button.setAttribute('aria-pressed',beauty?.done?'true':'false');
  $('#beauty-label').textContent=running?`Ruošiama ${Math.round(share*100)} %`:'Gražus vaizdas';
}

function requestRender() {
  if(beauty)endBeauty();
  nextStillFrame=0;
  if(frameRequested || !renderer) return;
  frameRequested=true;requestAnimationFrame(renderFrame);
}

function renderFrame(now) {
  frameRequested=false;
  if(animation) {
    const t=Math.min((now-animation.start)/850,1),smooth=1-Math.pow(1-t,3);
    camera.position.lerpVectors(animation.from,animation.to,smooth);controls.target.lerpVectors(animation.targetFrom,animation.targetTo,smooth);
    if(t===1)animation=null;
  }
  const moved=controls.update();
  if(nextStillFrame<stillFrameCount())renderPreview(nextStillFrame++);
  canvas.dataset.stillFrames=nextStillFrame;
  if(state.mode==='yard') {
    const projected=new THREE.Vector3(...testHouse.info.hotspot).project(camera);
    const point=$('#paving-hotspot');
    point.style.left=`${(projected.x*.5+.5)*100}%`;point.style.top=`${(-projected.y*.5+.5)*100}%`;
    point.style.opacity=projected.z>1||Math.abs(projected.x)>.82||projected.y<-.45||state.camera!=='perspective'?'0':'1';
    point.style.pointerEvents=point.style.opacity==='0'?'none':'auto';
  }
  if(animation || moved) requestRender();
  else if(nextStillFrame<stillFrameCount()){frameRequested=true;requestAnimationFrame(renderFrame);}
}

function resize() {
  if(!renderer)return;
  const width=view.clientWidth,height=view.clientHeight;
  if(!width||!height)return;
  camera.aspect=width/height;camera.updateProjectionMatrix();renderer.setSize(width,height,false);
  if(composer)composer.setSize(width,height);setCamera(state.camera,true);requestRender();
}

function pointerHit(event) {
  if(state.mode!=='yard')return null;
  const rect=canvas.getBoundingClientRect();pointer.set(((event.clientX-rect.left)/rect.width)*2-1,-((event.clientY-rect.top)/rect.height)*2+1);
  raycaster.setFromCamera(pointer,camera);
  const kerbHit=raycaster.intersectObject(border,false)[0];
  if(kerbHit)return kerbHit;
  if(!raycaster.ray.intersectPlane(pickingPlane,pickingPoint))return null;
  if(!testHouse.surface.contains(pickingPoint.x,pickingPoint.z))return null;
  return {object:paving};
}

function installInteraction() {
  $('#kerb-select').addEventListener('change',event=>selectKerb(event.target.value));
  $$('[data-colour-layout]').forEach(button=>button.addEventListener('click',()=>selectColourLayout(button.dataset.colourLayout)));
  $$('[data-camera]').forEach(button=>button.addEventListener('click',()=>{
    const preset=button.dataset.camera;
    if(preset==='kerb'){
      if(mobileControls?.active)mobileControls.open('kerbs',{focus:false});
      if(state.zone!=='border')chooseZone('border');
    }
    setCamera(preset);
  }));
  $('#reset-view').addEventListener('click',()=>setCamera(state.mode==='product'?'product':'perspective'));
  $('#paving-hotspot').addEventListener('click',()=>{
    chooseZone('main',true);
    $$('#color-grid .color-button').find(button=>button.getAttribute('aria-pressed')==='true')?.focus({preventScroll:true});
  });
  const activateSurface=zone=>{
    if(!mobileControls?.open(zone==='border'?'kerbs':'colors'))chooseZone(zone,true);
  };
  canvas.addEventListener('pointerdown',event=>{pointerStart={x:event.clientX,y:event.clientY};});
  canvas.addEventListener('pointerup',event=>{
    const start=pointerStart;
    pointerStart=null;
    if(!start||Math.hypot(event.clientX-start.x,event.clientY-start.y)>6)return;
    const hit=pointerHit(event);if(hit)activateSurface(hit.object.userData.zone);
  });
  canvas.addEventListener('pointermove',event=>{
    if(pointerStart && event.buttons)return;
    const hit=pointerHit(event);canvas.style.cursor=hit?'pointer':'default';
  });
  canvas.addEventListener('pointercancel',()=>{pointerStart=null;});
  canvas.addEventListener('keydown',event=>{
    if(event.key==='Enter' || event.key===' '){event.preventDefault();activateSurface(state.zone==='main'?'border':'main');}
  });
  $('#fullscreen').addEventListener('click',async()=>{
    try {if(document.fullscreenElement)await document.exitFullscreen();else await $('.viewer-wrap').requestFullscreen();}
    catch {toast('Ši naršyklė nepalaiko viso ekrano režimo.');}
  });
  // A second press (while drawing or after) returns to the usual view.
  $('#beauty-render').addEventListener('click',()=>{if(beauty)requestRender();else startBeauty();});
  $('#download-image').addEventListener('click',()=>{
    // A finished (or well started) beauty picture is saved as it is; otherwise the usual one.
    const pretty=!!beauty?.shown;
    if(pretty)showBeauty();else{if(beauty)endBeauty();renderScene();}
    canvas.toBlob(blob=>{if(!blob){toast('Nepavyko paruošti vaizdo.');return;}
      const link=document.createElement('a');link.download=`brikers-${state.product}-${state.main}-${state.border}${pretty?'-grazus':''}.png`;link.href=URL.createObjectURL(blob);link.click();setTimeout(()=>URL.revokeObjectURL(link.href),3000);toast('Vaizdas paruoštas atsisiųsti.');
    },'image/png');
  });
  $('#save-config').addEventListener('click',()=>{
    persist();
    const kerb=kerbPresentation(state.kerb);
    const pattern=currentPattern();
    const params=new URLSearchParams({house:state.house,product:state.product,main:state.main,border:state.border,kerb:state.kerb,pattern});
    if(state.colourLayout!=='single'){params.set('colourLayout',state.colourLayout);params.set('extraColours',state.extraColours.join(','));}
    const lines=['BRIKERS · JŪSŲ KIEMO PASIRINKIMAS','','Namas: Brikers namas',`Gaminys: ${PRODUCTS[state.product].name}`,`Matmenys: ${PRODUCTS[state.product].dimensionsMm.join(' × ')} mm`,`Pagrindinė danga: ${pavingColourNames()}`,`Spalvų išdėstymas: ${COLOUR_LAYOUT_NAMES[state.colourLayout]}`,`Bortai: ${kerb.name} · ${kerb.dimensionsMm.join(' × ')} mm · ${selectedRecord('border').name}`,`Trinkelių raštas: ${PATTERN_NAMES[pattern]}`,'',`Pasirinkimo nuoroda: ${location.origin}${location.pathname}?${params}`];
    const blob=new Blob(['\uFEFF'+lines.join('\n')],{type:'text/plain;charset=utf-8'});
    const link=document.createElement('a');link.href=URL.createObjectURL(blob);link.download='brikers-'+state.product+'-pasirinkimas.txt';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),3000);toast('Pasirinkimas išsaugotas.');
  });
  canvas.addEventListener('webglcontextlost',event=>{event.preventDefault();showError('Naršyklė sustabdė 3D vaizdą. Perkraukite puslapį, kad jį atkurtumėte.');});
  new ResizeObserver(resize).observe(view);
}

function showError(message) {
  console.error(message);
  $('#loading').classList.add('done');$('#error-text').textContent=message;$('#viewer-error').hidden=false;
}

async function readJSON(path) {
  const response=await fetch(path);if(!response.ok)throw new Error(`Nepavyko įkelti scenos (${response.status}).`);return response.json();
}

async function init() {
  try{studioServices=installStudioServices({getSelection:selectionSnapshot,toast});}catch(error){console.error(error);}
  mobileControls=installMobileControls(document,section=>{
    if(productPicker?.browsing)productPicker.closeBrowser(false);
    const zone=section==='kerbs'?'border':'main';
    if(mainMaterial&&colorRecords&&state.zone!==zone)chooseZone(zone);
  });
  productPicker=installProductPicker(document,{selected:state.product,onSelect:selectProduct});
  updatePatternPicker();
  installSoftSunShadows();
  renderer=new THREE.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:'high-performance'});
  renderer.setPixelRatio(scenePixelRatio(view.clientWidth,view.clientHeight,devicePixelRatio,{compact:mobileControls.compact}));renderer.outputColorSpace=THREE.SRGBColorSpace;
  renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.05;
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;
  beautySky=createBeautySky({compact:mobileControls.compact});
  yardScene=new THREE.Scene();yardScene.background=new THREE.Color('#dce5e4');yardScene.fog=null;
  concreteGrain=createConcreteGrain();realismNormal=makeMineralNormal();
  garageLight=createGarageDaylight();
  const catalogueReady=readJSON('./assets/catalogue.json').then(data=>{catalogue=data;colorRecords=makeColorRecords(data);});
  const paletteReady=catalogueReady.then(()=>Promise.all([state.main,...state.extraColours,state.border].map(loadColorTexture)));
  // The paving needs only the plan and the catalogue, so the worker lays it while the model and light load.
  const pavingReady=Promise.all([readJSON('./assets/test-house-layout.json'),catalogueReady]).then(([info])=>{
    pavingViews??=stoneLodViews(info.presets);
    pavingBuilder??=createPavingBuilder(info.pavingTriangles);return pavingBuilder(pavingSpec());
  }).catch(()=>null);
  // Light from the small HDR; the sharp sky and trees behind the house come from a baked image.
  const [outdoorHDR,backdrop,lighting]=await Promise.all([
    new HDRLoader().loadAsync('./assets/meadow-2-1k.hdr'),
    loadSkyBackdrop(mobileControls.compact?'./assets/meadow-2-backdrop-2k.webp':'./assets/meadow-2-backdrop-4k.webp'),
    readJSON('./assets/outdoor-lighting.json'),
    buildHouse(),paletteReady
  ]);
  outdoorHDR.mapping=THREE.EquirectangularReflectionMapping;


  const sourceSun=new THREE.Vector3(...lighting.sunDirection);
  const sourceAzimuth=Math.atan2(sourceSun.z,sourceSun.x),desiredAzimuth=Math.atan2(14,-12);
  const environmentYaw=sourceAzimuth-desiredAzimuth;
  // Light the front yard (all four views) like the main studio; a sun behind the house left the traced drive in shade.
  const sunElevation=THREE.MathUtils.degToRad(30);
  afternoonSky(outdoorHDR,Math.asin(sourceSun.y),sunElevation);
  yardScene.environment=outdoorHDR;yardScene.environmentIntensity=.60;
  yardScene.background=backdrop;yardScene.backgroundIntensity=BACKDROP_SCALE;yardScene.backgroundBlurriness=0;
  yardScene.environmentRotation.y=yardScene.backgroundRotation.y=environmentYaw;

  camera=new THREE.PerspectiveCamera(42,1,.08,250);
  controls = { target: new THREE.Vector3(), update() { camera.lookAt(this.target); return false; } };
  const sun=new THREE.DirectionalLight('#ffdfb2',2.55);sun.radius=.075;
  const horizontal=Math.cos(sunElevation);
  sun.position.set(horizontal*Math.cos(desiredAzimuth),Math.sin(sunElevation),horizontal*Math.sin(desiredAzimuth)).multiplyScalar(36).add(new THREE.Vector3(6,0,0));
  sun.castShadow=true;sun.shadow.autoUpdate=false;
  sun.shadow.mapSize.setScalar(Math.min(SCENE_QUALITY.shadow,renderer.capabilities.maxTextureSize));sun.shadow.camera.left=-17;sun.shadow.camera.right=17;sun.shadow.camera.top=17;sun.shadow.camera.bottom=-17;
  sun.shadow.camera.near=.5;sun.shadow.camera.far=85;sun.shadow.bias=-.000025;sun.shadow.normalBias=.002;sun.shadow.radius=3;
  sun.target.position.set(6,0,0);yardScene.add(sun,sun.target);shadowLight=sun;
  // Sun and sky light balanced like the path-traced reference: the HDR sun shines
  // through the shadow-casting light, and window interiors get little sky light.
  separateSunFromSky(yardScene,sun,outdoorHDR);
  dimInteriors(testHouse.root,yardScene);
  yardLight={sun,sunElevation,source:yardScene.environment,albedo:null,texture:null};
  mainMaterial=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.9,metalness:0});
  borderMaterial=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.9,metalness:0});
  enableTactileUV(mainMaterial);enableStandardTone(mainMaterial);enableTactileUV(borderMaterial);
  productMaterial=new THREE.MeshStandardMaterial({roughness:.9,metalness:0});
  enableTactileUV(productMaterial,true);
  for(const m of [mainMaterial,borderMaterial,productMaterial])grainControls.set(m,enableColourmixGrain(m));
  enablePlainStones(mainMaterial);enableGarageDaylight(mainMaterial,garageLight,'paver');enableJointShade(mainMaterial);
  enableGarageDaylight(borderMaterial,garageLight,'kerb');
  setSurface(mainMaterial,state.main);setSurface(borderMaterial,state.border);setSurface(productMaterial,state[state.zone]);
  await createPaving(true,await pavingReady);
  sceneReady=true;
  prepareConcreteDetail();
  const activePane=mobileControls.active;
  if(activePane)state.zone=activePane==='kerbs'?'border':'main';
  buildPalette();installInteraction();resize();
  productPicker.enableSelection();
  $('#loading').classList.add('done');requestRender();warmCommonSurfaces();
  // Sky light near the house is baked once the first image is on screen.
  setTimeout(()=>{try{skyOcclusion.bake(renderer,testHouse.root);requestRender();}catch(error){console.warn('Dangaus šešėliavimas:',error);}
    try{houseLight.bake(renderer,testHouse.root);requestRender();}catch(error){console.warn('Namo dangaus šviesa:',error);}},60);
  try{studioServices?.ready();}catch(error){console.error(error);}
}

init().catch(error=>showError(error?.message || 'Nepavyko įkelti vizualizacijos. Bandykite atnaujinti puslapį.'));
