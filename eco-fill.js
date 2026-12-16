import * as T from 'three';
import {isGardenOpening} from './garden.js';

// The calibrated concrete top is 60 mm. The aggregate stays just below it,
// while a few grass tips reach above the edges. Dimensions are in metres.
export const ECO_BED=.0525;
const PERIOD=.431, SIZE=512;
const stoneTones=[0x8c8275,0xa69b8a,0x78797a,0x615e59,0xaca99f,0x87837c,0x5c6061,0x9b8c77,0xc0b8a6,0x807e79];
function random(seed){
  return ()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
}

// A seamless relief tile carries the small gravel even in the overhead
// view. Rasterise overlapping irregular chips, retaining the highest point
// and its colour at each texel. Keep light direction in the scene shader.
function gravelMaps(anisotropy){
  const rand=random(7951),size=SIZE,mask=size-1;
  const height=new Float32Array(size*size),albedo=new Uint8Array(size*size*4);
  const at=(x,z)=>(x&mask)+size*(z&mask);
  const put=(i,rgb,k)=>{
    albedo[4*i]=Math.min(255,(rgb>>16)*k);
    albedo[4*i+1]=Math.min(255,((rgb>>8)&255)*k);
    albedo[4*i+2]=Math.min(255,(rgb&255)*k);
    albedo[4*i+3]=255;
  };
  for(let i=0;i<height.length;i++)put(i,0x4b453d,.65+rand()*.45);
  for(let n=0;n<5700;n++){
    const x=rand()*size,z=rand()*size,angle=rand()*Math.PI,c=Math.cos(angle),s=Math.sin(angle);
    const r=n<3400 ? 2+rand()*3.8 : 4.5+rand()*6.5;
    const a=r*(.58+.42*rand()),tilt=.3*(rand()-.5),h=.22+.52*rand()+.022*r;
    const rgb=stoneTones[Math.floor(rand()*stoneTones.length)],tone=.87+.26*rand();
    const extent=Math.ceil(1.13*r);
    for(let j=Math.floor(z)-extent;j<=z+extent;j++)for(let i=Math.floor(x)-extent;i<=x+extent;i++){
      const u=((i-x)*c+(j-z)*s)/r,v=((j-z)*c-(i-x)*s)/a;
      const d=u*u+v*v+.22*u*(u*u-3*v*v)+.07*(rand()-.5);
      if(d>=1)continue;
      const y=h*(.39+.61*Math.sqrt(1-d)+tilt*v),p=at(i,j);
      if(y<=height[p])continue;
      height[p]=y;
      put(p,rgb,tone*(.63+.37*Math.sqrt(1-d))*(.88+.24*rand()));
    }
  }
  // Shade interstices, including seams at tile boundaries. The bump field
  // is independent of stone colour so dark chips do not turn into pits.
  const bump=new Uint8Array(size*size);
  for(let j=0;j<size;j++)for(let i=0;i<size;i++){
    const p=at(i,j),y=height[p];
    const rim=Math.max(height[at(i-2,j)],height[at(i+2,j)],height[at(i,j-2)],height[at(i,j+2)]);
    const occlusion=1-Math.min(.52,Math.max(0,rim-y)*.85);
    for(let k=0;k<3;k++)albedo[4*p+k]*=occlusion;
    bump[p]=Math.min(255,Math.round(y*238));
  }
  function map(data,format,space){
    const t=new T.DataTexture(data,size,size,format);
    t.colorSpace=space;
    t.wrapS=t.wrapT=T.RepeatWrapping;
    t.repeat.setScalar(1/PERIOD);
    t.generateMipmaps=true;
    t.minFilter=T.LinearMipmapLinearFilter;
    t.magFilter=T.LinearFilter;
    t.anisotropy=Math.min(8,anisotropy);
    t.needsUpdate=true;
    return t;
  }
  return {map:map(albedo,T.RGBAFormat,T.SRGBColorSpace),bumpMap:map(bump,T.RedFormat,T.NoColorSpace)};
}

let maps;
export function gravelMaterial(anisotropy){
  maps??=gravelMaps(anisotropy);
  return new T.MeshStandardMaterial({...maps,bumpScale:.004,roughness:.93});
}

function insideYard(surface,x,z,r){
  return surface.contains(x-r,z-r)&&surface.contains(x+r,z-r)&&
         surface.contains(x-r,z+r)&&surface.contains(x+r,z+r);
}

