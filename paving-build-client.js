const CACHE_LIMIT=64*1024*1024;

function meshBytes(data){
 const buffers=new Set();
 let instances=0;
 for(const part of data.finishes??[data]){
  for(const key of ['positions','normals','uvs','colors'])buffers.add(part[key].buffer);
  for(const group of part.instanceGroups){
   buffers.add(group.template.positions.buffer);
   buffers.add(group.template.normals.buffer);
   instances+=group.instances.length;
  }
 }
 return [...buffers].reduce((size,buffer)=>size+buffer.byteLength,instances*96);
}

export function createPavingBuilder(triangles){
 let worker,active,waiting,workerInitialized=false,cacheBytes=0;
 const cache=new Map();
 try{
  // Module workers do not inherit index.html's import map. Keep the changed
  // worker imports versioned through to the Retro shapes and placements.
  worker=new Worker(new URL('./paving-worker.js?v=retro2',import.meta.url),{type:'module'});
  worker.onmessage=({data:{data,error}})=>finish(data,error);
  worker.onerror=()=>{
   worker?.terminate();worker=null;
   const job=waiting??active;
   if(waiting)active.resolve(null);
   waiting=null;active=null;
   if(job)start(job);
  };
 }catch{/* A restrictive host can still build without a worker. */}

 function finish(data,error){
  const job=active;active=null;
  if(!job)return;
  if(error)job.reject(new Error(error));
  else{
   const bytes=meshBytes(data);
   if(bytes<=CACHE_LIMIT){
    while(cacheBytes+bytes>CACHE_LIMIT||cache.size>=8){
     const oldest=cache.keys().next().value;
     cacheBytes-=cache.get(oldest).bytes;
     cache.delete(oldest);
    }
    cache.set(job.key,{data,bytes});
    cacheBytes+=bytes;
   }
   job.resolve(data);
  }
  if(waiting){const next=waiting;waiting=null;start(next);}
 }
 function start(job){
  active=job;
  if(worker){
   worker.postMessage(workerInitialized?{spec:job.spec}:{triangles,spec:job.spec});
   workerInitialized=true;
  }else{
   import('./paving-build.js').then(({buildPavingData})=>buildPavingData(triangles,job.spec))
    .then(data=>finish(data),error=>finish(null,error.message));
  }
 }
 return function build(spec){
  const key=JSON.stringify(spec);
  if(cache.has(key)){
   if(waiting){waiting.resolve(null);waiting=null;}
   const entry=cache.get(key);
   cache.delete(key);
   cache.set(key,entry);
   return Promise.resolve(entry.data);
  }
  if(active?.key===key){
   if(waiting){waiting.resolve(null);waiting=null;}
   return active.promise;
  }
  if(waiting?.key===key)return waiting.promise;
  let resolve,reject;
  const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});
  const job={key,spec,promise,resolve,reject};
  if(!active)start(job);
  else{if(waiting)waiting.resolve(null);waiting=job;}
  return promise;
 };
}
