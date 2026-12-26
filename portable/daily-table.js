// Read-only attachment viewer. Reuse the runtime's bounded, CRC-checked ZIP and XML readers.
// The viewer never evaluates formulas, renders file HTML or adds records to the workspace.
window.DailyTable=(()=>{
  'use strict';
  const supports=f=>f.kind==='raw'&&/\.(?:xlsx|csv|tsv)$/i.test(f.name);
  const maxCells=400000, maxColumns=512, maxRows=100000, pageSize=150;
  const invalid=()=>{throw Error('Unsupported table');};
  const number=v=>v!=null&&String(v).trim()!==''&&Number.isFinite(Number(v));
  const show=(v,d)=>number(v)?Number(v).toFixed(d):'—';
  const norm=s=>String(s??'').replace(/\s+/g,' ').trim();
  const level=name=>/^(\d+(?:\.\d+)?)\s*db(?:\s*spl)?$/i.exec(norm(name))?.[1];
  const measurement=s=>/\bM(?:easured)?\s*(\d+)\b/i.exec(norm(s))?.[1];
  const colName=n=>{let s='';for(++n;n;n=Math.floor((n-1)/26))s=String.fromCharCode(65+(n-1)%26)+s;return s;};

  function delimited(text,sep){
    const rows=[];let row=[],cell='',quoted=false,count=0;
    function push(){if(++count>maxCells||row.length>=maxColumns)invalid();row.push(cell);cell='';}
    function end(){push();if(rows.length>=maxRows)invalid();rows.push(row);row=[];}
    for(let i=0;i<text.length;i++){
      const c=text[i];
      if(quoted&&c==='"'&&text[i+1]==='"'){cell+='"';i++;}
      else if(c==='"'&&(quoted||!cell))quoted=!quoted;
      else if(!quoted&&c===sep)push();
      else if(!quoted&&/[\r\n]/.test(c)){if(c==='\r'&&text[i+1]==='\n')i++;end();}
      else cell+=c;
      if(cell.length>65536)invalid();
    }
    if(quoted)invalid();
    if(row.length||cell)end();
    return rows;
  }
  async function workbook(bytes,name){
    if(!/\.xlsx$/i.test(name)){
      const encoding=bytes[0]===255&&bytes[1]===254?'utf-16le':bytes[0]===254&&bytes[1]===255?'utf-16be':'utf-8';
      let s;
      try{s=new TextDecoder(encoding,{fatal:true}).decode(bytes);}
      catch{s=new TextDecoder('gb18030',{fatal:true}).decode(bytes);}
      const sep=/\.tsv$/i.test(name)?'\t':',';
      return [{name,read:()=>delimited(s,sep)}];
    }
    const read=await unzip(bytes);
    async function optional(path){
      try{return xml(await read(path));}
      catch(err){if(err.message==='Workbook component missing: '+path)return null;throw err;}
    }
    const book=xml(await read('xl/workbook.xml'));
    const rels=xml(await read('xl/_rels/workbook.xml.rels'));
    const paths=new Map(children(rels,'Relationship').filter(r=>r.getAttribute('TargetMode')!=='External'&&
      /\/worksheet$/.test(r.getAttribute('Type')||'')).map(r=>[r.getAttribute('Id'),r.getAttribute('Target')]));
    const strings=children(await optional('xl/sharedStrings.xml')||{},'si').map(v=>v.textContent);
    const styles=await optional('xl/styles.xml')||{};
    const fmt=new Map(children(child(styles,'numFmts')||{},'numFmt').map(v=>[v.getAttribute('numFmtId'),v.getAttribute('formatCode')]));
    const codes=children(child(styles,'cellXfs')||{},'xf').map(v=>v.getAttribute('numFmtId'));
    const is1904=/^(1|true)$/.test(child(book,'workbookPr')?.getAttribute('date1904'));
    function value(c){
      const type=c.getAttribute('t'),v=child(c,'v')?.textContent;
      if(type==='inlineStr')return child(c,'is')?.textContent||'';
      if(v==null||v==='')return child(c,'f')?'—':'';
      if(type==='s'){if(!/^\d+$/.test(v)||strings[Number(v)]==null)invalid();return strings[Number(v)];}
      if(type==='b')return v==='1'?'TRUE':'FALSE';
      if((type&&type!=='n')||!number(v))return v;
      // Keep raw numeric strings. Interpret date/time cells using the workbook's number formats.
      const id=codes[Number(c.getAttribute('s')||0)],mask=(fmt.get(id)||'').replace(/"[^"]*"|\\.|_.|\[[^\]]*\]/g,'');
      const date=[14,15,16,17,22].includes(Number(id))||/[yd]/i.test(mask);
      const time=[18,19,20,21,22,45,46,47].includes(Number(id))||/[hs]/i.test(mask);
      if((date||time)&&Number(v)>=0&&Number(v)<2957000){
        const days=Number(v)-(is1904?24107:(Number(v)<60?25568:25569));
        const iso=new Date(Math.round(days*86400)*1000).toISOString();
        return [date?iso.slice(0,10):'',time?iso.slice(11,19):''].filter(Boolean).join(' ');
      }
      return v;
    }
    async function sheet(path){
      const root=xml(await read(path)),rows=[];
      let cells=0,chars=0,previous=0;
      for(const row of children(child(root,'sheetData')||{},'row')){
        const data=[];let rowId=Number(row.getAttribute('r')||previous+1);
        if(!Number.isSafeInteger(rowId)||rowId<=previous||rowId>maxRows)invalid();
        previous=rowId;
        for(const cell of children(row,'c')){
          if(++cells>maxCells)invalid();
          const match=/^([A-Z]{1,3})([1-9]\d*)$/.exec(cell.getAttribute('r')||'');
          if(!match||Number(match[2])!==rowId)invalid();
          let col=0;for(const c of match[1])col=col*26+c.charCodeAt(0)-64;
          if(col>maxColumns||data[col-1]!==undefined)invalid();
          const raw=value(cell);if(raw.length>65536||(chars+=raw.length)>20000000)invalid();
          data[col-1]=raw;
        }
        if(data.some(v=>norm(v))){data.sourceRow=rowId;rows.push(data);}
      }
      return rows;
    }
    const sheets=[];
    for(const s of children(child(book,'sheets')||{},'sheet')){
      if(!['visible',''].includes(s.getAttribute('state')||''))continue;
      const target=paths.get(s.getAttribute('r:id')||s.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships','id'));
      if(!target)continue;
      const path=target.startsWith('/')?target.slice(1):'xl/'+target;
      if(!path.startsWith('xl/')||path.split('/').includes('..'))invalid();
      sheets.push({name:s.getAttribute('name')||'Sheet',read:()=>sheet(path)});
    }
    if(!sheets.length)invalid();
    return sheets;
  }

  // Recognise only explicit run IDs with matched SPL / THD columns. Never infer a run
  // from worksheet position or fill in a missing run. Other layouts use the raw grid.
  function pairing(rows){
    const index=rows.findIndex(r=>r.some(v=>/^hz$/i.test(norm(v)))&&r.some(v=>measurement(v)));
    if(index<1)return;
    const hdr=rows[index],bands=rows[index-1],hz=hdr.findIndex(v=>/^hz$/i.test(norm(v)));
    const fr=bands.findIndex(v=>/dB\s*SPL|频率响应|frequency response/i.test(v));
    const thd=bands.findIndex(v=>/THD|总谐波失真/i.test(v));
    if(fr<=hz||thd<=fr||thd-fr>24||!bands[thd].match(/[%％]/))return;
    const runs=[],seen=new Set();
    for(let i=0;i<thd-fr;i++){
      const id=measurement(hdr[fr+i]),other=measurement(hdr[thd+i]);
      if(id!==other||id&&seen.has(id))return;
      if(id){seen.add(id);runs.push({id,run:i+1,fr:fr+i,thd:thd+i});}
    }
    const data=rows.slice(index+1).filter(r=>number(r[hz])&&+r[hz]>0);
    if(!runs.length||!data.length||data.some((r,i)=>i&&+r[hz]<=+data[i-1][hz]))return;
    return {hz,runs,data};
  }
  function overview(rows,sheets){
    const n=rows.findIndex(r=>r.some(v=>/dB\s*SPL/i.test(v))&&r.some(v=>/THD/i.test(v))&&r.some(v=>/第\s*1\s*次|Run\s*1/i.test(v)));
    if(n<0)return;
    const start=rows[n].findIndex(v=>/声压级|level|^SPL/i.test(norm(v)));
    if(start<0)return;
    let count=0;
    while(/第\s*\d+\s*次|Run\s*\d+/i.test(rows[n][start+count+1]))count++;
    if(!count||count>24||!/1\s*kHz/i.test(rows[n][start+count+2])||!/THD/i.test(rows[n][start+count+3]))return;
    const entries=[];
    for(const row of rows.slice(n+1)){
      if(!number(row[start]))break;
      const matches=sheets.filter(s=>level(s.name)===String(row[start]));
      if(matches.length!==1)return;
      const ids=Array.from({length:count},(_,i)=>norm(row[start+1+i]));
      if(ids.some(id=>id&&!/^\d+$/.test(id)))return;
      entries.push({sheet:matches[0],ids,values:row.slice(start+count+1,start+count+4)});
    }
    return entries.length?{entries,count,notes:rows.slice(n+1+entries.length).filter(r=>r[start]&&r[start+1])
      .map(r=>[r[start],r[start+1]])}:null;
  }

  function create({request,t,action,element:el}){
    const dialog=el('dialog','');dialog.id='dailyData';dialog.dataset.i18nIgnore='';
    dialog.setAttribute('aria-labelledby','dailyDataTitle');document.body.append(dialog);
    const button=(s,fn,cls)=>{const b=action(s,fn);if(cls)b.className=cls;return b;};
    const div=cls=>el('div','',cls);
    const pressed=(b,on)=>b.setAttribute('aria-pressed',String(on));
    const runLabel=i=>t('第 '+i+' 次','Run '+i);
    const rowOf=(parent,items,head=false)=>{
      const tr=el('tr','');
      for(const v of items){
        const td=el(head?'th':'td','');
        if(head)td.scope='col';
        if(v?.nodeType)td.append(v);else td.textContent=v??'';
        tr.append(td);
      }
      parent.append(tr);return tr;
    };
    function grid(parent,headers,name){
      const wrap=div('dt-scroll'),table=el('table',''),thead=el('thead',''),tbody=el('tbody','');
      table.setAttribute('aria-label',name);wrap.tabIndex=0;
      rowOf(thead,headers,true);table.append(thead,tbody);wrap.append(table);parent.append(wrap);
      return tbody;
    }
    function pagination(parent,items,draw,limit=pageSize){
      let page=0;
      const nav=div('dt-page'),info=el('span','');
      const prev=button(t('上一页','Previous'),()=>{page--;render();});
      const next=button(t('下一页','Next'),()=>{page++;render();});
      nav.append(prev,info,next);parent.append(nav);
      function render(){
        const first=page*limit,stop=Math.min(first+limit,items.length);
        info.textContent=(stop?first+1:0)+'–'+stop+' / '+items.length;
        prev.disabled=page===0;next.disabled=stop>=items.length;
        draw(items.slice(first,stop),first);
      }
      nav.hidden=items.length<=limit;render();
    }

    function raw(parent,rows,name){
      parent.replaceChildren();
      if(!rows.length){parent.append(el('p',t('工作表为空。','Empty worksheet.')));return;}
      const width=rows.reduce((n,r)=>Math.max(n,r.length),0);
      const bar=div('dt-tools'),content=div('dt-sheet'),query=el('input',''),count=el('span','');
      query.type='search';query.placeholder=t('查找单元格内容','Find a cell');query.setAttribute('aria-label',query.placeholder);
      bar.append(query,count);parent.append(bar,content);
      const indexed=rows.map((r,i)=>({r,n:r.sourceRow||i+1}));
      function filter(){
        const q=query.value.trim().toLowerCase(),data=q?indexed.filter(o=>o.r.some(v=>String(v).toLowerCase().includes(q))):indexed;
        count.textContent=data.length+t(' 行',' rows');
        content.replaceChildren();
        const body=grid(content,['#',...Array.from({length:width},(_,i)=>colName(i))],name);
        body.parentElement.className='dt-raw';
        pagination(content,data,(chunk)=>{
          body.replaceChildren();body.closest('.dt-scroll').scrollTop=0;
          for(const {n,r} of chunk)rowOf(body,[n,...Array.from({length:width},(_,i)=>r[i]??'')]);
        },Math.min(pageSize,Math.floor(6000/(width+1))));
      }
      query.oninput=filter;filter();
    }

    function summary(parent,model,jump){
      const {entries,count,notes}=model;
      parent.append(el('p',t('点声压级查看整组，点测量编号查看单次频响和 THD。空位表示未提供数据。',
        'Choose a level for all runs or a measurement for its response and THD. A dash means no data.'),'dt-hint'));
      const body=grid(parent,[t('声压级','Level'),...Array.from({length:count},(_,i)=>runLabel(i+1)),
        t('组数','Runs'),t('1 kHz 均值','Mean at 1 kHz')+' (dB SPL)',t('平均 THD','Mean THD')+' (%)'],t('分组总览','Overview'));
      for(const entry of entries){
        const {sheet,ids,values}=entry;
        const cells=ids.map((id,i)=>{
          if(!id)return '—';
          const b=button('M'+id,()=>jump(sheet,id),'dt-id');
          b.setAttribute('aria-label',sheet.name+' · '+runLabel(i+1)+' · M'+id);return b;
        });
        rowOf(body,[button(sheet.name,()=>jump(sheet),'dt-level'),...cells,values[0],show(values[1],3),show(values[2],3)]);
      }
      if(notes.length){
        const details=el('details','');details.append(el('summary',t('取数说明','Measurement notes')));
        for(const [title,note] of notes){const p=el('p','');p.append(el('strong',title+'　'),el('span',note));details.append(p);}
        parent.append(details);
      }
    }

    function traces(parent,model,initial,name){
      const {data,runs,hz}=model;
      if(initial&&!runs.some(r=>r.id===initial)){
        parent.append(el('p',t('编号与工作表不一致，请查看原始单元格。','Run ID differs from this worksheet. Check the source cells.')));return;
      }
      const chosen=new Set(initial?[initial]:runs.map(r=>r.id)),bar=div('dt-tools'),display=div('dt-tools');
      const chart=div('dt-chart'),result=div('dt-sheet'),hint=el('span','','dt-count');
      let mode='table';
      const colors=['#2265bf','#c54c04','#00855f','#814bcc','#c03663'];
      const names={table:t('数据表','Table'),fr:t('频响','Response'),thd:'THD'};
      const modes=Object.entries(names).map(([key,label])=>{
        const b=button(label,()=>{mode=key;render();});display.append(b);return {b,key};
      });
      const all=button(t('全部测量','All runs'),()=>{for(const r of runs)chosen.add(r.id);render();});
      bar.append(all);
      const options=runs.map((r,i)=>{
        const b=button(runLabel(r.run)+' · M'+r.id,()=>{
          if(chosen.size===runs.length||!chosen.has(r.id)) {
            if(chosen.size===runs.length)chosen.clear();
            chosen.add(r.id);
          }else if(chosen.size>1)chosen.delete(r.id);
          render();
        },'dt-series');
        b.style.setProperty('--dt-color',colors[(r.run-1)%colors.length]);bar.append(b);
        return b;
      });
      hint.setAttribute('aria-live','polite');display.append(hint);
      parent.append(bar,display,chart,result);
      const headers=(active,key)=>active.map(r=>(key==='fr'?'SPL':'THD')+' · M'+r.id+'\n'+(key==='fr'?'dB SPL':'%'));
      const precise=(v,d)=>{
        if(!number(v))return v||'—';
        const s=el('span',show(v,d));s.title=String(v);return s;
      };
      function plot(active){
        const w=960,h=217,x0=72,x1=w-24,y0=16,y1=h-34;
        const unit=mode==='fr'?'dB SPL':'%';
        const axis=el('div',names[mode]+' ('+unit+')   ·   '+t('频率','Frequency')+' (Hz)','dt-axis');
        const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
        svg.setAttribute('viewBox','0 0 '+w+' '+h);svg.setAttribute('role','img');
        svg.setAttribute('aria-label',axis.textContent+' '+active.map(r=>'M'+r.id).join(', '));
        const mark=(tag,attrs,value)=>{
          const n=document.createElementNS(svg.namespaceURI,tag);
          for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);
          if(value!=null)n.textContent=value;
          svg.append(n);return n;
        };
        let low=Infinity,high=-Infinity;
        for(const r of data)for(const a of active)if(number(r[a[mode]])){
          low=Math.min(low,+r[a[mode]]);high=Math.max(high,+r[a[mode]]);
        }
        if(!Number.isFinite(low)){chart.append(el('p',t('所选列为空。','No values in selected columns.')));return;}
        const margin=Math.max((high-low)*.08,mode==='fr'?.1:.001);
        low=mode==='thd'&&low>=0?Math.max(0,low-margin):low-margin;high+=margin;
        const start=+data[0][hz],end=+data[data.length-1][hz],span=Math.log(end/start);
        const x=f=>span?x0+Math.log(f/start)/span*(x1-x0):(x0+x1)/2;
        const y=v=>y1-(v-low)*(y1-y0)/(high-low);
        for(let i=0;i<=4;i++){
          const v=low+(high-low)*i/4;
          mark('line',{x1:x0,x2:x1,y1:y(v),y2:y(v),stroke:'var(--line)'});
          mark('text',{x:x0-10,y:y(v)+4,'text-anchor':'end'},v.toFixed(mode==='fr'?2:3));
        }
        const ticks=[start];
        for(let p=Math.floor(Math.log10(start));p<=Math.ceil(Math.log10(end));p++){
          for(const n of [1,2,3,5,7]){
            const v=n*10**p;
            if(v>start&&v<end&&x(v)-x(ticks.at(-1))>60&&x(end)-x(v)>60)ticks.push(v);
          }
        }
        if(end!==start)ticks.push(end);
        for(const f of ticks){
          mark('line',{x1:x(f),x2:x(f),y1:y0,y2:y1,stroke:'var(--line)'});
          mark('text',{x:x(f),y:y1+22,'text-anchor':'middle'},f>=1000?+(f/1000).toFixed(2)+'k':+f.toFixed(2));
        }
        for(const a of active){
          let d='',pen=false;
          for(const r of data){
            if(!number(r[a[mode]])){pen=false;continue;}
            d+=(pen?'L':'M')+x(+r[hz]).toFixed(2)+' '+y(+r[a[mode]]).toFixed(2);pen=true;
          }
          const stroke=colors[(a.run-1)%colors.length];
          mark('path',{d,stroke,fill:'none','stroke-width':2,'stroke-linejoin':'round'});
          if(data.length===1&&number(data[0][a[mode]]))mark('circle',{cx:x(start),cy:y(+data[0][a[mode]]),r:4,fill:stroke});
        }
        chart.append(axis,svg);
      }
      function render(){
        const active=runs.filter(r=>chosen.has(r.id));
        pressed(all,active.length===runs.length);
        options.forEach((b,i)=>pressed(b,chosen.has(runs[i].id)));
        for(const {b,key} of modes)pressed(b,mode===key);
        hint.textContent=active.length+' / '+runs.length+t(' 次测量',' runs')+'   ·   '+data.length+t(' 个频点',' frequencies');
        result.replaceChildren();chart.replaceChildren();chart.hidden=mode==='table';
        if(!chart.hidden)plot(active);
        const body=grid(result,['Hz',...headers(active,'fr'),...headers(active,'thd')],name);
        pagination(result,data,(rows)=>{
          body.replaceChildren();body.closest('.dt-scroll').scrollTop=0;
          for(const r of rows){
            rowOf(body,[+Number(r[hz]).toFixed(3),...active.map(a=>precise(r[a.fr],3)),...active.map(a=>precise(r[a.thd],4))]);
          }
        });
      }
      render();
    }

    // Each click has its own request generation. Closing or switching files invalidates older loads.
    let generation=0;
    dialog.onclose=()=>{if(!dialog.open){generation++;dialog.replaceChildren();}};
    function open(row,file){
      if(dialog.open)return;
      const title=el('h2',row.title),head=div('dt-head'),files=row.files.filter(supports);
      title.id='dailyDataTitle';head.append(title,button(t('关闭','Close'),()=>dialog.close()));
      const choices=div('dt-files'),select=el('select',''),tabs=div('dt-tools dt-tabs'),body=div('dt-content');
      const label=t('数据文件','Data file');
      select.setAttribute('aria-label',label);
      for(const f of files)select.add(new Option(f.name,f.id));
      select.value=file.id;select.onchange=()=>load(files[select.selectedIndex]);
      choices.append(el('span',label),select,el('span',t('只读','Read only'),'dt-badge'));
      dialog.replaceChildren(head,choices,tabs,body);dialog.showModal();
      const wait=()=>{const p=el('p',t('正在读取表格…','Reading table…'));p.setAttribute('role','status');body.replaceChildren(p);};
      function error(){
        const p=el('p',t('未能读取这张表。请重试，或关闭窗口下载原件。','Unable to read this table. Retry or close and download the original.'));
        p.setAttribute('role','alert');body.replaceChildren(p,button(t('重试','Retry'),()=>load(files[select.selectedIndex])));
      }
      async function load(f){
        const ticket=++generation;tabs.replaceChildren();wait();
        try{
          const blob=await request('/api/daily-tests/'+row.id+'/'+f.id);
          if(ticket!==generation||!dialog.open)return;
          if(!blob||blob.size!==f.size||blob.size>20*1024*1024)invalid();
          const sheets=await workbook(new Uint8Array(await blob.arrayBuffer()),f.name);
          if(ticket!==generation||!dialog.open)return;
          const controls=[];
          async function jump(sheet,id){
            const serial=++generation;wait();
            controls.forEach((b,i)=>pressed(b,sheet===sheets[i]));
            try{
              const rows=await sheet.read();
              if(serial!==generation||!dialog.open)return;
              const model=overview(rows,sheets),paired=pairing(rows);
              const panel=div('dt-sheet');
              body.replaceChildren();
              if(model||paired){
                let source=false;
                const tools=div('dt-switch'),toggle=button('',()=>{source=!source;render();});
                tools.append(el('span',sheet.name),toggle);body.append(tools,panel);
                function render(){
                  panel.replaceChildren();
                  toggle.textContent=source?t('返回数据','Back to data'):t('原始单元格','Source cells');
                  if(source)raw(panel,rows,sheet.name);
                  else if(model)summary(panel,model,jump);
                  else traces(panel,paired,id,sheet.name);
                }
                render();
              }else{body.append(panel);raw(panel,rows,sheet.name);}
            }catch{if(serial===generation&&dialog.open)error();}
          }
          if(sheets.length>1)for(const sheet of sheets){
            const b=button(sheet.name,()=>jump(sheet));controls.push(b);tabs.append(b);
          }
          await jump(sheets[0]);
        }catch{if(ticket===generation&&dialog.open)error();}
      }
      load(file);
    }
    return {open,supports};
  }
  return {create};
})();
