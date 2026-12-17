import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { PATH_BOUNDS, pathField, pathContains } from './garden-paths.js';

// The camera and the backplate share a single reference frame in pixels.
// Only paving, its fill and the kerbs are visible through this camera.
const W=1821, H=864, focal=1330, yaw=.71555692, tilt=.09031448;
export const DRIVE_LAYER=2;
export const GARDEN_EYE=[13.7222555,2.4024644,12.543759];
export function includeInDrive(object){
  object.traverse(child=>child.layers.enable(DRIVE_LAYER));
}

export function gardenCrop(aspect){
  const width=Math.min(W,H*aspect),height=Math.min(H,W/aspect);
  // Anchor tall crops on the diagonal edge of the drive. Keep the house and
  // flowers at the left of the garage even on narrow screens.
  const x=Math.min((W-width)*.91,1220-width/2);
  return new THREE.Vector4(x,H-height,width,height);
}

export function gardenCamera(camera,target){
  camera.layers.set(DRIVE_LAYER);
  camera.position.fromArray(GARDEN_EYE);
  target.set(-Math.sin(yaw),-Math.tan(tilt),-Math.cos(yaw)).add(camera.position);
  camera.lookAt(target);
  camera.fov=THREE.MathUtils.radToDeg(2*Math.atan(H/(2*focal)));
  camera.updateMatrixWorld();
}

// The outer top edge moves with the kerb model. Project the actual run to
// the un-cropped image, so even raised and narrow kerbs meet the grass.
export function gardenEdge(run,kerb){
  const camera=new THREE.PerspectiveCamera(42,W/H,.025,250);
  gardenCamera(camera,new THREE.Vector3());
  camera.updateProjectionMatrix();
  const [x,z,length,angle]=run, c=Math.cos(angle),s=Math.sin(angle);
  const height=kerb.height-(kerb.embedment??.14), half=kerb.depth/2;
  const point=d=>{
    const p=new THREE.Vector3(x+c*d+s*half,height,z+s*d-c*half).project(camera);
    return new THREE.Vector2((1+p.x)*W/2,(1-p.y)*H/2);
  };
  const a=point(0),b=point(length);
  const slope=(a.y-b.y)/(a.x-b.x);
  return new THREE.Vector2(slope,a.y-a.x*slope);
}

// The stepped line follows the plinth, recessed door and right jamb. Use
// the same boundary for ray picking and the antialiased visual cutout.
const threshold=[
  [1209,560],[1255,565],[1272,558],[1720,616],[1721,625],[1821,641]
];
export function drivewayContains(x,y,edge){
  if(y<edge.x*x+edge.y)return false;
  for(let i=1;i<threshold.length;i++){
    const [x1,y1]=threshold[i],[x0,y0]=threshold[i-1];
    if(x<=x1)return y>=y0+(y1-y0)*Math.max(0,(x-x0)/(x1-x0));
  }
  return false;
}

const fragmentShader=`
  uniform sampler2D plate;
  uniform sampler2D paths;
  uniform sampler2D live;
  uniform vec4 sourceRect;
  const vec4 pathRect=vec4(${PATH_BOUNDS.map(x=>x+'.0').join(',')});
  uniform vec4 crop;
  uniform vec2 edge;
  varying vec2 uvScreen;
  const vec2 size=vec2(${W}.0,${H}.0);
  vec2 texcoord(vec2 p){return vec2(p.x/size.x,1.-p.y/size.y);}
  float sill(float x){
    float y=${threshold[0][1]}.0;
    ${threshold.slice(1).map(([x,y],i)=>`y=mix(y,${y}.0,clamp((x-${threshold[i][0]}.0)/${x-threshold[i][0]}.0,0.,1.));`).join('\n    ')}
    return y;
  }
  void main(){
    vec2 p=crop.xy+crop.zw*uvScreen;
    vec2 uv=texcoord(p);
    vec3 photo=texture2D(plate,uv).rgb;
    vec4 path=texture2D(paths,(p-pathRect.xy)/pathRect.zw);
    if(path.r>0.){
      // Reproject only the path band of the settled frame. Preserve the
      // warm sun and cooler shade independently of the selected material.
      float dy=dot(path.ba,vec2(255.,255./256.))-128.;
      vec2 q=(p+vec2(0.,dy)-sourceRect.xy)/sourceRect.zw;
      vec3 stone=texture2D(live,vec2(q.x,1.-q.y)).rgb;
      vec3 fill=mix(vec3(.015,.03,.063),vec3(.032,.023,.016),path.g);
      photo=mix(photo,stone*mix(.56,.98,path.g)+fill,path.r);
    }
    float wall=p.y-sill(p.x);
    float side=p.y-(p.x*edge.x+edge.y);
    float dist=min(wall,side);
    float aa=max(.6,.65*fwidth(dist));
    float drive=smoothstep(-aa,aa,dist);
    // Only the broad variations of daylight reach the 3D paving. Suppress
    // photographed joints and do not sample the garage or the flower bed.
    vec2 ground=p+vec2(0.,max(0.,8.-dist));
    // The old grey joints stay warm. Only the cool skylight in tree
    // shadows may modulate the live surface. Reject even dark warm pixels.
    vec3 local=textureLod(plate,texcoord(ground),2.6).rgb;
    float shade=1.-smoothstep(-.044,.067,local.r-local.b);
    float contact=.29*exp(-max(0.,wall)*.45);
    float transmission=(1.-contact)*(1.-.49*shade);
    // Keep fine matte texture when the projected grains fall below a pixel.
    vec3 hash=fract(floor(p.xyx)*vec3(.1031,.1030,.0973));
    hash+=dot(hash,hash.yzx+33.33);
    float grain=fract((hash.x+hash.y)*hash.z)-.5;
    transmission*=.976+.036*grain;
    // Premultiplied blend over the display-referred, antialiased 3D frame.
    vec3 skyFill=mix(vec3(.032,.023,.016),vec3(.012,.029,.064),shade);
    gl_FragColor=vec4(mix(photo,skyFill,drive),1.-transmission*drive);
  }
`;

