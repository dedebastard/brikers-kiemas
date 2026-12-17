// Registration in native garden-view.webp pixels, independent of the screen
// crop. Each section gives x, far/near edges in the photograph and the
// corresponding y range INSIDE the projected 3D path, clear of the kerbs.
// The corner under the small tree connects the three runs.
const walks=[
  [ // Rear walk, behind the lawn
    [375,450,450,453,453],[469,441,463,458,464],[485,450,465,460,465],
    [620,468,483,473,480],[735,481,496,485,492],[845,497,513,496,504]
  ],
  [ // Gate to front steps. The kerb cuts diagonally across the entrance.
    [113,682,682,630,630],[185,668,725,619,667],[385,628,677,585,626],
    [615,582,622,546,579],[818,538,571,509,536],[852,530,562,503,529]
  ],
  [ // Landing below the steps, behind the tree
    [822,502,567,495,532],[872,501,557,499,525],[900,502,547,502,530],
    [925,504,540,521,533],[970,511,538,526,539],[1009,514,543,530,544],
    [1037,518,518,534,534]
  ],
  [ // Connection to the drive. The indented far edge follows the planter.
    [1009,529,543,537,544],[1116,547,569,542,556],
    [1189,557,584,550,565],[1190,561,584,552,565],[1209,562,579,554,568],
    [1255,566,571,559,564]
  ]
];

export const PATH_BOUNDS=[108,434,1156,296];
const [left,top,width,height]=PATH_BOUNDS;
const smooth=(a,b,v)=>{
  const t=Math.max(0,Math.min(1,(v-a)/(b-a)));
  return t*t*(3-2*t);
};

// Use the reference plate only to identify foreground foliage and the
// daylight on the path. Colour, finish, pattern and joints come from the
// same rendered frame as the driveway. Recompute only on plate load.
export function pathField(pixels){
  const field=new Uint8Array(width*height*4);
  for(const walk of walks)for(let k=1;k<walk.length;k++){
    const a=walk[k-1],end=walk[k];
    for(let x=a[0];x<end[0];x++){
      const t=(x+.5-a[0])/(end[0]-a[0]);
      const at=i=>a[i]+t*(end[i]-a[i]);
      const y0=at(1),y1=at(2),src0=at(3),src1=at(4);
      for(let y=Math.floor(y0)-2;y<=Math.ceil(y1)+2;y++){
        const i=((y-top)*width+x-left)*4;
        const r=pixels[i],g=pixels[i+1],b=pixels[i+2];
        // Keep stems, flower spikes and tree trunks in front of the paving.
        const neutral=1-smooth(4,13,Math.abs((r+b)*.5-g-1));
        const sunlit=(y>570 && x<830) || (y<490 && x<633);
        const concrete=(1-smooth(30,46,r-b))*smooth(-17,-6,r-b);
        // The open entrance has no planting in front of it. Replace the
        // photographed joints there even when they are as dark as leaves.
        const open=x<240 || (x<354 && y<661);
        const clear=open ? 1 : neutral*concrete*(sunlit ? smooth(85,140,g) : smooth(45,76,g));
        const edge=Math.min(y+.5-y0,y1-y-.5);
        const alpha=Math.round(255*clear*smooth(-.8,.8,edge));
        if(field[i]>alpha)continue;
        const v=Math.max(0,Math.min(1,(y+.5-y0)/Math.max(1,y1-y0)));
        const shift=Math.round((128+src0+(src1-src0)*v-y-.5)*256);
        // RG holds coverage and sunlight. BA packs the signed vertical
        // offset in 1/256 px units so it survives linear filtering.
        field[i]=alpha;
        field[i+1]=open ? 255 : Math.round(255*(.65*smooth(-9,23,r-b)+.35*smooth(86,175,g)));
        field[i+2]=shift>>8;
        field[i+3]=shift&255;
      }
    }
  }
  return field;
}

export function pathContains(field,x,y){
  const u=Math.floor(x)-left,v=Math.floor(y)-top;
  return u>=0 && u<width && v>=0 && v<height && field[4*(v*width+u)]>=128;
}