// Add relief with instanced stones where the kerb camera can resolve their
// silhouettes. Taper density with distance, keeping the same bed underneath.
function pebbles(surface,id,target){
  const rand=random(2580),spacing=.016,stones=[];
  const [cx,,cz]=target,reach=2.35;
  for(let i=-Math.ceil(reach/spacing);i<=Math.ceil(reach/spacing);i++){
    for(let j=-Math.ceil(reach/spacing);j<=Math.ceil(reach/spacing);j++){
      const dx=(i+rand()*.88)*spacing,dz=(j+rand()*.88)*spacing;
      if(Math.hypot(dx,dz)>reach-rand()*1.25)continue;
      const x=cx+dx,z=cz+dz,r=.004+rand()*.005;
      // A circular margin fits the diamonds. The narrower 200 mm mould
      // has spacer tabs, so check the corners of the chip's box there too.
      if(!surface.contains(x,z)||!isGardenOpening(x,z,r*1.52,id)||!insideYard(surface,x,z,r))continue;
      if(id==='garden200Modern'&&[-r,r].some(u=>[-r,r].some(v=>!isGardenOpening(x+u,z+v,0,id))))continue;
      stones.push({x,z,r});
    }
  }
  const geo=new T.IcosahedronGeometry(1,0);
  const pos=geo.attributes.position;
  for(let i=0;i<pos.count;i++){
    const x=pos.getX(i),y=pos.getY(i),z=pos.getZ(i);
    pos.setXYZ(i,x*(1+.14*z),y+.12*x*z,z*(1-.15*y));
  }
  geo.computeVertexNormals();
  // Retain some flat facets without turning every chip into a sharp crystal.
  const normal=geo.attributes.normal,n=new T.Vector3(),v=new T.Vector3();
  for(let i=0;i<pos.count;i++){
    n.fromBufferAttribute(normal,i).lerp(v.fromBufferAttribute(pos,i),.54).normalize();
    normal.setXYZ(i,n.x,n.y,n.z);
  }
  const mesh=new T.InstancedMesh(geo,new T.MeshStandardMaterial({roughness:.91}),stones.length);
  const matrix=new T.Matrix4(),scale=new T.Vector3(),color=new T.Color();
  stones.forEach(({x,z,r},i)=>{
    const h=.0025+rand()*.0038;
    matrix.makeRotationY(rand()*Math.PI*2).scale(scale.set(r,h,r*(.62+rand()*.38)));
    matrix.setPosition(x,ECO_BED-.0005,z);
    mesh.setMatrixAt(i,matrix);
    mesh.setColorAt(i,color.setHex(stoneTones[Math.floor(rand()*stoneTones.length)]).multiplyScalar(.82+rand()*.34));
  });
  mesh.name='EKO gravel chips';
  mesh.receiveShadow=true;
  mesh.computeBoundingSphere();
  return mesh;
}

// Scatter roots only inside the actual paving footprint and the mould's
// openings. Group fine blades around a common root, leaving bare pockets.
function tufts(surface,id){
  const rand=random(75567),positions=[],colors=[],indices=[];
  const [xmin,xmax,zmin,zmax]=surface.bounds;
  const dark=new T.Color('#344821'),mid=new T.Color('#719237'),light=new T.Color('#a4b958');
  const count=Math.ceil((xmax-xmin)*(zmax-zmin)*72);
  for(let t=0;t<count;t++){
    const x=xmin+rand()*(xmax-xmin),z=zmin+rand()*(zmax-zmin);
    if(!surface.contains(x,z)||!isGardenOpening(x,z,.008,id))continue;
    if(!insideYard(surface,x,z,.02))continue;
    const blades=5+Math.floor(rand()*6),height=.015+rand()*.014,shade=.76+rand()*.38;
    for(let k=0;k<blades;k++){
      const angle=rand()*Math.PI*2,dx=Math.cos(angle),dz=Math.sin(angle);
      const h=height*(.72+rand()*.32),w=.00075+rand()*.0008;
      const spread=.001+rand()*.0025,bend=spread+h*(.15+rand()*.36);
      const tx=x+dx*bend,tz=z+dz*bend;
      if(!surface.contains(tx,tz)||!isGardenOpening(tx,tz,.001,id))continue;
      const add=(offset,y,width,tone)=>{
        positions.push(x+dx*offset-dz*width,ECO_BED+y,z+dz*offset+dx*width);
        colors.push(tone.r*shade,tone.g*shade,tone.b*shade);
      };
      const n=positions.length/3,lean=spread+(bend-spread)*.28;
      add(spread,-.001,-w,dark);add(spread,-.001,w,dark);
      add(lean,h*.62,-w*.61,mid);add(lean,h*.62,w*.61,mid);
      add(bend,h,0,light);
      indices.push(n,n+1,n+2,n+1,n+3,n+2,n+2,n+3,n+4);
    }
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  geo.setIndex(indices);geo.computeVertexNormals();geo.computeBoundingSphere();
  const grass=new T.Mesh(geo,new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:.95}));
  grass.name='EKO grass tufts';
  grass.receiveShadow=true;
  return grass;
}

export function createEcoDetails(surface,id,kerbTarget){
  return {gravel:pebbles(surface,id,kerbTarget),grass:tufts(surface,id)};
}
