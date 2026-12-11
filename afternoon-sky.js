import * as T from 'three';

// Preserve the photograph's sharp horizon. Remap the sky in elevation so
// the HDR sun, the glass reflections and the shadow-casting light agree.
export function afternoonSky(texture,sourceElevation,targetElevation){
  const {data,width,height}=texture.image;
  const channels=data.length/(width*height);
  if(channels!==4||texture.type!==T.HalfFloatType)return texture;
  const src=data.slice(0,Math.ceil(height*.5)*width*channels);
  const decode=new Float32Array(65536);
  for(let i=0;i<65536;i++)decode[i]=T.DataUtils.fromHalfFloat(i);
  const encode=T.DataUtils.toHalfFloat;
  for(let row=0;row<Math.floor(height*.5);row++){
    const e=(.5-(row+.5)/height)*Math.PI;
    const from=e<targetElevation?e*sourceElevation/targetElevation:
      sourceElevation+(e-targetElevation)*(Math.PI/2-sourceElevation)/(Math.PI/2-targetElevation);
    const sample=T.MathUtils.clamp(Math.round((.5-from/Math.PI)*height-.5),0,Math.floor(height/2)-1);
    const horizon=Math.exp(-4*e),mix=.035*Math.sin(e);
    const sky=[.32+.85*horizon,.49+.40*horizon,.86-.11*horizon];
    const gain=[1+.065*horizon,1,.98-.04*horizon];
    for(let x=0;x<width;x++){
      const out=(row*width+x)*4,at=(sample*width+x)*4;
      for(let c=0;c<3;c++)data[out+c]=encode(Math.min(65000,decode[src[at+c]]*gain[c]*(1-mix)+sky[c]*mix));
    }
  }
  texture.needsUpdate=true;return texture;
}
