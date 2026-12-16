// Which colours each product is made in, from Brikers' colour table (Spalvos.rtf,
// 2026-12-14). The table names colour lines (Color, Abrasive, Colormix, Signature)
// and either "visos" (every colour of the line) or a short list. products.js turns
// this into each product's `colors`, and the studio shows the swatches in these lines.

export const ALL='all';

// Colour lines in the order of the Brikers colour chart. Each colour maps to the
// configurator's shared colour id, or to null while there is no photo texture for it.
export const COLOUR_GROUPS=[
  {id:'colour',name:'Color',colours:{grey:'grey',white:'white',red:'red',brown:'brown',black:'black',yellow:'yellow'}},
  {id:'abrasive',name:'Abrasive',colours:{grey:'grey-abrasive',white:'white-abrasive',red:'red-abrasive',brown:'brown-abrasive',black:'black-abrasive',yellow:null}},
  // Bronze is not on the chart but the studio has had it; "visos" keeps it.
  {id:'colourmix',name:'Colormix',colours:{silver:'silver',moon:'moon',amber:'amber',venera:'venera',mercury:'mercury',bronze:'bronze',jupiter:null,saturn:null,mars:null}},
  // Quartz is not on the chart either; "visos" keeps it as well.
  {id:'signature',name:'Signature',colours:{'white-pearl':'signature-white-pearl','white-marble':'signature-white-marble','black-marble':'signature-black-marble','black-pearl':'signature-black-pearl',coral:null,quartz:'signature-quartz'}},
  // Retro (2026-12-15): worn stones with broken corners, from Saul's photos (retro-stone.js).
  {id:'retro',name:'Retro',colours:{grey:'retro-grey',red:'retro-red',brown:'retro-brown',black:'retro-black',mercury:'retro-mercury'}},
];

// The table, product by product. Products missing here keep their own `colors`.
export const COLOUR_RANGE={
  bermuda8Classic:{colour:ALL,abrasive:ALL,colourmix:['moon','silver'],signature:ALL,retro:ALL},
  victorian:{colour:ALL,abrasive:ALL,colourmix:['moon','silver','venera','amber'],retro:ALL},
  barons360Comfort:{colour:ALL,abrasive:ALL,colourmix:['moon','silver'],signature:ALL},
  barons240Comfort:{colour:ALL,abrasive:ALL,retro:ALL,extra:['barons-white-mix']},
  urban6ModernModel:{colour:ALL,abrasive:ALL,colourmix:['moon','silver','mercury'],signature:ALL,retro:ALL},
  tetrisTModern:{colour:ALL,abrasive:ALL,colourmix:ALL},
  tetrisLModern:{colour:ALL,abrasive:ALL,colourmix:ALL},
  dekor150Comfort:{colour:ALL,abrasive:ALL},
  dekor150:{colour:ALL,abrasive:ALL},
  dekor160Classic:{colour:ALL,abrasive:ALL,signature:ALL,retro:ALL},
  dekor200Modern:{colour:ALL,abrasive:ALL,signature:ALL,retro:ALL},
  dekor240Classic:{colour:ALL,abrasive:ALL,signature:ALL,retro:ALL},
  dekor240Comfort:{colour:ALL,colourmix:ALL},
  dekor300Modern:{colour:ALL,colourmix:['silver','moon','amber'],signature:ALL},
  dekor300:{colour:ALL,colourmix:['silver','moon','amber'],signature:ALL},
  dekorBrikersModern:{colour:ALL,colourmix:['silver','moon'],signature:ALL},
  dekorDaileModern:{colour:ALL,colourmix:['silver','moon'],signature:ALL},
  osaka600Modern:{colour:ALL,colourmix:['silver','moon'],signature:ALL},
  soho600Modern:{colour:ALL,colourmix:['silver','moon'],signature:ALL},
  polo150:{colour:ALL,colourmix:ALL,signature:ALL},
  polo300:{colour:ALL,colourmix:ALL,signature:ALL},
  tile7:{colour:ALL,colourmix:ALL},
  tile7PlusClassic:{colour:ALL,colourmix:ALL,signature:ALL},
  // Komo 8 has no Abrasive in the table; Saul (2026-12-14) asked to keep the four it had.
  komo8Modern:{colour:ALL,abrasive:['grey','white','brown','black'],colourmix:['moon','silver','mercury'],signature:ALL},
  luna360:{colour:ALL,colourmix:['silver','mercury']},
  mitavaMosaic6Comfort:{colour:ALL,colourmix:['silver','mercury','amber','venera']},
  scandinavianMosaic6Modern:{colour:ALL,colourmix:ALL},
  nostal6Classic:{colour:ALL},
  nostal120Classic:{colour:ALL},
  garden200Modern:{colour:['grey','black'],abrasive:['grey','black']},
  prizma6Classic:{colour:ALL,abrasive:ALL,signature:ALL,retro:ALL},
  prizma6Modern:{colour:ALL,colourmix:ALL,signature:ALL,retro:ALL},
  prizma6Comfort:{colour:ALL,colourmix:ALL},
  polygon8Classic:{colour:ALL,abrasive:ALL},
  tavr8Modern:{colour:ALL,abrasive:ALL},
  tavr8Comfort:{colour:ALL,abrasive:ALL},
  tavr8Classic:{colour:ALL,abrasive:ALL},
  // "Visos taktilinės ... tik geltonos, baltos"; yellow is shown first.
  dekor300Tactile:{colour:['yellow','white'],first:'yellow'},
};

