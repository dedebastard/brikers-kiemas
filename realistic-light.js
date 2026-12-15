import * as T from 'three';
import {splitTraceSun} from './afternoon-sky.js';

// Daylight for the realistic view without path tracing. The path-traced
// reference showed three gaps in the raster preview: most of the HDR sun
// lit the yard as unshadowed sky light, sun shadows had one fixed blur, and
// the windows' interiors were lit as if they were outdoors.

// Sixteen well-spread offsets (Vogel spiral). They are fixed rather than
// rotated per pixel, so the penumbra stays smooth instead of grainy.
const DISK='vec2(0.1768,0.0000),vec2(-0.2258,0.2068),vec2(0.0346,-0.3938),vec2(0.2846,0.3712),vec2(-0.5222,-0.0924),vec2(0.4947,-0.3147),vec2(-0.1655,0.6155),vec2(-0.3156,-0.6076),vec2(0.6846,0.2500),vec2(-0.7123,0.2940),vec2(0.3434,-0.7337),vec2(0.2537,0.8089),vec2(-0.7647,-0.4432),vec2(0.8971,-0.1972),vec2(-0.5475,0.7788),vec2(-0.1265,-0.9761)';

const HELPERS=`
	const vec2 SUN_DISK[ 16 ] = vec2[ 16 ]( ${DISK} );
	// Depth slope of the receiving surface in shadow-map space, so a wide kernel
	// does not shadow sloping ground or walls with themselves.
	vec2 sunReceiverSlope( vec3 coord ) {
		vec3 dx = dFdx( coord ), dy = dFdy( coord );
		float det = dx.x * dy.y - dx.y * dy.x;
		if ( abs( det ) < 1e-14 ) return vec2( 0.0 );
		vec2 slope = vec2( dx.z * dy.y - dx.y * dy.z, dx.x * dy.z - dy.x * dx.z ) / det;
		float len = length( slope );
		return len > 8.0 ? slope * ( 8.0 / len ) : slope;
	}
	float sunShadowLerp( sampler2D depths, vec2 size, vec2 uv, float compare ) {
		vec2 texel = 1.0 / size, p = uv * size - 0.5, f = fract( p );
		vec2 base = ( floor( p ) + 0.5 ) * texel;
		return mix(
			mix( texture2DCompare( depths, base, compare ), texture2DCompare( depths, base + vec2( texel.x, 0.0 ), compare ), f.x ),
			mix( texture2DCompare( depths, base + vec2( 0.0, texel.y ), compare ), texture2DCompare( depths, base + texel, compare ), f.x ),
			f.y );
	}
`;

// Percentage-closer soft shadows: find the occluders, then widen the filter with
// their distance, as the sun's disc does. shadowRadius holds the kernel radius in
// shadow-map UV per unit of normalised depth (see fitSunPenumbra). The kernel is
// capped at a few texels: wider kernels undersample leaf shadows and turn grainy.
const SOFT_SUN=`#elif defined( SHADOWMAP_TYPE_PCF_SOFT )
			vec2 texelSize = vec2( 1.0 ) / shadowMapSize;
			float zReceiver = shadowCoord.z;
			float maxRadius = 6.0 * texelSize.x;
			float searchRadius = clamp( zReceiver * shadowRadius, 1.5 * texelSize.x, maxRadius );
			float slopeBias = 1.5 * length( sunDepthSlope ) * texelSize.x;
			float blockerDepth = 0.0, blockers = 0.0;
			for ( int i = 0; i < 16; i ++ ) {
				vec2 offset = SUN_DISK[ i ] * searchRadius;
				float depth = unpackRGBAToDepth( texture2D( shadowMap, shadowCoord.xy + offset ) );
				#ifdef USE_REVERSED_DEPTH_BUFFER
					bool blocked = depth > zReceiver + dot( sunDepthSlope, offset ) + slopeBias;
				#else
					bool blocked = depth < zReceiver + dot( sunDepthSlope, offset ) - slopeBias;
				#endif
				if ( blocked ) { blockerDepth += depth; blockers += 1.0; }
			}
			if ( blockers > 0.0 ) {
				float radius = clamp( abs( zReceiver - blockerDepth / blockers ) * shadowRadius, texelSize.x, maxRadius );
				float lit = 0.0;
				for ( int i = 0; i < 16; i ++ ) {
					vec2 offset = SUN_DISK[ i ] * radius;
					#ifdef USE_REVERSED_DEPTH_BUFFER
						lit += sunShadowLerp( shadowMap, shadowMapSize, shadowCoord.xy + offset, zReceiver + dot( sunDepthSlope, offset ) + slopeBias );
					#else
						lit += sunShadowLerp( shadowMap, shadowMapSize, shadowCoord.xy + offset, zReceiver + dot( sunDepthSlope, offset ) - slopeBias );
					#endif
				}
				shadow = lit / 16.0;
			}
		`;

