// Balance the illumination of a repeating, opaque Signature photograph once,
// before generating either its mip levels or its relief. Work in linear light
// so averaging distant grains gives the same colour as averaging nearby ones.
const linear = Float32Array.from({length:256}, (_,i) => {
  const x = i / 255;
  return x <= .04045 ? x/12.92 : ((x+.055)/1.055)**2.4;
});
const encoded = Uint8ClampedArray.from({length:4097}, (_,i) => {
  const x = i / 4096;
  return 255 * (x <= .0031308 ? 12.92*x : 1.055*x**(1/2.4)-.055);
});

function gain(mean, local) {
  return Math.max(.65, Math.min(1.55, (mean+.004)/(local+.004)));
}

// A tent filter separates lighting from individual mineral faces. Sample the
// interior at both ends of a photo, so the dark and light edges do not bleed
// across the repeat before their exposure has been matched.
function axis(length, step) {
  const last = Math.max(1, Math.round(length / step));
  const cell = new Int32Array(length), fraction = new Float32Array(length);
  for (let i=0; i<length; i++) {
    const pos = (i+.5)*last/length;
    cell[i] = Math.floor(pos);
    fraction[i] = pos-cell[i];
  }
  return {count:last+1, cell, fraction};
}

export function balanceSignature(rgba, width, height, grainPixels) {
  const xGrid = axis(width, 3.5*grainPixels), yGrid = axis(height, 3.5*grainPixels);
  const stride = xGrid.count, size = stride*yGrid.count;
  const sum = new Float64Array(size), weight = new Float64Array(size);
  const cols = new Float64Array(width), rows = new Float64Array(height);
  for (let channel=0; channel<3; channel++) {
    let total = 0;
    rows.fill(0); cols.fill(0); sum.fill(0); weight.fill(0);
    // Remove row and column bias, including narrow stripes that would
    // survive a broad two-dimensional illumination correction.
    for (let y=0, i=channel; y<height; y++) {
      let row = 0;
      for (let x=0; x<width; x++, i+=4) {
        const value = linear[rgba[i]];
        cols[x] += value;
        row += value;
      }
      rows[y] = row;
      total += row;
    }
    const mean = total/(width*height);
    for (let x=0; x<width; x++) cols[x] = gain(mean, cols[x]/height);
    for (let y=0; y<height; y++) rows[y] = gain(mean, rows[y]/width);

    // Estimate the remaining broad patches of uneven lighting. Splitting
    // each pixel between four nodes avoids block boundaries in the result.
    for (let y=0, i=channel; y<height; y++) {
      const row = yGrid.cell[y]*stride, v = yGrid.fraction[y];
      for (let x=0; x<width; x++, i+=4) {
        const a = row+xGrid.cell[x], b = a+stride, u = xGrid.fraction[x];
        const value = linear[rgba[i]]*cols[x]*rows[y];
        const tl=(1-u)*(1-v), tr=u*(1-v), bl=(1-u)*v, br=u*v;
        sum[a]+=tl*value; sum[a+1]+=tr*value; sum[b]+=bl*value; sum[b+1]+=br*value;
        weight[a]+=tl; weight[a+1]+=tr; weight[b]+=bl; weight[b+1]+=br;
      }
    }
    for (let j=0; j<size; j++) sum[j] = gain(mean, sum[j]/weight[j]);
    for (let y=0, i=channel; y<height; y++) {
      const row = yGrid.cell[y]*stride, v = yGrid.fraction[y];
      for (let x=0; x<width; x++, i+=4) {
        const a = row+xGrid.cell[x], b = a+stride, u = xGrid.fraction[x];
        const top = sum[a] + u*(sum[a+1]-sum[a]);
        const bottom = sum[b] + u*(sum[b+1]-sum[b]);
        const value = linear[rgba[i]]*cols[x]*rows[y]*(top+v*(bottom-top));
        rgba[i] = encoded[Math.min(4096,Math.round(4096*value))];
      }
    }
  }
  return rgba;
}
