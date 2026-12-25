// Compiled inside the portable runtime to share its one transaction and backup boundary.
const DAILY_PREFIX='daily-file:';
const dailyCloud=window.__CRYCloudTransport;
function dailyFormat(name){
  text(name,'Filename',200,true);
  if(/[\\/\u0000-\u001f\u007f]/.test(name)||!name.includes('.'))fail('Invalid filename');
  const ext=name.split('.').pop().toLowerCase();
  for(const [mime,type] of Object.entries(MEDIA_TYPES))
    if(type.extensions.includes(ext))return {mime,kind:type.kind};
  if(!/^(csv|tsv|txt|xlsx?|json|wav|zip|apx|approjx|apxproj|apx500|dat|mat|tdms|bin|xml|frd|uff|unv|pdf|html?)$/.test(ext))
    fail('Unsupported file. Use ZIP for other raw formats.');
  return {kind:'raw',mime:'application/octet-stream'};
}
function dailyFields(row){
  if(!dateValue(row.date))fail('Test date required');
  return {date:row.date,tester:text(row.tester,'Tester',80,true),title:text(row.title,'Test item',200,true),
    notes:text(row.notes,'Test notes',5000)};
}
function checkDailyFile(f){
  const format=dailyFormat(f.name);
  if(f.kind!==format.kind||f.mime!==format.mime||!Number.isSafeInteger(f.size)||f.size<1||
     f.size>(f.kind==='video'?VIDEO_LIMIT:LIMIT))fail('Invalid file or file size. Videos ≤50 MiB, other files ≤20 MiB.');
}
async function checkDailyBlob(f,blob){
  checkDailyFile(f);
  if(!blob||blob.size!==f.size)fail('Missing daily file');
  const bytes=new Uint8Array(await blob.arrayBuffer());
  if(f.kind!=='raw')mediaMagic(bytes,f.mime);
  if(await sha(bytes)!==f.sha256)fail('Daily file integrity check failed');
  return new Blob([bytes],{type:f.mime});
}
async function saveDailyCloudFile(f,blob){
  await dailyCloud.request('putDaily',{fileId:f.id,hash:f.sha256,blob});
}
async function dailyBlob(f){
  let blob;
  if(dailyCloud)blob=(await dailyCloud.request('getDaily',{fileId:f.id,hash:f.sha256,size:f.size})).blob;
  else blob=await new Promise((resolve,reject)=>{
    const r=database.transaction(STORE,'readonly').objectStore(STORE).get(DAILY_PREFIX+f.id);
    r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);
  });
  return checkDailyBlob(f,blob);
}
async function dailyRequest(parts,method,body){
  if(method==='GET'&&parts.length===4){
    const row=(await read()).dailyTests?.find(r=>r.id===parts[2]);
    const file=row?.files.find(f=>f.id===parts[3]);
    if(!file)fail('File no longer available');
    return dailyBlob(file);
  }
  if(method!=='POST'||parts.length!==2)fail('Invalid daily test request');
  const fields=dailyFields(body),files=body.files;
  if(!Array.isArray(files)||!files.length||files.length>20||files.reduce((n,f)=>n+f.size,0)>VIDEO_LIMIT)
    fail('Choose 1–20 files, up to 50 MiB per record.');
  const entries=[];
  for(const file of files){
    const f={id:id(),name:file.name,size:file.size,...dailyFormat(file.name)};
    checkDailyFile(f);
    if(entries.some(e=>e.f.name===f.name))fail('Duplicate filename');
    const bytes=new Uint8Array(await file.arrayBuffer());
    if(f.kind!=='raw')mediaMagic(bytes,f.mime);
    f.sha256=await sha(bytes);
    entries.push({f,blob:new Blob([bytes],{type:f.mime})});
  }
  if(dailyCloud)for(const {f,blob} of entries)await saveDailyCloudFile(f,blob);
  return transact((data,store)=>{
    if(data.dailyTests.length>=5000)fail('Daily test limit reached');
    const row={...fields,id:id(),createdAt:stamp(),files:entries.map(e=>e.f)};
    if(!dailyCloud)for(const {f,blob} of entries)store.put(blob,DAILY_PREFIX+f.id);
    data.dailyTests.unshift(row);
    log(data,'Daily test · '+row.date+' · '+row.title);
    return row.id;
  });
}
function dailyBytes(data){
  return data.dailyTests.reduce((n,row)=>n+row.files.reduce((k,f)=>k+4*Math.ceil(f.size/3)+19,0),0);
}
async function exportDaily(data){
  if(!data.dailyTests.length)return;
  if(new Blob([JSON.stringify(data)]).size+dailyBytes(data)>200*1024*1024)
    fail('Full backup exceeds 200 MiB. Download daily originals individually.');
  for(const row of data.dailyTests)for(const f of row.files)f.contentBase64=await encodeBlob(await dailyBlob(f));
}
async function validateDaily(data,remote){
  const ids=new Set(),blobs=new Map();
  if(!Array.isArray(data.dailyTests)||data.dailyTests.length>5000)fail('Invalid daily tests');
  function unique(k){if(!safeID(k)||ids.has(k))fail('Invalid daily ID');ids.add(k);}
  for(const row of data.dailyTests){
    unique(row.id);
    if(!Number.isFinite(Date.parse(row.createdAt))||typeof row.createdAt!=='string'||!Array.isArray(row.files)||
      !row.files.length||row.files.length>20)fail('Invalid daily test');
    const files=[];let total=0;
    for(const item of row.files){
      const {id,name,kind,mime,size,sha256}=item;
      const f={id,name,kind,mime,size,sha256};
      unique(id);checkDailyFile(f);
      if((total+=size)>VIDEO_LIMIT||typeof sha256!=='string'||!/^[a-f0-9]{64}$/.test(sha256))fail('Invalid daily attachment');
      if(!remote){
        const blob=await checkDailyBlob(f,new Blob([decode64(item.contentBase64,VIDEO_LIMIT)]));
        blobs.set(id,blob);
      }
      files.push(f);
    }
    const normalized={...dailyFields(row),id:row.id,createdAt:row.createdAt,files};
    for(const k of Object.keys(row))delete row[k];
    Object.assign(row,normalized);
  }
  return blobs;
}
async function restoreDaily(validated){
  if(!dailyCloud)return;
  for(const row of validated.data.dailyTests)for(const f of row.files){
    const blob=validated.dailyBlobs.get(f.id);
    f.id=id();
    await saveDailyCloudFile(f,blob);
  }
}
function replaceDailyFiles(store,validated){
  if(dailyCloud)return;
  store.delete(IDBKeyRange.bound(DAILY_PREFIX,DAILY_PREFIX+'\uffff'));
  for(const [key,blob] of validated.dailyBlobs)store.put(blob,DAILY_PREFIX+key);
}
