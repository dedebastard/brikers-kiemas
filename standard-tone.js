// Keep the Abrasive photograph in close view. At distance, only reduce
// broad luminance patterns and random tint on flat Abrasive paver faces.
export function enableStandardTone(material) {
  const enabled = material.userData.standardToneEnabled = {value: 0};
  const floor = material.userData.standardToneFloor = {value: 0};
  const compile = material.onBeforeCompile;
  const cacheKey = material.customProgramCacheKey();
  material.onBeforeCompile = function (shader, renderer) {
    compile.call(this, shader, renderer);
    shader.uniforms.standardToneEnabled = enabled;
    shader.uniforms.standardToneFloor = floor;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vStandardPaverTop;')
      .replace('#include <color_vertex>', '#include <color_vertex>\nvStandardPaverTop = step(0.95, normal.y);');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float standardToneEnabled;
        uniform float standardToneFloor;
        varying float vStandardPaverTop;`)
      .replace('#include <color_fragment>', `
        vec3 standardPhotoColor = diffuseColor.rgb;
        #include <color_fragment>
        #ifdef USE_MAP
          if (standardToneEnabled > 0.5) {
            float fade = max(standardToneFloor, smoothstep(2.4, 5.4, length(vViewPosition)));
            if (fade > 0.0) {
              // The 1728 × 1152 photos have a small-scale grain layer and
              // broad tone changes. Read the latter at a coarse mip level.
              vec3 lumaWeights = vec3(0.2126, 0.7152, 0.0722);
              float localTone = dot(textureLod(map, vMapUv, 7.0).rgb, lumaWeights);
              float meanTone = dot(textureLod(map, vec2(0.5), 10.0).rgb, lumaWeights);
              float ratio = clamp(meanTone / max(localTone, 0.004), 0.74, 1.36);
              diffuseColor.rgb = mix(diffuseColor.rgb, standardPhotoColor,
                0.46 * fade * vStandardPaverTop);
              diffuseColor.rgb *= mix(1.0, ratio, 0.55 * fade);
            }
          }
        #endif
      `);
  };
  material.customProgramCacheKey = () => cacheKey + ':standard-distance-tone';
}
