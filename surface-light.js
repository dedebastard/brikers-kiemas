import * as T from 'three';

// Both render paths sample the same continuous, metre-scaled field.
export const stoneZoneGLSL=`
float stoneHash(vec2 p){
  vec3 h=fract(vec3(p.xyx)*.1031);
  h+=dot(h,h.yzx+33.33);
  return fract((h.x+h.y)*h.z);
}
float stoneZone(vec2 metres){
  vec2 cell=floor(metres/8.0),f=fract(metres/8.0);
  f=f*f*(3.0-2.0*f);
  return 2.0*mix(mix(stoneHash(cell),stoneHash(cell+vec2(1,0)),f.x),
                 mix(stoneHash(cell+vec2(0,1)),stoneHash(cell+vec2(1)),f.x),f.y)-1.0;
}`;

export function createContactMap(house){
  const canvas=document.createElement('canvas');canvas.width=canvas.height=1024;
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='white';ctx.fillRect(0,0,1024,1024);
  ctx.scale(25.6,25.6);ctx.translate(20,20);ctx.lineCap='round';
  function edge(x,z,x2,z2,r,strength){
    for(let i=6;i>0;i--){
      ctx.lineWidth=r*i/3;ctx.strokeStyle='rgba(0,0,0,'+strength*(7-i)/21+')';
      ctx.beginPath();ctx.moveTo(x,z);ctx.lineTo(x2,z2);ctx.stroke();
    }
  }
  for(const [x,z,len,a] of house.info.kerbRuns)edge(x,z,x+len*Math.cos(a),z+len*Math.sin(a),.13,.45);
  // Threshold, front plinth and stair contacts from the supplied house plan.
  edge(7.86,.20,13.24,-.31,.24,.63);
  edge(7.60,.62,14.05,.02,.17,.50);
  edge(-7.8,.18,1.45,-.68,.18,.50);
  edge(1.84,.06,3.84,-.13,.13,.52);
  const map=new T.CanvasTexture(canvas);map.flipY=false;map.colorSpace=T.NoColorSpace;return map;
}

// Ground bounce: sunlight on the ground plus about a fifth more from the sky.
const YARD_BOUNCE=1.2;
const installed=new WeakSet();
export function applyGroundLighting(material,contact,stone=false){
  if(installed.has(material))return;installed.add(material);
  material.userData.stoneZone=stone;
  const previous=material.onBeforeCompile, key=material.customProgramCacheKey();
  material.customProgramCacheKey=()=>key+'-yard-contact-'+Number(stone)+(stone?'-bounce':'');
  material.onBeforeCompile=function(shader,renderer){
    previous.call(this,shader,renderer);
    shader.uniforms.yardContact={value:contact};
    shader.vertexShader='varying vec2 yardXZ;\n'+shader.vertexShader.replace('#include <project_vertex>',`#include <project_vertex>
      vec4 yardPosition=vec4(transformed,1.0);
      #ifdef USE_INSTANCING
        yardPosition=instanceMatrix*yardPosition;
      #endif
      yardXZ=(modelMatrix*yardPosition).xz;`);
    shader.fragmentShader='varying vec2 yardXZ;\nuniform sampler2D yardContact;\n'+stoneZoneGLSL+'\n'+shader.fragmentShader;
    shader.fragmentShader=shader.fragmentShader.replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
      vec3 yardGroundAlbedo=diffuseColor.rgb;
      vec2 contactUV=(yardXZ+20.0)/40.0;
      if(all(greaterThan(contactUV,vec2(0))) && all(lessThan(contactUV,vec2(1))))diffuseColor.rgb*=texture2D(yardContact,contactUV).r;
      `+(stone?'diffuseColor.rgb*=1.0+.07*stoneZone(yardXZ);':''));
    if(stone)shader.fragmentShader=shader.fragmentShader.replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
      roughnessFactor=clamp(roughnessFactor+.12*stoneZone(yardXZ),.045,1.0);`).replace('#include <lights_fragment_end>',`#include <lights_fragment_end>
      #if NUM_DIR_LIGHTS > 0
      {
        // Light bounced off the sunlit yard. Kerb sides and bevels turned away from the
        // sun see the ground as well as the sky; with sky light alone they went navy.
        // The neighbouring stones are taken as the ground (before the contact shading
        // near walls and kerbs), so dark finishes stay dark.
        vec3 yardUp=normalize(viewMatrix[1].xyz);
        float yardGroundView=.5-.5*dot(normal,yardUp);
        vec3 yardSunOnGround=directionalLights[0].color*saturate(dot(directionalLights[0].direction,yardUp));
        reflectedLight.indirectDiffuse+=yardGroundView*${YARD_BOUNCE.toFixed(3)}*yardSunOnGround*yardGroundAlbedo*BRDF_Lambert(material.diffuseColor);
      }
      #endif`);
  };
  material.needsUpdate=true;
}
