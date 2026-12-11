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

// Path tracing: the photographed sun is a few extremely bright texels (~1e5)
// that only random rays find, which shows as grain. Clamp them out of the
// environment used for tracing and return their irradiance so it can be added
// to the explicitly sampled sun light instead (same total light, less noise).
export function splitTraceSun(texture,limit=30){
  const {data,width,height}=texture.image;
  const channels=data.length/(width*height);
  if(channels!==4||texture.type!==T.HalfFloatType)return null;
  const decode=new Float32Array(65536);
  for(let i=0;i<65536;i++)decode[i]=T.DataUtils.fromHalfFloat(i);
  const encode=T.DataUtils.toHalfFloat,out=data.slice(),removed=[0,0,0];
  const rowAngle=Math.PI/height,colAngle=2*Math.PI/width;
  for(let row=0;row<Math.floor(height*.5);row++){
    const solid=Math.sin((row+.5)*rowAngle)*rowAngle*colAngle;
    for(let x=0;x<width;x++){
      const i=(row*width+x)*4,r=decode[data[i]],g=decode[data[i+1]],b=decode[data[i+2]];
      const lum=.2126*r+.7152*g+.0722*b;
      if(lum<=limit)continue;
      const keep=limit/lum,rgb=[r,g,b];
      for(let c=0;c<3;c++){removed[c]+=rgb[c]*(1-keep)*solid;out[i+c]=encode(rgb[c]*keep);}
    }
  }
  const environment=new T.DataTexture(out,width,height,T.RGBAFormat,T.HalfFloatType);
  environment.mapping=texture.mapping;environment.colorSpace=texture.colorSpace;
  environment.minFilter=environment.magFilter=T.LinearFilter;environment.generateMipmaps=false;environment.flipY=texture.flipY;
  environment.needsUpdate=true;
  return {environment,irradiance:new T.Color(...removed)};
}
