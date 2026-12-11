// A projective transform maps a flat rectangular ground plane to the four image corners.
export function squareToQuad([[x0,y0],[x1,y1],[x2,y2],[x3,y3]]){
 const dx1=x1-x2,dx2=x3-x2,dx3=x0-x1+x2-x3,dy1=y1-y2,dy2=y3-y2,dy3=y0-y1+y2-y3,det=dx1*dy2-dx2*dy1;
 if(Math.abs(det)<1e-10)return null;
 const g=(dx3*dy2-dx2*dy3)/det,h=(dx1*dy3-dx3*dy1)/det;
 return [x1-x0+g*x1,x3-x0+h*x3,x0,y1-y0+g*y1,y3-y0+h*y3,y0,g,h,1];
}
export function inverse([a,b,c,d,e,f,g,h,i]){
 const cof=[e*i-f*h,c*h-b*i,b*f-c*e,f*g-d*i,a*i-c*g,c*d-a*f,d*h-e*g,b*g-a*h,a*e-b*d],det=a*cof[0]+b*cof[3]+c*cof[6];
 return Math.abs(det)<1e-10?null:cof.map(x=>x/det);
}
export function project(m,x,y){const k=m[6]*x+m[7]*y+m[8];return [(m[0]*x+m[1]*y+m[2])/k,(m[3]*x+m[4]*y+m[5])/k];}
const turn=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
export function validQuad(q){if(q.length!==4)return false;const v=q.map((a,i)=>turn(a,q[(i+1)%4],q[(i+2)%4]));return v.every(t=>t>.0004)||v.every(t=>t<-.0004);}
export function inside(q,p){let v=false;for(let i=0,j=q.length-1;i<q.length;j=i++){const a=q[i],b=q[j];if((a[1]>p[1])!==(b[1]>p[1])&&p[0]<(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0])v=!v;}return v;}
export function validMask(q){
 if(q.length<3)return false;
 let area=0;
 for(let i=0;i<q.length;i++){const a=q[i],b=q[(i+1)%q.length];area+=a[0]*b[1]-b[0]*a[1];
  for(let j=i+2;j<q.length;j++){if(i===0&&j===q.length-1)continue;const c=q[j],d=q[(j+1)%q.length];if(turn(a,b,c)*turn(a,b,d)<=0&&turn(c,d,a)*turn(c,d,b)<=0&&Math.max(Math.min(a[0],b[0]),Math.min(c[0],d[0]))<=Math.min(Math.max(a[0],b[0]),Math.max(c[0],d[0]))&&Math.max(Math.min(a[1],b[1]),Math.min(c[1],d[1]))<=Math.min(Math.max(a[1],b[1]),Math.max(c[1],d[1])))return false;}
 }return Math.abs(area)>.0006;
}
