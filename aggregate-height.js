// Fit a periodic field of chips to the photo. Each jittered seed favours a
// nearby contrast peak, so both a light fleck and a dark fleck can be a crown.
// The two nearest weighted distances give the clearance to adjacent chips.
// This keeps individual rims even in a dense bed of touching stones.
function packChips(photo, width, height, diameter, abrasive) {
  let seed = 0x7d824bef;
  function random() {
    seed = (Math.imul(seed,1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  const cols = Math.max(1, Math.round(width / diameter));
  const rows = Math.max(1, Math.round(height / diameter));
  const sx = width / cols, sy = height / rows;
  const near = new Float32Array(photo.length).fill(4);
  const next = new Float32Array(photo.length).fill(4);
  const crown = new Float32Array(photo.length);
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      let x, y, score = -1;
      for (let k = 0; k < 3; k++) {
        const u = (col + random()) * sx, v = (row + random()) * sy;
        const value = photo[Math.floor(v)*width + Math.floor(u)] + .37*random();
        if (value > score) { x=u; y=v; score=value; }
      }
      const weight = .24 * random();
      const top = .63 + .34 * random();
      const tiltX = .4 * (random()-.5), tiltY = .4 * (random()-.5);
      const stretch = .82 + .4 * random(), skew = .45 * (random()-.5);
      // Scatter a local footprint, wrapping at both edges of the photograph.
      for (let j = Math.floor(y-1.35*sy); j <= y+1.35*sy; j++) {
        const start = ((j+height)%height) * width, dy = (j+.5-y)/sy;
        for (let i = Math.floor(x-1.35*sx); i <= x+1.35*sx; i++) {
          const index = start + (i+width)%width;
          const dx = (i+.5-x)/sx;
          const radius = dx*dx*stretch + dy*dy/stretch + skew*dx*dy;
          const distance = radius - weight;
          if (distance < near[index]) {
            next[index] = near[index];
            near[index] = distance;
            crown[index] = top - .38*radius + dx*tiltX + dy*tiltY;
          } else if (distance < next[index]) next[index] = distance;
        }
      }
    }
  }
  // Abrasive leaves more binder around the exposed faces. Signature chips
  // sit closer together, with small gaps and a rounded, worn shoulder.
  const gap = abrasive ? .09 : .025;
  for (let i = 0; i < photo.length; i++) {
    const fleck = photo[i];
    const clearance = next[i] - near[i] - gap + .11*(fleck-.5);
    const edge = Math.max(0, Math.min(1, clearance * 3.6));
    const face = Math.max(0, crown[i]) * edge * (2-edge);
    photo[i] = Math.min(1, .73*face + .27*fleck);
  }
}

// Contrast with the surrounding binder finds pale chips AND dark chips.
// A soft crown, rather than raw luminance, keeps dark mineral flecks raised.
// Input rows run down the photo. Store bottom-up for WebGL, with +V upwards.
export function reliefPixels(rgba, width, height, pitch, peak, grain, abrasive) {
  const count = width * height;
  const luma = new Float32Array(count), heights = new Float32Array(count);
  const packed = new Uint8Array(4 * count);
  for (let i = 0; i < count; i++) {
    luma[i] = .21 * rgba[4*i] + .72 * rgba[4*i+1] + .07 * rgba[4*i+2];
  }
  for (let y = 0; y < height; y++) {
    const row = y * width;
    const up = ((y+height-1) % height) * width, down = ((y+1) % height) * width;
    const above = ((y+height-3) % height) * width, below = ((y+3) % height) * width;
    for (let x = 0; x < width; x++) {
      const i = row+x, left = (x+width-1) % width, right = (x+1) % width;
      const west = (x+width-3) % width, east = (x+3) % width;
      const local = (4*luma[i] + luma[up+x] + luma[down+x] + luma[row+left] + luma[row+right]) / 8;
      const base = (luma[above+x] + luma[below+x] + luma[row+west] + luma[row+east]
        + luma[above+west] + luma[above+east] + luma[below+west] + luma[below+east]) / 8;
      const delta = local - base;
      const d = Math.abs(delta) * (delta < 0 ? .8 : 1);
      heights[i] = d*d / (d*d + 19*19);
    }
  }
  packChips(heights, width, height, grain/pitch, abrasive);
  if (abrasive) {
    // Larger patches of exposed aggregate in the Abrasive photos should
    // read as a single face. Compare their smooth cores to the surrounding
    // cement and lift the whole inclusion, retaining the fine surface pits.
    const reach = Math.round(1.35 * grain / pitch);
    for (let y = 0; y < height; y++) {
      const above = ((y+height-reach)%height)*width, below = ((y+reach)%height)*width;
      const up = ((y+height-1)%height)*width, down = ((y+1)%height)*width;
      for (let x = 0; x < width; x++) {
        const i = y*width+x;
        const l = (x+width-reach)%width, r = (x+reach)%width;
        const core = (luma[i]*2 + luma[up+x] + luma[down+x]
          + luma[x?i-1:i+width-1] + luma[x+1<width?i+1:i-width+1])/6;
        const surround = (luma[above+l]+luma[above+x]+luma[above+r]
          +luma[below+l]+luma[below+x]+luma[below+r]+luma[y*width+l]+luma[y*width+r])/8;
        const contrast = Math.abs(core-surround);
        const exposed = contrast*contrast / (contrast*contrast + 22*22);
        heights[i] += exposed * (1 - heights[i]) * .46;
      }
    }
  }
  const slope = peak / (2 * pitch);
  const encode = v => Math.round(128 + 127 * Math.max(-1, Math.min(1, v)));
  for (let y = 0; y < height; y++) {
    const up = ((y+height-1) % height) * width, down = ((y+1) % height) * width;
    for (let x = 0; x < width; x++) {
      const i = y * width + x, j = 4 * ((height-1-y)*width + x);
      const l = heights[x ? i-1 : i+width-1], r = heights[x+1 < width ? i+1 : i-width+1];
      const t = heights[up+x], b = heights[down+x], h = heights[i];
      packed[j] = encode((l-r)*slope);
      packed[j+1] = encode((b-t)*slope);
      packed[j+2] = Math.round(255*h);
      packed[j+3] = Math.round(255*Math.min(1, Math.max(0, (l+r+t+b)*.25 - h) + .46*Math.max(0, .54-h)));
    }
  }
  return packed;
}

// This dependency-free module also runs directly as a module worker.
if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {
  self.onmessage = ({data:{id,args}}) => {
    const pixels = reliefPixels(...args);
    self.postMessage({id, pixels}, [pixels.buffer]);
  };
}
