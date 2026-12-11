import {squareToQuad,inverse,inside} from './photo-geometry.js';
const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
export function lightField(photo){
 const c=document.createElement('canvas'),s=56/Math.max(photo.width,photo.height);
 c.width=Math.max(2,Math.round(photo.width*s));c.height=Math.max(2,Math.round(photo.height*s));
 const g=c.getContext('2d',{willReadFrequently:true});g.drawImage(photo,0,0,c.width,c.height);
 const {data}=g.getImageData(0,0,c.width,c.height),values=new Float32Array(c.width*c.height);
 for(let i=0;i<values.length;i++)values[i]=.213*data[i*4]+.715*data[i*4+1]+.072*data[i*4+2];
 // Keep broad cast shadows while filtering the old paving or grass texture out of the new surface.
 const smooth=new Float32Array(values.length),weights=[1,4,6,4,1];
 for(let y=0;y<c.height;y++)for(let x=0;x<c.width;x++){
  let sum=0;
  for(let j=-2;j<=2;j++)for(let i=-2;i<=2;i++)sum+=weights[i+2]*weights[j+2]*values[clamp(y+j,0,c.height-1)*c.width+clamp(x+i,0,c.width-1)];
  smooth[y*c.width+x]=sum/256;
 }
 return {w:c.width,h:c.height,values:smooth};
}
export function overlay(dest,photo,plan,quad,mask,light){
 const w=dest.width,h=dest.height,g=dest.getContext('2d');g.drawImage(photo,0,0,w,h);
 const M=inverse(squareToQuad(quad));if(!M)return;
 const xs=quad.map(q=>q[0]*w),ys=quad.map(q=>q[1]*h),x0=clamp(Math.floor(Math.min(...xs)),0,w-1),x1=clamp(Math.ceil(Math.max(...xs)),x0+1,w),y0=clamp(Math.floor(Math.min(...ys)),0,h-1),y1=clamp(Math.ceil(Math.max(...ys)),y0+1,h);
 const layer=document.createElement('canvas');layer.width=x1-x0;layer.height=y1-y0;
 const lg=layer.getContext('2d'),out=lg.createImageData(layer.width,layer.height),rgba=out.data,tex=plan.data,tw=plan.width,th=plan.height;
 let lsum=0,count=0;const boundary=mask||quad;
 for(let j=0;j<light.h;j++)for(let i=0;i<light.w;i++){const pt=[(i+.5)/light.w,(j+.5)/light.h];if(inside(boundary,pt)&&inside(quad,pt)){lsum+=light.values[j*light.w+i];count++;}}
 const mean=count?lsum/count:128;
 for(let y=y0,k=0;y<y1;y++){
  const v=(y+.5)/h,ly=clamp(v*light.h-.5,0,light.h-1.001),row=Math.floor(ly),fy=ly-row;
  for(let x=x0;x<x1;x++,k+=4){
   const u=(x+.5)/w,div=M[6]*u+M[7]*v+M[8],s=(M[0]*u+M[1]*v+M[2])/div,t=(M[3]*u+M[4]*v+M[5])/div;
   if(!(s>=0&&s<=1&&t>=0&&t<=1))continue;
   const tx=s*(tw-1.001),ty=t*(th-1.001),ix=Math.floor(tx),iy=Math.floor(ty),a=tx-ix,b=ty-iy,o=(iy*tw+ix)*4;
   const lx=clamp(u*light.w-.5,0,light.w-1.001),col=Math.floor(lx),fx=lx-col,L=row*light.w+col;
   const lum=(1-fy)*((1-fx)*light.values[L]+fx*light.values[L+1])+fy*((1-fx)*light.values[L+light.w]+fx*light.values[L+light.w+1]);
   const shade=clamp(1+.52*(lum-mean)/(mean+25),.70,1.16);
   for(let c=0;c<3;c++){const k0=o+c,k1=k0+tw*4;rgba[k+c]=shade*((1-b)*((1-a)*tex[k0]+a*tex[k0+4])+b*((1-a)*tex[k1]+a*tex[k1+4]));}rgba[k+3]=255;
  }
 }
 lg.putImageData(out,0,0);g.save();g.beginPath();boundary.forEach(([x,y],i)=>i?g.lineTo(x*w,y*h):g.moveTo(x*w,y*h));g.closePath();g.clip();g.drawImage(layer,x0,y0);g.restore();
}