// Some products have photos of their own for a colour. Their ids are the shared id
// with the product's prefix (komo-grey, daile-signature-white-pearl, ...); the first
// prefix with an existing colour wins, otherwise the shared id is used.
export const OWN_COLOUR_PREFIXES={
  komo8Modern:['komo-'],
  tetrisTModern:['tetris-t-'],
  tetrisLModern:['tetris-'],
  dekor240Classic:['dekor240-'],
  dekor240Comfort:['dekor240-comfort-'],
  dekorDaileModern:['daile-'],
  dekorBrikersModern:['brikers-','daile-'],
  osaka600Modern:['osaka-','daile-'],
  soho600Modern:['soho-','daile-'],
  mitavaMosaic6Comfort:['mitava-'],
  garden200Modern:['garden-'],
  polygon8Classic:['polygon-'],
  dekor300Tactile:['tactile-'],
};

// Colour ids that exist under a product prefix (textures in dist/assets).
export const OWN_COLOUR_IDS=new Set([
  'komo-grey','komo-black','komo-white','komo-red','komo-silver','komo-moon',
  'komo-grey-abrasive','komo-black-abrasive','komo-white-abrasive','komo-brown-abrasive',
  'komo-signature-black-marble','komo-signature-black-pearl','komo-signature-white-marble','komo-signature-white-pearl',
  'tetris-t-grey','tetris-t-black','tetris-t-mercury','tetris-t-bronze','tetris-t-grey-abrasive','tetris-t-black-abrasive',
  'tetris-t-white-abrasive','tetris-t-brown-abrasive','tetris-t-signature-black-pearl',
  'tetris-mercury','tetris-bronze','tetris-grey','tetris-black','tetris-brown-abrasive','tetris-black-abrasive','tetris-signature-black-pearl',
  'dekor240-grey','dekor240-black','dekor240-brown','dekor240-red','dekor240-white',
  'dekor240-grey-abrasive','dekor240-black-abrasive','dekor240-brown-abrasive','dekor240-red-abrasive','dekor240-white-abrasive',
  'dekor240-comfort-grey','dekor240-comfort-black','dekor240-comfort-brown','dekor240-comfort-red','dekor240-comfort-white',
  'dekor240-comfort-silver','dekor240-comfort-moon','dekor240-comfort-amber','dekor240-comfort-bronze','dekor240-comfort-mercury',
  'daile-grey','daile-black','daile-white',
  'daile-signature-black-marble','daile-signature-black-pearl','daile-signature-white-marble','daile-signature-white-pearl',
  'brikers-grey','osaka-grey','soho-moon',
  'mitava-amber','mitava-grey','mitava-black',
  'garden-grey','garden-black','polygon-grey','polygon-black',
  'tactile-yellow','tactile-white','tactile-black',
]);

function chosen(group,choice){
  if(!choice)return [];
  return Object.keys(group.colours).filter(name=>choice===ALL||choice.includes(name));
}

// The product's colour ids in chart order, plus the chart colours that have no texture yet.
export function productColourRange(productId){
  const range=COLOUR_RANGE[productId];
  if(!range)return null;
  const prefixes=OWN_COLOUR_PREFIXES[productId]||[];
  const colors=[],missing=[];
  for(const group of COLOUR_GROUPS){
    for(const name of chosen(group,range[group.id])){
      const shared=group.colours[name];
      if(!shared){missing.push(group.name+' '+name);continue;}
      const own=prefixes.map(prefix=>prefix+shared).find(id=>OWN_COLOUR_IDS.has(id));
      colors.push(own||shared);
    }
  }
  colors.push(...(range.extra||[]));
  if(range.first){
    const index=colors.findIndex(id=>id===range.first||id.endsWith('-'+range.first));
    if(index>0)colors.unshift(...colors.splice(index,1));
  }
  return {colors,missing};
}

// Swatch line for a colour record: by its surface, as the records already name it.
export function colourGroupOf(record){
  const surface=record?.surface;
  if(surface==='Abrasive'||surface==='Mix')return 'abrasive';
  if(surface==='Colourmix')return 'colourmix';
  if(surface==='Signature')return 'signature';
  if(surface==='Retro')return 'retro';
  return 'colour';
}
