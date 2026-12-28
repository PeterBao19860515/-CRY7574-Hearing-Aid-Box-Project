// Read-only HTML attachments in Daily tests. Never navigate the workspace to uploaded HTML.
// Only pinned local report renderers run, with no workspace origin, storage or network access.
window.DailyReport=(()=>{
  'use strict';
  const supports=f=>f.kind==='raw'&&/\.html?$/i.test(f.name);
  const isTable=f=>supports(f)&&/交互表格|interactive[ _-]+table/i.test(f.name);
  const tables=new Set([
    '67a5d4f27fce71324abf605396b9638756dffa772d5d4b0040a1d6badaf14cb6',
    'e5c42c974f4eec12a0ae19be7099547a8df0c7dd648ec24016f10459619595c2'
  ]);
  const daily='cbd1d415a83f259d4bd340b672640110703cce982ff700ed2cb539cec336c2ad';
  const plotly='8a460dfa469acb0b9361e8b9ad522ff7be084c85301751a72bc61bff8588046d';
  const archived='d08c14e36ccf621ca7b6c16167c07ae659803db0a84f8b607c604a510ae9a7a0';
  const linear=new Set([
    '92c6835371c1a47dbdb9486e6461a7e6115fab59764535f8dd3eaad52c2f10c3',
    '43a776c2fe1e07c6e9306f316a1aaee37a7af873990451171c3cdbfca574a225'
  ]);
  async function digest(text){
    const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text));
    return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
  }
  // The generator varies only the printed byline, dates and numeric trend scales.
  // Match bounded data in known contexts. Any other code change needs a new review.
  function normalize(source){
    return source.replace(/<span>\d{4}-\d{2}-\d{2}(?:　 \/ 　[\p{L}\p{M}\p{N} .·_()（）-]{1,32})?<\/span>/gu,'<span>#byline</span>')
      .replace(/CRY7574_\d{8}_/g,'CRY7574_#date_').replace(/\d{4}-\d\d-\d\d/g,'#date')
      .replace(/trend\?\{"log":false,"lo":0,"hi":[\d.e+-]+,"ticks":\[[\d.,e+-]+\],"labels":\[[\d.",e+-]+\],"guides":\[\]\}:axis/g,'trend?#scale:axis');
  }
  async function renderer(scripts){
    if(!crypto.subtle||!scripts.length||scripts.length>2)return '';
    const app=scripts.at(-1);
    if(app.length>150000)return '';
    const id=await digest(app);
    if(scripts.length===1){
      if(id===daily)return 'daily';
      // Older interactive tables pass a JSON value to a single, reviewed renderer.
      const end=app.indexOf(')({"grid":')+1;
      if(!end||!app.endsWith(');')||!tables.has(await digest(app.slice(0,end))))return '';
      const input=JSON.parse(app.slice(end+1,-2));
      const json=JSON.stringify(input).replaceAll('<','\\u003c');
      scripts[0]=app.slice(0,end)+'(JSON.parse('+JSON.stringify(json)+'));';
      return 'table';
    }
    if(await digest(scripts[0])!==plotly)return '';
    return id===archived||linear.has(await digest(normalize(app)))?'linear':'';
  }
  function relay(source,mode,token){
    // Opaque child frames cannot reliably download blob URLs. The parent validates all exports.
    const post="parent.postMessage({type:'report-export',token:'"+token+"',file,blob:data},'*');return;";
    if(mode==='linear'){
      const fn='function download(file,data){';
      return source.replace(fn,()=>fn+post);
    }
    if(mode==='table'){
      return source.replace('const uri=URL.createObjectURL(new Blob(', 'const data=new Blob(')
        .replace(/\)\);\n   a\.href=uri;a\.download=(.+?);document\.body\.appendChild\(a\);.*/,(_,name)=>");const file='CRY7574_'+"+name+";"+post);
    }
    const fn="const saveBlob=(data,name,type='text/html;charset=utf-8')=>{";
    return source.replace(fn,()=>fn+"if(type.startsWith('text/csv')){const file=name;data=new Blob([data],{type});"+post+"}");
  }
  function validExport(data){
    const {blob,file}=data;
    if(!(blob instanceof Blob)||!blob.size||blob.size>20*1024*1024||typeof file!=='string')return false;
    if(!/^CRY7574_[^<>:/\\|?*\u0000-\u001f"\u007f]{1,210}\.(csv|png)$/i.test(file))return false;
    return blob.type.split(';')[0]===(/\.csv$/i.test(file)?'text/csv':'image/png');
  }
  async function prepare(raw,token){
    // Detached document: resource elements never enter the application DOM.
    const doc=document.implementation.createHTMLDocument('');
    doc.documentElement.innerHTML=raw;
    const js=[],data=doc.querySelector('script#reportData[type="application/json"]');
    const json=data?.textContent;
    for(const s of doc.querySelectorAll('script')){
      if(s!==data)js.push(s.textContent);
      s.remove();
    }
    const kind=await renderer(js);
    const mode=(kind==='table'||json)?kind:'';
    const nonce=crypto.randomUUID().replaceAll('-','');
    doc.querySelectorAll('base,link,meta,iframe,object,embed,frame,frameset,portal,template,applet,noscript,foreignObject').forEach(n=>n.remove());
    for(const n of doc.querySelectorAll('*')){
      for(const a of [...n.attributes]){
        const key=a.localName.toLowerCase();
        if(key.startsWith('on')||['srcdoc','nonce','srcset','action','formaction','ping','autofocus','target','download'].includes(key)
          ||(key==='href'&&!a.value.startsWith('#'))||(key==='src'&&!/^data:image\/(?:png|gif|jpeg|webp);base64,/i.test(a.value)))
          n.removeAttributeNode(a);
      }
    }
    const csp=doc.createElement('meta');
    csp.httpEquiv='Content-Security-Policy';
    csp.content="default-src 'none'; base-uri 'none'; form-action 'none'; style-src 'unsafe-inline'; "+
      "img-src data: blob:; font-src data:; script-src "+(mode?"'nonce-"+nonce+"'":"'none'")+"; script-src-attr 'none'";
    const viewport=doc.createElement('meta');
    viewport.name='viewport';viewport.content='width=device-width,initial-scale=1';
    doc.head.prepend(csp,viewport);
    if(mode){
      // Re-serialize inert data, then add only the reviewed code with a per-preview nonce.
      if(mode!=='table'){
        const content=doc.createElement('script');content.type='application/json';content.id='reportData';
        content.textContent=JSON.stringify(JSON.parse(json)).replaceAll('<','\\u003c');
        doc.body.append(content);
      }
      const append=code=>{
        const script=doc.createElement('script');script.setAttribute('nonce',nonce);script.textContent=code;
        doc.body.append(script);
      };
      const app=js.pop();
      if(js.length)append(js[0]);
      append(relay(app,mode,token)+"\n;parent.postMessage({type:'report-ready',token:'"+token+"'},'*');");
    }else{
      doc.querySelectorAll('input,button,textarea,select').forEach(n=>n.disabled=true);
      if(!doc.body.textContent.trim()&&!doc.body.querySelector('img,svg,table'))throw Error('Empty report');
    }
    return {html:'<!doctype html>'+doc.documentElement.outerHTML,mode,limited:!mode&&js.length>0};
  }
  function create({request,t,action,element,save}){
    const dialog=document.createElement('dialog');
    dialog.id='dailyReport';dialog.dataset.i18nIgnore='';dialog.setAttribute('aria-labelledby','dailyReportTitle');
    document.body.append(dialog);
    let current;
    function clean(){
      if(!current)return;
      clearTimeout(current.timer);
      if(current.url)URL.revokeObjectURL(current.url);
      window.removeEventListener('message',current.receive);
      current=null;dialog.replaceChildren();dialog.classList.remove('dr-wide');
    }
    dialog.addEventListener('close',()=>{if(!dialog.open)clean();});
    async function open(row,file){
      if(dialog.open||!supports(file))return;
      clean();
      const session=current={},token=crypto.randomUUID();
      const head=element('div','','dr-head'),title=element('h2',file.name),close=action(t('关闭','Close'),()=>dialog.close());
      title.id='dailyReportTitle';title.title=file.name;
      const wide=action(t('展开','Expand'),()=>{
        const expanded=dialog.classList.toggle('dr-wide');
        wide.textContent=expanded?t('还原','Restore'):t('展开','Expand');
        wide.setAttribute('aria-pressed',String(expanded));
      });
      wide.setAttribute('aria-pressed','false');
      const download=action(t('下载原件','Download'),()=>save(file.name,session.blob));
      download.disabled=true;
      const recent=element('a','','dr-export');
      recent.hidden=true;recent.setAttribute('aria-live','polite');
      head.append(element('strong',isTable(file)?t('交互表格','Interactive table'):t('测试报告','Test report')),
        title,recent,download,wide,close);
      const note=element('div',t('正在加载报告…','Loading report…'),'dr-note');
      note.setAttribute('role','status');
      dialog.append(head,note);dialog.showModal();
      const active=()=>dialog.open&&current===session;
      const fail=()=>{
        if(!active())return;
        note.hidden=false;note.textContent=t('报告无法预览，请下载原件查看。','Preview unavailable. Download the original to view the report.');
      };
      try{
        const blob=await request('/api/daily-tests/'+row.id+'/'+file.id);
        if(!active())return;
        if(blob.size!==file.size||!blob.size||blob.size>20*1024*1024)throw Error('Invalid report size');
        session.blob=blob;download.disabled=false;
        const result=await prepare(await blob.text(),token);
        if(!active())return;
        const frame=document.createElement('iframe');
        frame.title=file.name;frame.referrerPolicy='no-referrer';
        frame.setAttribute('sandbox',result.mode?'allow-scripts allow-modals':'');
        if(result.mode){
          session.receive=e=>{
            if(!active()||e.source!==frame.contentWindow||e.origin!=='null'||e.data?.token!==token)return;
            if(e.data.type==='report-ready'){
              clearTimeout(session.timer);note.hidden=true;
            }else if(e.data.type==='report-export'&&validExport(e.data)){
              // Keep one real download link for embedded browsers that defer automatic downloads.
              if(session.url)URL.revokeObjectURL(session.url);
              session.url=URL.createObjectURL(e.data.blob);
              const ext=e.data.file.split('.').pop().toUpperCase();
              recent.href=session.url;recent.download=recent.title=e.data.file;
              recent.textContent=t('再次下载 '+ext,'Download '+ext+' again');
              recent.hidden=false;recent.click();
            }
          };
          window.addEventListener('message',session.receive);
          session.timer=setTimeout(fail,18000);
        }else{
          note.hidden=!result.limited;
          note.textContent=t('当前为静态预览。下载原件可查看完整功能。','Static preview. Download the original for the full report.');
        }
        frame.srcdoc=result.html;dialog.append(frame);
      }catch{fail();}
    }
    return {open,supports,isTable};
  }
  return {create};
})();
