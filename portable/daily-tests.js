// Manual daily submissions, separate from numerical curve import.
window.DailyTests=(function(){
  'use strict';
  const byId=id=>document.getElementById(id);
  const localDate=()=>{const d=new Date();return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,10);};
  function mount({request,refresh,getState,showView,notify}){
    const root=byId('dailyView'),tab=byId('tabDaily'),quick=byId('openDaily');
    const dialog=document.createElement('dialog'),preview=document.createElement('dialog');
    dialog.id='dailyDialog';preview.id='dailyPreview';
    for(const el of [root,tab,quick,dialog,preview])el.dataset.i18nIgnore='';
    document.body.append(dialog,preview);
    let previous='',language='',pending=[],busy=false,url='',page=0;
    const t=(cn,en)=>language==='zh'?cn:language==='both'?cn+' / '+en:en;
    function element(tag,value,cls){
      const el=document.createElement(tag);el.textContent=value;if(cls)el.className=cls;return el;
    }
    function action(label,handler){
      const btn=element('button',label);btn.type='button';btn.onclick=handler;return btn;
    }
    const tables=window.DailyTable.create({request,t,action,element});
    const reports=window.DailyReport.create({request,t,action,element,save:saveFile});
    function layout(){
      tab.textContent=t('每日测试','Daily tests');quick.textContent=t('上传测试记录','Log a test');
      root.innerHTML='<div class="section-heading"><div><h1>'+tab.textContent+'</h1><p>'+
        t('按测试日期归档。可在线预览 HTML 测试报告，查看 Excel、CSV 和 TSV 表格。','Browse by test date. Preview HTML test reports and view XLSX, CSV and TSV tables.')+
        '</p></div><button class="primary" id="dailyNew">＋ '+quick.textContent+'</button></div>'+
        '<div class="daily-filter"><label>'+t('测试日期','Test date')+'<input id="dailyDate" type="date"></label><button id="dailyToday">'+t('今天','Today')+'</button><button id="dailyReset">'+t('全部日期','All dates')+'</button><label>'+t('搜索记录','Search records')+'<input id="dailySearch" type="search" placeholder="'+t('测试人、项目、文件名或备注','Tester, test, filename or notes')+'"></label></div>'+
        '<p id="dailyCount" aria-live="polite"></p><div id="dailyRows"></div><div id="dailyPages"></div>';
      byId('dailyNew').onclick=open;
      const filter=()=>{page=0;render(true);};
      byId('dailyDate').oninput=byId('dailySearch').oninput=filter;
      byId('dailyToday').onclick=()=>{byId('dailyDate').value=localDate();filter();};
      byId('dailyReset').onclick=()=>{byId('dailyDate').value='';filter();};
    }
    function open(){
      if(dialog.open)return;
      pending=[];
      dialog.innerHTML='<form id="dailyForm"><h2>'+quick.textContent+'</h2><fieldset><div class="daily-fields">'+
        '<label>'+t('实际测试日期','Actual test date')+'<input name="date" type="date" required></label>'+
        '<label>'+t('测试人','Tester')+'<input name="tester" maxlength="80" required></label></div>'+
        '<label>'+t('测试项目','Test item')+'<input name="title" maxlength="200" required placeholder="'+t('例如 1 号箱 · 外部扬声器频响','e.g. Box 1 · External speaker FR')+'"></label>'+
        '<label>'+t('测试条件、过程与结果（选填）','Conditions, procedure and results (optional)')+'<textarea name="notes" rows="3" maxlength="5000"></textarea></label>'+
        '<div class="daily-drop"><input type="file" multiple hidden id="dailyInput" accept=".csv,.xlsx,.xls,.txt,.tsv,.json,.wav,.apx,.approjx,.apxproj,.apx500,.xml,.zip,.dat,.bin,.tdms,.mat,.uff,.unv,.frd,.pdf,.htm,.html,.jpg,.jpeg,.png,.gif,.webp,.mp4,.mov,.qt,.webm">'+
        '<button id="dailyChoose" type="button">'+t('选择文件','Choose files')+'</button><p>'+t('可多次选择或拖入 HTML 测试报告、原始数据、图片、视频。其他格式请打包为 ZIP。','Add HTML reports, raw data, photos or videos in several selections or drop here. Use ZIP for other formats.')+'</p>'+
        '<small>'+t('每条 1–20 个文件，视频 ≤50 MiB，其他 ≤20 MiB，合计 ≤50 MiB。','1–20 files per test. Video ≤50 MiB, others ≤20 MiB, total ≤50 MiB.')+'</small></div>'+
        '<div id="dailyQueue"></div><p id="dailyTotal"></p><div class="daily-buttons"><button type="button" id="dailyCancel">'+t('取消','Cancel')+'</button><button type="submit" class="primary" id="dailySave">'+t('保存记录','Save test')+'</button></div></fieldset><p id="dailyStatus" role="status"></p></form>';
      const form=byId('dailyForm'),input=byId('dailyInput'),drop=form.querySelector('.daily-drop'),status=byId('dailyStatus');
      form.elements.date.value=byId('dailyDate').value||localDate();
      function queue(message=''){
        const list=byId('dailyQueue');list.replaceChildren();
        pending.forEach((file,i)=>{
          const line=element('div','','daily-file');line.append(element('span',file.name+' · '+size(file)),action(t('移除','Remove'),()=>{pending.splice(i,1);queue();}));list.append(line);
        });
        const total=pending.reduce((n,f)=>n+f.size,0);
        byId('dailyTotal').textContent=pending.length+t(' 个文件',' files')+' · '+size({size:total});
        status.textContent=pending.length>20||total>52428800?t('请分批上传，已超出单条上限。','Split the upload into smaller records.'):message;
        byId('dailySave').disabled=!pending.length||pending.length>20||total>52428800;
      }
      function add(files){
        if(busy)return;
        let message='';
        for(const file of files){
          if(pending.some(f=>f.name===file.name)){message=t('已跳过同名文件 ','Skipped duplicate name ')+file.name;continue;}
          pending.push(file);
        }
        queue(message);
      }
      byId('dailyChoose').onclick=()=>input.click();
      input.onchange=()=>{add(input.files);input.value='';};
      drop.ondragover=e=>e.preventDefault();drop.ondrop=e=>{e.preventDefault();add(e.dataTransfer.files);};
      byId('dailyCancel').onclick=()=>dialog.close();
      dialog.oncancel=e=>{if(busy)e.preventDefault();};
      form.onsubmit=async e=>{
        e.preventDefault();if(busy||!pending.length)return;
        const body={...Object.fromEntries(new FormData(form)),files:pending.slice()};
        busy=true;form.querySelector('fieldset').disabled=true;
        status.textContent=t('正在保存，请勿关闭页面…','Saving, keep this window open…');
        try{
          await request('/api/daily-tests',{method:'POST',body});
        }catch(err){status.textContent=t('未确认保存，请核对记录。','Save not confirmed. Check the records. ')+err.message;return;}
        finally{busy=false;form.querySelector('fieldset').disabled=false;}
        pending=[];dialog.close();page=0;byId('dailyDate').value=body.date;byId('dailySearch').value='';
        showView('daily');notify(t('记录已保存','Test saved'));await refresh(true);
      };
      queue();dialog.showModal();
    }
    dialog.onclose=()=>{pending=[];dialog.replaceChildren();};
    const size=f=>f.size<1048576?Math.ceil(f.size/1024)+' KiB':(f.size/1048576).toFixed(1)+' MiB';
    preview.onclose=()=>{if(url)URL.revokeObjectURL(url);url='';preview.replaceChildren();};
    function saveFile(name,blob){
      const src=URL.createObjectURL(blob),link=document.createElement('a');
      link.href=src;link.download=name;link.click();setTimeout(()=>URL.revokeObjectURL(src),60000);
    }
    async function fileAction(btn,row,f,view){
      btn.disabled=true;
      try{
        const blob=await request('/api/daily-tests/'+row.id+'/'+f.id);
        if(!view)return saveFile(f.name,blob);
        if(preview.open)return;
        url=URL.createObjectURL(blob);
        const media=document.createElement(f.kind==='image'?'img':'video');
        media.controls=true;media.alt=f.name;media.src=url;
        preview.replaceChildren(action(t('关闭','Close'),()=>preview.close()),element('h3',f.name),media);
        preview.showModal();
      }catch(err){notify(err.message);}finally{btn.disabled=false;}
    }
    function render(force=false){
      const lang=window.I18n?.getLanguage()||'en';
      if(language!==lang){language=lang;layout();force=true;}
      if(root.hidden&&!force)return;
      const data=getState()?.dailyTests||[],filter=byId('dailyDate').value,query=byId('dailySearch').value.trim().toLowerCase();
      const key=JSON.stringify([filter,query,page,data]);
      if(!force&&previous===key)return;
      previous=key;
      const rows=data.filter(r=>(!filter||r.date===filter)&&[r.title,r.tester,r.notes,...r.files.map(f=>f.name)].some(v=>v.toLowerCase().includes(query)))
        .sort((a,b)=>b.date.localeCompare(a.date)||b.createdAt.localeCompare(a.createdAt));
      const list=byId('dailyRows'),pages=byId('dailyPages');list.replaceChildren();pages.replaceChildren();
      const labels={report:t('测试报告','Test report'),table:t('交互表格','Interactive table'),
        raw:t('原始资料','Raw files'),image:t('图片','Photos'),video:t('视频','Videos')};
      const category=f=>reports.isTable(f)?'table':reports.supports(f)?'report':f.kind;
      const files=rows.flatMap(r=>r.files);
      byId('dailyCount').textContent=[rows.length+t(' 条记录',' tests'),...Object.keys(labels).map(k=>labels[k]+' '+files.filter(f=>category(f)===k).length)].join('   ·   ');
      if(!rows.length)list.append(element('p',data.length?t('未找到匹配记录。','No matching tests.'):t('还没有记录。点击“上传测试记录”开始。','No tests yet. Select Log a test to get started.'),'daily-card'));
      page=Math.min(page,Math.max(0,Math.ceil(rows.length/25)-1));
      let date='';
      for(const row of rows.slice(page*25,page*25+25)){
        if(row.date!==date){date=row.date;list.append(element('h2',date));}
        const card=element('article','','daily-card');
        const heading=element('div','','daily-card-heading');
        heading.append(element('h3',row.title));
        const report=row.files.find(f=>category(f)==='report');
        if(report)heading.append(action(t('预览报告','Preview report'),()=>reports.open(row,report)));
        const first=row.files.find(tables.supports);
        if(first){
          const openTable=action(t('查看数据','View data'),()=>tables.open(row,first));
          openTable.classList.add('primary');heading.append(openTable);
        }
        card.append(heading,element('p',t('测试人 ','Tester ')+row.tester+'　·　'+t('上传时间 ','Uploaded ')+new Date(row.createdAt).toLocaleString()));
        if(row.notes)card.append(element('p',row.notes,'daily-notes'));
        for(const f of row.files){
          const line=element('div','','daily-file');
          line.append(element('strong',labels[category(f)]),element('span',f.name+' · '+size(f)));
          if(reports.supports(f))line.append(action(t('在线预览','Preview online'),()=>reports.open(row,f)));
          if(tables.supports(f))line.append(action(t('查看表格','View table'),()=>tables.open(row,f)));
          if(f.kind!=='raw')line.append(action(t('预览','Preview'),e=>fileAction(e.currentTarget,row,f,true)));
          line.append(action(t('下载原件','Download'),e=>fileAction(e.currentTarget,row,f,false)));card.append(line);
        }
        list.append(card);
      }
      if(rows.length>25){
        const prev=action(t('上一页','Previous'),()=>{page--;render(true);}),next=action(t('下一页','Next'),()=>{page++;render(true);});
        prev.disabled=!page;next.disabled=(page+1)*25>=rows.length;pages.append(prev,element('span',(page+1)+' / '+Math.ceil(rows.length/25)),next);
      }
    }
    tab.onclick=()=>{showView('daily');render(true);};quick.onclick=open;
    byId('uiLanguage').addEventListener('change',()=>setTimeout(()=>render(true),0));
    render();return {render};
  }
  return {mount};
})();
