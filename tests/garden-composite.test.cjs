const {test}=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const {chromium}=require('playwright');

test('garden paths follow the live frame without painting foliage or printing the original joints',async t=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,
    args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  t.after(()=>browser.close());
  const page=await browser.newPage();
  const errors=[];
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
  await page.route('https://studio.test/**',route=>{
    const file=new URL(route.request().url()).pathname;
    if(file==='/')return route.fulfill({contentType:'text/html',
      body:'<!doctype html><script type="importmap">{"imports":{"three":"/vendor/three.module.js","three/addons/":"/vendor/"}}</script>'});
    return route.fulfill({path:path.join(__dirname,'..',file),
      contentType:file.endsWith('.webp')?'image/webp':'text/javascript'});
  });
  await page.goto('https://studio.test/');
  const results=await page.evaluate(async()=>{
    const T=await import('three');
    const {loadGardenView,gardenCrop}=await import('./garden-view.js');
    const {QUADRO}=await import('./quadro-profile.js');
    const garden=await loadGardenView();
    garden.setKerb([[8.79623928,10.07005122,8.255066,-1.66439068]],QUADRO.quadro6);
    const renderer=new T.WebGLRenderer(),gl=renderer.getContext();
    const camera=new T.PerspectiveCamera();
    const checks=[];
    for(const [w,h] of [[1821,864],[900,750],[390,760]]){
      const crop=gardenCrop(w/h);
      renderer.setSize(w,h);
      garden.frame(camera,new T.Vector3(),w/h);
      const points=[[185,695,'path'],[446,451,'path'],[975,520,'path'],[1156,559,'path'],
        [1310,740,'drive'],[624,474,null],[704,328,null],[1085,590,null],[605,590,null]]
        .map(([x,y,zone])=>[(x+.5-crop.x)/crop.z,(y+.5-crop.y)/crop.w,zone,x,y])
        .filter(([u,v])=>u>0&&u<1&&v>0&&v<1);
      const frame=colour=>{
        renderer.setClearColor(colour);
        renderer.clear();
        garden.show(renderer);
        return points.map(([u,v])=>{
          const pixel=new Uint8Array(4);
          gl.readPixels(Math.floor(u*w),h-1-Math.floor(v*h),1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);
          return pixel[0]-pixel[2];
        });
      };
      const a=frame(0xff0000),b=frame(0x0000ff);
      for(const [i,[u,v,zone,x,y]] of points.entries()){
        checks.push({w,x,y,zone,hit:garden.hit(u,v),delta:a[i]-b[i]});
      }
      if(w===1821){
        // A featureless bright surface in direct sun may contain matte
        // grain, but should reveal no dark lines at the old photo pitch.
        frame(0xdddddd);
        const area=new Uint8Array(4*380*170);
        gl.readPixels(1390,40,380,170,gl.RGBA,gl.UNSIGNED_BYTE,area);
        let lo=255,hi=0;
        for(let i=1;i<area.length;i+=4){lo=Math.min(lo,area[i]);hi=Math.max(hi,area[i]);}
        checks.push({range:hi-lo});
      }
    }
    renderer.dispose();
    return checks;
  });
  assert.deepEqual(errors,[]);
  for(const sample of results){
    const note=JSON.stringify(sample);
    if('range' in sample){assert.ok(sample.range<12,note);continue;}
    assert.equal(sample.hit,sample.zone,note);
    assert.ok(sample.zone?sample.delta>140:Math.abs(sample.delta)<3,note);
  }
});
