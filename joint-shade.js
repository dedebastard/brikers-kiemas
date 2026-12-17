// Paver sides face each other across joints only a few millimetres wide, so little
// sun or sky reaches them. The shadow map is far too coarse to show that: sides
// facing the sun were lit brighter than the tops and broke up into white dots at a
// distance. Faces turned sideways get only part of the light, which also lets the
// joints read as thin darker lines between the pavers.
export const JOINT_WALL_LIGHT = .3;

export function enableJointShade(material) {
  if (material.userData.jointWallLight) return;
  const garden = material.userData.gardenJoint = {value: 0};
  const wallLight = material.userData.jointWallLight = {value: JOINT_WALL_LIGHT};
  const compile = material.onBeforeCompile;
  const cacheKey = material.customProgramCacheKey();
  material.onBeforeCompile = function (shader, renderer) {
    compile.call(this, shader, renderer);
    shader.uniforms.gardenJoint = garden;
    shader.uniforms.jointWallLight = wallLight;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float jointWallLight;\nuniform float gardenJoint;')
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>
        {
          // Bevels and tactile domes stay lit; only near-vertical faces are shaded.
          float jointUp = abs(inverseTransformDirection(nonPerturbedNormal, viewMatrix).y);
          float jointShade = mix(jointWallLight, 1.0, smoothstep(.25, .6, jointUp));
          // At the garden camera distance, the sun-facing lip and
          // the recessed joint often share a pixel. Shade both slopes
          // while keeping the flat surface and all other cameras intact.
          jointShade *= mix(1., .30 + .70 * smoothstep(.62, .96, jointUp), gardenJoint);
          reflectedLight.directDiffuse *= jointShade;
          reflectedLight.directSpecular *= jointShade;
          reflectedLight.indirectDiffuse *= jointShade;
          reflectedLight.indirectSpecular *= jointShade;
        }`);
  };
  material.customProgramCacheKey = () => cacheKey + '-joint-shade';
  material.needsUpdate = true;
}