// Replace three's fixed 3×3 PCF soft filter. Call before any material compiles.
export function installSoftSunShadows(){
  const chunk=T.ShaderChunk.shadowmap_pars_fragment;
  const start=chunk.indexOf('#elif defined( SHADOWMAP_TYPE_PCF_SOFT )'),end=chunk.indexOf('#elif defined( SHADOWMAP_TYPE_VSM )',start);
  const head='\tfloat getShadow( sampler2D shadowMap,',frustum='\t\tbool inFrustum =';
  if(start<0||end<0||chunk.split(head).length!==2||chunk.split(frustum).length!==2)return false;
  T.ShaderChunk.shadowmap_pars_fragment=(chunk.slice(0,start)+SOFT_SUN+chunk.slice(end))
    .replace(head,HELPERS+head)
    .replace(frustum,'\t\t#ifdef SHADOWMAP_TYPE_PCF_SOFT\n\t\t\tvec2 sunDepthSlope = sunReceiverSlope( shadowCoord.xyz );\n\t\t#endif\n'+frustum);
  return true;
}

// Make the shadow frustum square (equal texels in both directions) and store the
// penumbra scale for a sun disc of the given angular radius in shadow.radius.
export function fitSunPenumbra(light,angularRadius=.01){
  const camera=light.shadow.camera;
  const cx=(camera.left+camera.right)/2,cy=(camera.top+camera.bottom)/2;
  const half=Math.max(camera.right-camera.left,camera.top-camera.bottom)/2;
  Object.assign(camera,{left:cx-half,right:cx+half,bottom:cy-half,top:cy+half});camera.updateProjectionMatrix();
  // Kernel radius = half the penumbra width = distance to the occluder × tan(angular radius).
  light.shadow.radius=(camera.far-camera.near)*Math.tan(angularRadius)/(2*half);
  light.shadow.needsUpdate=true;
}

// Luminance of the HDR sun's irradiance as the 4k file delivered it (its sun texels
// clip at the half-float limit, so it is half of what the 1k file gives). The view
// was matched to the path-traced reference with this sun on every device size.
const SUN_LUMINANCE=5.59;

// The photographed sun is a few very bright HDR texels. Through image-based
// lighting they became unshadowed sky light; move their light into the sun.
export function separateSunFromSky(scene,sun,hdr,sunLuminance=SUN_LUMINANCE){
  const split=splitTraceSun(hdr);if(!split)return false;
  const irradiance=split.irradiance,luminance=.2126*irradiance.r+.7152*irradiance.g+.0722*irradiance.b;
  if(luminance>0)irradiance.multiplyScalar(sunLuminance/luminance);
  const rgb=sun.color.clone().multiplyScalar(sun.intensity).add(irradiance.multiplyScalar(scene.environmentIntensity));
  const intensity=Math.max(rgb.r,rgb.g,rgb.b);
  sun.color.copy(rgb.multiplyScalar(1/intensity));sun.intensity=intensity;
  scene.environment=split.environment;
  return true;
}

// Window reveals are closed boxes: inside them only a little sky light arrives.
// scene.environmentIntensity overrides material.envMapIntensity, so these
// materials get the environment explicitly with a lower intensity.
export function dimInteriors(root,scene,share=.15){
  root.traverse(object=>{
    const material=object.material;
    if(!object.isMesh||!material?.isMeshStandardMaterial||!material.userData.interior)return;
    material.envMap=scene.environment;material.envMapIntensity=scene.environmentIntensity*share;material.needsUpdate=true;
  });
}

// The visible sky and trees: the 4k HDR with the same afternoonSky remap, baked to
// 8-bit sRGB (source/realism/bake-sky-backdrop.mjs): about 1.3 MB instead of 25 MB.
// The file stores linear values divided by BACKDROP_SCALE (only the sun clips), so
// scene.backgroundIntensity must be BACKDROP_SCALE. Lighting uses the small 1k HDR.
export const BACKDROP_SCALE=4;
export async function loadSkyBackdrop(url){
  const texture=await new T.TextureLoader().loadAsync(url);
  await texture.image.decode?.().catch(()=>{});
  texture.colorSpace=T.SRGBColorSpace;texture.mapping=T.EquirectangularReflectionMapping;
  texture.generateMipmaps=false;texture.minFilter=T.LinearFilter;
  return texture;
}

