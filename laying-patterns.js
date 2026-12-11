// Brikers klojimo raštų knyga, 2026-10, and the companion product/recipe list.
// The first entry is the default. A single entry still describes the paving.
const rows='rows',grid='grid',half='half',quarter='quarter',bone='herringbone',diag='diagonal-bone';
const long=[half,rows,diag,'diagonal-bone-vertical'],narrow=[quarter,rows,half,bone,'vertical-bone','double-bone'];
const slab=[half,grid],square=[half,grid,'diagonal-grid'],tile=[grid,half,quarter];
const decor=[half,rows,'bands',bone],large=[half,rows,quarter,diag];
const prizma=[half,'vertical-grid','double-rows','alternating-rows','basket',bone,'offset-basket'];
const byProduct={
 victorian:['hexagons'], nostal6Classic:decor, nostal120Classic:slab,
 tile7:tile,tile7PlusClassic:tile,
 garden200Modern:['open-grid'],ekoGarden400:['permeable-grid'],dekor300Tactile:[grid],
 soho600Modern:large,osaka600Modern:large,dekorBrikersModern:large,dekorDaileModern:large,dekor300Modern:large,
 dekor300:slab,polo150:square,dekor150:square,dekor150Comfort:square,dekor200Modern:slab,
 dekor240Comfort:decor,dekor240Classic:decor,dekor160Classic:square,polo300:slab,
 urban6ModernModel:narrow,barons240Comfort:[half,rows,quarter,bone,'vertical-bone','double-bone'],
 prizma6Classic:prizma,prizma6Modern:prizma,prizma6Comfort:prizma,
 polygon8Classic:['polygons'],bermuda8Classic:['triangle-parallel'],
 komo8Modern:['mixed-rows','mixed-rows-vertical'],mitavaMosaic6Comfort:['mixed-rows'],
 scandinavianMosaic6Modern:['mosaic-free','mosaic-strip','mosaic-rectangle'],
 luna360:long,barons360Comfort:long,tetrisLModern:['tetris-l'],tetrisTModern:['tetris-t'],
 tavr8Modern:['interlocking'],tavr8Comfort:['interlocking'],tavr8Classic:['interlocking'],
};
export const PATTERN_NAMES=Object.freeze({
 rows:'Tiesios eilės',grid:'Tiesus tinklas',half:'Eilės su 1/2 poslinkiu',quarter:'Eilės su 1/4 poslinkiu',
 'vertical-grid':'Išilginis tinklas','double-rows':'Paslinktos dvigubos eilės',
 'alternating-rows':'Kintanti eilių kryptis',basket:'Blokinis raštas','offset-basket':'Paslinktų blokų raštas',
 'diagonal-grid':'Įstrižas tinklas',bands:'Kintančios krypties juostos',herringbone:'Eglutės raštas',
 'vertical-bone':'Vertikali eglutė','diagonal-bone':'Įstriža eglutė','diagonal-bone-vertical':'Įstriža eglutė · 90°',
 'double-bone':'Dvigubos eglutės raštas',
 hexagons:'Šešiakampių elementų tinklas',polygons:'Daugiakampių elementų tinklas',interlocking:'Paslinktos figūrinių elementų eilės',
 'open-grid':'Tiesus tinklas su atviromis siūlėmis','permeable-grid':'Ažūrinių elementų tinklas',
 'triangle-parallel':'Lygiagrečios įstrižainės',
 'mixed-rows':'Mišraus formato eilės','mixed-rows-vertical':'Vertikalios mišrios eilės',
 'mosaic-free':'Laisva mozaika','mosaic-strip':'Juostinis modulis','mosaic-rectangle':'Stačiakampis modulis',
 'tetris-l':'L formos elementai','tetris-t':'T formos elementai',
});
export function patternsFor(product){return Object.hasOwn(byProduct,product)?byProduct[product]:[];}
export function resolvePattern(product,requested){const ids=patternsFor(product);return ids.includes(requested)?requested:ids[0];}
