const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
(async()=>{
  fs.mkdirSync('frames',{recursive:true});
  const browser=await chromium.launch({args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-gpu-watchdog']});
  try {
    for(const [product,main,pattern] of [
      ['dekorBrikersModern','daile-signature-white-pearl','diagonal-bone'],
      ['dekorBrikersModern','signature-quartz','diagonal-bone'],
      ['osaka600Modern','signature-quartz','half'],
      ['soho600Modern','daile-signature-white-marble','diagonal-bone'],
      ['tile7PlusClassic','signature-white-pearl','quarter'],
      ['polo300','signature-quartz','half']
    ]) {
      const page=await browser.newPage({viewport:{width:1366,height:768}});
      const errors=[];
      page.on('pageerror',e=>errors.push(e.message));
      page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
      const origin='http://127.0.0.1:8000/';
      await page.route('**/*',r=>r.request().url().startsWith(origin)?r.continue():r.abort());
      await page.addInitScript(()=>{
        localStorage.setItem('brikers-analytics-consent-v1','denied');
        const raf=window.requestAnimationFrame.bind(window);
        window.requestAnimationFrame=fn=>{
          if(fn.name==='renderFrame'){window.stepRender=()=>fn(performance.now());return 0}
          return raf(fn)
        };
      });
      page.setDefaultTimeout(150000);
      await page.goto(origin+'?'+new URLSearchParams({product,main,pattern,kerb:'quadro8',border:'quadro-signature-black-marble'}),{waitUntil:'domcontentloaded'});
      await page.waitForFunction(()=>window.BrikersStudio?.selection()?.product && window.stepRender && document.querySelector('#loading').classList.contains('done'),null,{polling:250});
      console.log("loaded",product,main);
      const selection=await page.evaluate(()=>BrikersStudio.selection());
      assert.equal(selection.product.id,product);
      assert.deepEqual(selection.colours.map(c=>c.id),[main]);
      await page.waitForTimeout(500);
      const {frame,preview,error}=await page.evaluate(()=>{
        const c=document.querySelector('#scene'),gl=c.getContext('webgl2');
        stepRender();stepRender();stepRender();
        const crop=document.createElement('canvas');
        crop.width=c.width;
        crop.height=Math.round(.36*c.height);
        crop.getContext('2d').drawImage(c,0,crop.height-c.height);
        return {frame:c.toDataURL('image/png').split(',')[1],preview:crop.toDataURL('image/jpeg',.95).split(',')[1],error:gl.getError()};
      });
      assert.equal(error,0);assert.ok(frame.length>50000);assert.deepEqual(errors,[]);
      for(const part of preview.match(/.{1,3500}/g)) console.log('paving-preview '+product+'-'+main+' '+part);
      fs.writeFileSync('frames/'+product+'-'+main+'.png',Buffer.from(frame,'base64'));
      console.log(product,main,'rendered');
      await page.close();
    }
  } finally {await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