// Sky irradiance on level ground (linear RGB) from an equirectangular half-float environment.
export function skyIrradiance(texture){
  const {data,width,height}=texture.image,decode=T.DataUtils.fromHalfFloat,sum=[0,0,0];
  const dA=(Math.PI/height)*(2*Math.PI/width);
  for(let row=0;row<height/2;row++){
    const theta=(row+.5)/height*Math.PI,weight=Math.sin(theta)*Math.cos(theta)*dA;
    for(let x=0;x<width;x++){const i=(row*width+x)*4;for(let c=0;c<3;c++)sum[c]+=decode(data[i+c])*weight;}
  }
  return new T.Color(...sum);
}

// The photographed environment's lower half is a distant meadow in its own light. Walls,
// doors and window reveals beside the yard see the sunlit paving there instead: a
// traced view showed shaded reveals warm grey and the metal garage door mid grey,
// while with the meadow they went teal and black. This copy of the environment holds
// the light the sunlit yard sends back (irradiance × albedo / π) below the horizon,
// blending into the photographed horizon over the last few degrees.
export function createYardEnvironment(environment,{sun,sunElevation,skyScale,albedo}){
  const {data,width,height}=environment.image;
  const decode=T.DataUtils.fromHalfFloat,encode=T.DataUtils.toHalfFloat,out=data.slice();
  const ground=sun.color.clone().multiplyScalar(sun.intensity*Math.sin(sunElevation))
    .add(skyIrradiance(environment).multiplyScalar(skyScale))
    .multiply(albedo).multiplyScalar(1/Math.PI/skyScale);
  const rgb=[ground.r,ground.g,ground.b],blendDepth=T.MathUtils.degToRad(8);
  for(let row=Math.floor(height/2);row<height;row++){
    const below=((row+.5)/height-.5)*Math.PI,w=T.MathUtils.smoothstep(below,0,blendDepth);
    if(!w)continue;
    for(let x=0;x<width;x++){
      const i=(row*width+x)*4;
      for(let c=0;c<3;c++)out[i+c]=encode(decode(data[i+c])*(1-w)+rgb[c]*w);
    }
  }
  const texture=new T.DataTexture(out,width,height,T.RGBAFormat,T.HalfFloatType);
  texture.mapping=environment.mapping;texture.colorSpace=environment.colorSpace;
  texture.minFilter=texture.magFilter=T.LinearFilter;texture.generateMipmaps=false;texture.flipY=environment.flipY;
  texture.needsUpdate=true;
  return texture;
}

// House surfaces (not window interiors) take the yard environment. Set explicitly, the
// map ignores scene.environmentIntensity and rotation, so both are copied.
export function lightHouseFromYard(root,scene,environment){
  root.traverse(object=>{
    if(!object.isMesh)return;
    for(const material of Array.isArray(object.material)?object.material:[object.material]){
      if(!material?.isMeshStandardMaterial||material.userData.interior)continue;
      material.envMap=environment;material.envMapIntensity=scene.environmentIntensity;
      material.envMapRotation.copy(scene.environmentRotation);material.needsUpdate=true;
    }
  });
}

// Mean linear albedo of the yard the walls look down on: mostly the chosen paving (its
// photo's mean colour), partly lawn.
const albedos=new WeakMap();
const srgbToLinear=v=>v<=.04045?v/12.92:Math.pow((v+.055)/1.055,2.4);
const LAWN_ALBEDO=new T.Color(.05,.07,.025),PAVING_SHARE=.72;
export function yardAlbedo(texture){
  if(!albedos.has(texture)){
    const canvas=document.createElement('canvas');canvas.width=canvas.height=16;
    const context=canvas.getContext('2d',{willReadFrequently:true});
    context.drawImage(texture.image,0,0,16,16);
    const pixels=context.getImageData(0,0,16,16).data,sum=[0,0,0];
    for(let i=0;i<pixels.length;i+=4)for(let c=0;c<3;c++)sum[c]+=srgbToLinear(pixels[i+c]/255);
    const mean=new T.Color(sum[0]/256,sum[1]/256,sum[2]/256);
    albedos.set(texture,mean.multiplyScalar(PAVING_SHARE).add(LAWN_ALBEDO.clone().multiplyScalar(1-PAVING_SHARE)));
  }
  return albedos.get(texture).clone();
}
