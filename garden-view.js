import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

// The camera and the backplate share a single reference frame in pixels.
// Only meshes belonging to the live driveway are visible through this camera.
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
    float wall=p.y-sill(p.x);
    float side=p.y-(p.x*edge.x+edge.y);
    float dist=min(wall,side);
    float aa=max(.6,.65*fwidth(dist));
    float drive=smoothstep(-aa,aa,dist);
    // Only the broad variations of daylight reach the 3D paving. Suppress
    // photographed joints and do not sample the garage or the flower bed.
    vec2 ground=p+vec2(0.,max(0.,6.-dist));
    // Blue skylight falls in the same places as the dark leaves, whereas
    // a dark joint in sunlight keeps the warm tint of the original cement.
    vec3 local=textureLod(plate,texcoord(ground),2.1).rgb;
    float light=dot(local,vec3(.23,.66,.11));
    float warm=local.r-local.b;
    float shade=1.-smoothstep(.0,1.,.52*(light-.32)/.34+.48*(warm+.031)/.14);
    float contact=.29*exp(-max(0.,wall)*.45);
    float transmission=(1.-contact)*(1.-.49*shade);
    // Keep fine matte texture when the projected grains fall below a pixel.
    float grain=fract(52.982*fract(dot(floor(p),vec2(.06711056,.00583715))))-.5;
    transmission*=.976+.046*grain;
    // Premultiplied blend over the display-referred, antialiased 3D frame.
    vec3 skyFill=mix(vec3(.032,.023,.016),vec3(.012,.029,.064),shade);
    gl_FragColor=vec4(mix(photo,skyFill,drive),1.-transmission*drive);
  }
`;

export async function loadGardenView(){
  const plate=await new THREE.TextureLoader().loadAsync('./assets/garden-view.webp');
  const crop=new THREE.Vector4(),edge=new THREE.Vector2();
  const quad=new FullScreenQuad(new THREE.ShaderMaterial({
    uniforms:{plate:{value:plate},crop:{value:crop},edge:{value:edge}},
    vertexShader:'varying vec2 uvScreen; void main(){uvScreen=vec2(uv.x,1.-uv.y);gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader,transparent:true,premultipliedAlpha:true,depthWrite:false,depthTest:false,toneMapped:false
  }));
  function offset(camera,dx=0,dy=0){
    camera.setViewOffset(W,H,crop.x+dx*crop.z,crop.y+dy*crop.w,crop.z,crop.w);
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
    contains(u,v){return drivewayContains(crop.x+u*crop.z,crop.y+v*crop.w,edge);},
    show(renderer){
      const clear=renderer.autoClear;
      renderer.autoClear=false;
      try{quad.render(renderer);}finally{renderer.autoClear=clear;}
    }
  };
}