export async function loadGardenView(){
  const plate=await new THREE.TextureLoader().loadAsync('./assets/garden-view.webp');
  const [x,y,w,h]=PATH_BOUNDS;
  const canvas=document.createElement('canvas');
  canvas.width=w;canvas.height=h;
  const ctx=canvas.getContext('2d');
  ctx.drawImage(plate.image,-x,-y);
  const field=pathField(ctx.getImageData(0,0,w,h).data);
  const paths=new THREE.DataTexture(field,w,h);
  paths.minFilter=paths.magFilter=THREE.LinearFilter;
  paths.needsUpdate=true;
  const sourceRect=new THREE.Vector4(),size=new THREE.Vector2(),origin=new THREE.Vector2();
  const live={value:null};
  const crop=new THREE.Vector4(),edge=new THREE.Vector2();
  const quad=new FullScreenQuad(new THREE.ShaderMaterial({
    uniforms:{plate:{value:plate},crop:{value:crop},edge:{value:edge},paths:{value:paths},live,sourceRect:{value:sourceRect}},
    vertexShader:'varying vec2 uvScreen; void main(){uvScreen=vec2(uv.x,1.-uv.y);gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader,transparent:true,premultipliedAlpha:true,depthWrite:false,depthTest:false,toneMapped:false
  }));
  function offset(camera,dx=0,dy=0){
    camera.setViewOffset(W,H,crop.x+dx*crop.z,crop.y+dy*crop.w,crop.z,crop.w);
  }
  // Keep the crop in reference pixels, even at fractional device pixel
  // ratios. Copy the visible strip before the plate covers the 3D paths.
  function capturePaths(renderer){
    renderer.getDrawingBufferSize(size);
    const sx=size.x/crop.z,sy=size.y/crop.w;
    const x0=Math.max(0,Math.floor((x-crop.x)*sx));
    const y0=Math.max(0,Math.floor((y-crop.y)*sy));
    const width=Math.max(1,Math.min(size.x,Math.ceil((x+w-crop.x)*sx))-x0);
    const height=Math.max(1,Math.min(size.y,Math.ceil((y+h-crop.y)*sy))-y0);
    if(width!==live.value?.image.width || height!==live.value?.image.height){
      live.value?.dispose();
      live.value=new THREE.FramebufferTexture(width,height);
      live.value.minFilter=live.value.magFilter=THREE.LinearFilter;
    }
    sourceRect.set(crop.x+x0/sx,crop.y+y0/sy,width/sx,height/sy);
    renderer.copyFramebufferToTexture(live.value,origin.set(x0,size.y-y0-height));
  }
  return {
    setKerb(runs,kerb){
      const run=runs.find(([x,z])=>Math.abs(x-8.79624)<.001&&Math.abs(z-10.07005)<.001);
      edge.copy(gardenEdge(run,kerb));
    },
    frame(camera,target,aspect){
      crop.copy(gardenCrop(aspect));
      gardenCamera(camera,target);
      offset(camera);
    },
    offset,
    hit(u,v){
      const x=crop.x+u*crop.z,y=crop.y+v*crop.w;
      if(drivewayContains(x,y,edge))return 'drive';
      return pathContains(field,x,y)?'path':null;
    },
    show(renderer){
      capturePaths(renderer);
      const clear=renderer.autoClear;
      renderer.autoClear=false;
      try{quad.render(renderer);}finally{renderer.autoClear=clear;}
    }
  };
}
