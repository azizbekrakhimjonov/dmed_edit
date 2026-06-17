/* ===== DMED Editor Engine ===== */
(function(){
  const canvas=document.getElementById('canvas');
  const holder=document.getElementById('holder');
  const workspace=document.getElementById('workspace');
  const sbEmpty=document.getElementById('sbEmpty');
  const sbProps=document.getElementById('sbProps');
  const hintBar=document.getElementById('hintBar');
  const imgInput=document.getElementById('imgInput');
  const KEY='dmed_webapp_v1';
  const CANVAS_W=1920;
  const ORIGINAL=canvas.innerHTML;

  const PALETTE=['#15225a','#2660d9','#138a54','#7050d4','#f0a020','#e0414f','#18203a','#727c93','#9fb0e6','#ffffff','#eaeef4','#f7f9fc'];
  const FONTS=[['Golos Text','Golos Text (асосий)'],['PT Sans Narrow','PT Sans Narrow'],['Georgia','Georgia'],['"Times New Roman"','Times New Roman'],['Arial','Arial'],['"Courier New"','Courier New']];

  let scale=1, naturalH=1245, tool='select', selected=null;
  let undoStack=[], redoStack=[];
  let justDragged=false;

  /* ---------- sizing / zoom ---------- */
  function measure(){ canvas.style.transform='none'; naturalH=canvas.offsetHeight; canvas.style.transform='scale('+scale+')'; }
  function applyScale(){
    canvas.style.transform='scale('+scale+')';
    holder.style.width=(CANVAS_W*scale)+'px';
    holder.style.height=(naturalH*scale)+'px';
    document.getElementById('zoomVal').textContent=Math.round(scale*100)+'%';
  }
  function refresh(){ measure(); applyScale(); }
  function fit(){
    canvas.style.transform='none'; naturalH=canvas.offsetHeight;
    const aw=workspace.clientWidth-96, ah=workspace.clientHeight-96;
    scale=Math.min(aw/CANVAS_W, ah/naturalH, 1); if(scale<0.1)scale=0.1;
    applyScale();
  }
  document.getElementById('zoomIn').onclick=()=>{scale=Math.min(scale*1.15,3);applyScale();};
  document.getElementById('zoomOut').onclick=()=>{scale=Math.max(scale/1.15,0.12);applyScale();};
  document.getElementById('fitBtn').onclick=fit;
  window.addEventListener('resize',()=>applyScale());

  /* ---------- persistence ---------- */
  function cleanHTML(){
    const c=canvas.cloneNode(true);
    c.querySelectorAll('.rz-h').forEach(h=>h.remove());
    c.querySelectorAll('.guide').forEach(h=>h.remove());
    c.querySelectorAll('.om-sel').forEach(e=>e.classList.remove('om-sel'));
    c.querySelectorAll('[contenteditable]').forEach(e=>e.removeAttribute('contenteditable'));
    return c.innerHTML;
  }
  function save(){
    try{ localStorage.setItem(KEY, cleanHTML()); }
    catch(e){ toast('Хотира тўлди — расм ҳажми катта бўлиши мумкин', true); }
  }
  function snapshot(){ undoStack.push(cleanHTML()); if(undoStack.length>120)undoStack.shift(); redoStack=[]; updateUndo(); }
  function updateUndo(){
    document.getElementById('undoBtn').disabled=!undoStack.length;
    document.getElementById('redoBtn').disabled=!redoStack.length;
  }
  function undo(){ if(!undoStack.length)return; redoStack.push(cleanHTML()); canvas.innerHTML=undoStack.pop(); deselect(); refresh(); save(); updateUndo(); }
  function redo(){ if(!redoStack.length)return; undoStack.push(cleanHTML()); canvas.innerHTML=redoStack.pop(); deselect(); refresh(); save(); updateUndo(); }
  document.getElementById('undoBtn').onclick=undo;
  document.getElementById('redoBtn').onclick=redo;

  /* ---------- tools ---------- */
  function setTool(t){
    tool=t;
    document.querySelectorAll('.tool').forEach(b=>b.classList.toggle('active',b.dataset.tool===t));
    document.body.classList.toggle('placing', t!=='select');
    if(t==='image'){ pickImage(); return; }
    if(t!=='select'){ showHint('Жойлаштириш учун майдонга босинг'); } else hideHint();
  }
  document.querySelectorAll('.tool').forEach(b=>b.onclick=()=>setTool(b.dataset.tool));
  function showHint(t){ hintBar.textContent=t; hintBar.classList.add('show'); }
  function hideHint(){ hintBar.classList.remove('show'); }

  /* ---------- helpers ---------- */
  function isAbs(el){ return el.hasAttribute('data-shape'); }
  function canResize(el){
    if(isAbs(el))return true;
    const d=getComputedStyle(el).display;
    return ['block','flex','grid','inline-block','list-item','table'].includes(d);
  }

  /* ---------- selection ---------- */
  function deselect(){
    if(selected){ selected.classList.remove('om-sel'); selected.querySelectorAll(':scope>.rz-h').forEach(h=>h.remove()); }
    selected=null; sbEmpty.style.display='block'; sbProps.style.display='none';
  }
  function select(el){
    if(selected===el){ return; }
    deselect();
    selected=el; el.classList.add('om-sel');
    if(canResize(el)) addHandles(el);
    buildProps(el);
  }
  canvas.addEventListener('click',function(e){
    if(tool!=='select'){ placeShape(e); return; }
    if(justDragged){ e.stopPropagation(); return; }
    let t=e.target;
    if(t===canvas){ deselect(); return; }
    if(t.classList.contains('rz-h'))return;
    select(t);
    e.stopPropagation();
  });
  workspace.addEventListener('mousedown',function(e){
    if(e.target===workspace||e.target===holder){ deselect(); }
  });

  /* ---------- double-click edit ---------- */
  canvas.addEventListener('dblclick',function(e){
    if(tool!=='select')return;
    const t=e.target;
    if(t===canvas)return;
    if(t.tagName==='IMG'){ replaceImg(t); return; }
    if(t.hasAttribute('data-shape')&&t.getAttribute('data-shape')!=='text'&&t.children.length)return;
    startEdit(t);
  });
  function startEdit(el){
    snapshot();
    el.setAttribute('contenteditable','true');
    el.focus();
    const r=document.createRange(); r.selectNodeContents(el);
    const s=window.getSelection(); s.removeAllRanges(); s.addRange(r);
    function end(){ el.removeAttribute('contenteditable'); el.removeEventListener('blur',end); el.removeEventListener('keydown',keyEnd); save(); refresh(); }
    function keyEnd(ev){ if(ev.key==='Escape'){ ev.preventDefault(); el.blur(); } ev.stopPropagation(); }
    el.addEventListener('blur',end);
    el.addEventListener('keydown',keyEnd);
  }

  /* ---------- image ---------- */
  let imgMode=null, imgTargetEl=null;
  function pickImage(){ imgMode='new'; imgInput.value=''; imgInput.click(); }
  function replaceImg(el){ imgMode='replace'; imgTargetEl=el; imgInput.value=''; imgInput.click(); }
  imgInput.addEventListener('change',function(){
    const f=imgInput.files&&imgInput.files[0]; if(!f){ setTool('select'); return; }
    const rd=new FileReader();
    rd.onload=function(){
      const data=rd.result;
      if(imgMode==='replace'&&imgTargetEl){ snapshot(); imgTargetEl.src=data; imgTargetEl=null; save(); refresh(); toast('Расм алмаштирилди'); setTool('select'); return; }
      const im=new Image();
      im.onload=function(){
        snapshot();
        const maxW=520, w=Math.min(maxW,im.width), h=w*(im.height/im.width);
        const el=document.createElement('div');
        el.setAttribute('data-shape','image');
        el.style.cssText='left:'+((CANVAS_W-w)/2)+'px;top:'+(naturalH/2-h/2)+'px;width:'+w+'px;height:'+h+'px;border-radius:8px;';
        const img=document.createElement('img'); img.src=data; el.appendChild(img);
        canvas.appendChild(el);
        setTool('select'); refresh(); select(el); save(); toast('Расм қўшилди');
      };
      im.src=data;
    };
    rd.readAsDataURL(f);
  });

  /* ---------- add shapes ---------- */
  function placeShape(e){
    const r=canvas.getBoundingClientRect();
    const x=(e.clientX-r.left)/scale, y=(e.clientY-r.top)/scale;
    snapshot();
    const el=document.createElement('div');
    el.setAttribute('data-shape',tool);
    if(tool==='rect'){ el.style.cssText='left:'+(x-70)+'px;top:'+(y-45)+'px;width:140px;height:90px;background:var(--blue);border-radius:10px;'; }
    else if(tool==='circle'){ el.style.cssText='left:'+(x-60)+'px;top:'+(y-60)+'px;width:120px;height:120px;background:var(--green);border-radius:50%;'; }
    else if(tool==='line'){ el.style.cssText='left:'+(x-100)+'px;top:'+(y-2)+'px;width:200px;height:5px;background:var(--ink);border-radius:3px;'; }
    else if(tool==='text'){ el.style.cssText='left:'+(x-60)+'px;top:'+(y-20)+'px;width:200px;font-size:28px;color:var(--ink);padding:4px;'; el.textContent='Матн'; }
    canvas.appendChild(el);
    setTool('select'); refresh(); select(el); save();
  }

  /* ---------- resize handles ---------- */
  function addHandles(el){
    el.querySelectorAll(':scope>.rz-h').forEach(h=>h.remove());
    const abs=isAbs(el);
    const corners=abs?['nw','ne','sw','se']:['se'];
    const circle=el.getAttribute('data-shape')==='circle';
    corners.forEach(c=>{
      const h=document.createElement('div'); h.className='rz-h '+c; el.appendChild(h);
      h.addEventListener('mousedown',function(ev){
        ev.preventDefault(); ev.stopPropagation();
        snapshot();
        const sw=el.offsetWidth, sh=el.offsetHeight, sx=ev.clientX, sy=ev.clientY;
        const sl=parseFloat(el.style.left)||0, st=parseFloat(el.style.top)||0;
        const east=c.indexOf('e')>=0, south=c.indexOf('s')>=0;
        function mm(e2){
          let dx=(e2.clientX-sx)/scale, dy=(e2.clientY-sy)/scale;
          let nw=sw, nh=sh, nl=sl, nt=st;
          if(east){ nw=sw+dx; } else { nw=sw-dx; nl=sl+dx; }
          if(south){ nh=sh+dy; } else { nh=sh-dy; nt=st+dy; }
          nw=Math.max(16,nw); nh=Math.max(circle?16:6,nh);
          if(circle){ nh=nw; }
          el.style.width=nw+'px';
          if(abs){ el.style.left=nl+'px'; el.style.top=(south?st:st+(sh-nh))+'px'; }
          if(el.getAttribute('data-shape')==='line'){ /* height stays */ }
          else el.style.height=nh+'px';
        }
        function mu(){ document.removeEventListener('mousemove',mm); document.removeEventListener('mouseup',mu); save(); }
        document.addEventListener('mousemove',mm); document.addEventListener('mouseup',mu);
      });
    });
  }

  /* ---------- alignment guides ---------- */
  function clearGuides(){ canvas.querySelectorAll('.guide').forEach(g=>g.remove()); }
  function snapAbs(target,left,top,w,h){
    const T=6/scale;
    const cx=left+w/2, cy=top+h/2;
    let guides=[];
    // canvas center + edges
    const vx=[['c',CANVAS_W/2],['l',0],['r',CANVAS_W]];
    const hy=[['c',naturalH/2],['t',0],['b',naturalH]];
    let bestX=null,bestY=null;
    [['l',left],['c',cx],['r',left+w]].forEach(([k,val])=>{
      vx.forEach(([gk,gv])=>{ if(Math.abs(val-gv)<T && bestX===null){ bestX={shift:gv-val,line:gv}; } });
    });
    [['t',top],['c',cy],['b',top+h]].forEach(([k,val])=>{
      hy.forEach(([gk,gv])=>{ if(Math.abs(val-gv)<T && bestY===null){ bestY={shift:gv-val,line:gv}; } });
    });
    if(bestX){ left+=bestX.shift; const g=document.createElement('div'); g.className='guide v'; g.style.left=bestX.line+'px'; canvas.appendChild(g); guides.push(g); }
    if(bestY){ top+=bestY.shift; const g=document.createElement('div'); g.className='guide h'; g.style.top=bestY.line+'px'; canvas.appendChild(g); guides.push(g); }
    return {left,top};
  }

  /* ---------- free drag ---------- */
  canvas.addEventListener('mousedown',function(e){
    if(tool!=='select')return;
    let el=e.target;
    if(el===canvas||el===holder)return;
    if(el.classList.contains('rz-h'))return;
    if(el.getAttribute('contenteditable')==='true')return;
    const shape=el.closest('[data-shape]');
    const target=shape||el;
    const abs=!!shape;
    e.preventDefault();
    const sx=e.clientX, sy=e.clientY;
    let bl=parseFloat(target.style.left)||0, bt=parseFloat(target.style.top)||0;
    let moved=false;
    if(selected!==target) select(target);
    function mm(e2){
      const dx=(e2.clientX-sx)/scale, dy=(e2.clientY-sy)/scale;
      if(!moved && (Math.abs(dx)>2||Math.abs(dy)>2)){ moved=true; snapshot(); if(!abs){ target.style.position='relative'; } target.style.cursor='grabbing'; }
      if(!moved)return;
      let nl=bl+dx, nt=bt+dy;
      if(abs){
        clearGuides();
        const s=snapAbs(target,nl,nt,target.offsetWidth,target.offsetHeight);
        nl=s.left; nt=s.top;
      }
      target.style.left=nl+'px'; target.style.top=nt+'px';
    }
    function mu(){
      document.removeEventListener('mousemove',mm); document.removeEventListener('mouseup',mu);
      target.style.cursor=''; clearGuides();
      if(moved){ justDragged=true; setTimeout(()=>justDragged=false,80); save(); }
    }
    document.addEventListener('mousemove',mm); document.addEventListener('mouseup',mu);
  });

  /* ---------- properties panel ---------- */
  function buildProps(el){
    sbEmpty.style.display='none'; sbProps.style.display='block';
    const isShape=isAbs(el);
    const shapeType=el.getAttribute('data-shape');
    const tag=el.tagName.toLowerCase();
    const cs=getComputedStyle(el);
    const isImg=shapeType==='image';
    const isLine=shapeType==='line';
    let label = isShape ? ({rect:'Тўртбурчак',circle:'Доира',line:'Чизиқ',text:'Матн блоки',image:'Расм'}[shapeType]) : tag.toUpperCase();

    let html='<div class="sb-sec"><div class="sel-tag"><span class="chip">'+(isShape?'ШАКЛ':'ЭЛЕМЕНТ')+'</span>'+label+'</div></div>';

    if(!isImg&&!isLine){
      const wt=+cs.fontWeight, it=cs.fontStyle==='italic', un=cs.textDecorationLine.indexOf('underline')>=0, al=cs.textAlign;
      html+='<div class="sb-sec"><h4>Матн</h4>';
      html+='<div class="row"><span class="lbl">Услуб</span><div class="seg">'
        +'<button data-cmd="bold" class="'+(wt>=600?'on':'')+'" title="Қалин"><b>B</b></button>'
        +'<button data-cmd="italic" class="'+(it?'on':'')+'" title="Қия"><i>I</i></button>'
        +'<button data-cmd="underline" class="'+(un?'on':'')+'" title="Тагчизиқ"><u>U</u></button></div></div>';
      html+='<div class="row"><span class="lbl">Текислаш</span><div class="seg">'
        +'<button data-cmd="left" class="'+(al==='left'||al==='start'?'on':'')+'">⫷</button>'
        +'<button data-cmd="center" class="'+(al==='center'?'on':'')+'">≡</button>'
        +'<button data-cmd="right" class="'+(al==='right'?'on':'')+'">⫸</button></div></div>';
      html+='<div class="row"><span class="lbl">Шрифт</span><select class="selectbox" id="fontSel">'
        +FONTS.map(f=>'<option value=\''+f[0]+'\' '+(cs.fontFamily.indexOf(f[0].replace(/"/g,''))>=0?'selected':'')+'>'+f[1]+'</option>').join('')+'</select></div>';
      html+='<div class="row"><span class="lbl">Ўлчам</span><div class="stepper">'
        +'<button data-fs="-1">−</button><input id="fsInp" type="text" value="'+Math.round(parseFloat(cs.fontSize))+'"><button data-fs="1">+</button></div>'
        +'<span style="font-size:11px;color:var(--muted);font-weight:600">px</span>'
        +'<div class="stepper" style="margin-left:auto"><button data-lh="-1">−</button><input id="lhInp" type="text" value="'+(parseFloat(cs.lineHeight)?Math.round(parseFloat(cs.lineHeight)/parseFloat(cs.fontSize)*100)/100:1.3)+'"><button data-lh="1">+</button></div>'
        +'<span style="font-size:10px;color:var(--muted);font-weight:600">қатор</span></div>';
      html+='<div class="row" style="align-items:flex-start"><span class="lbl" style="padding-top:4px">Матн ранги</span><div style="flex:1">'
        +'<div class="swatches" data-target="color">'+PALETTE.map(c=>'<div class="sw" style="background:'+c+'" data-c="'+c+'"></div>').join('')+'</div>'
        +'<div class="colorpick"><input type="color" id="textColor"><label>Бошқа ранг</label></div></div></div>';
      html+='</div>';
    }

    html+='<div class="sb-sec"><h4>'+(isLine?'Чизиқ ранги':isImg?'Рамка фони':'Фон / ранг')+'</h4>'
      +'<div class="swatches" data-target="bg">'+PALETTE.map(c=>'<div class="sw" style="background:'+c+'" data-c="'+c+'"></div>').join('')+'<div class="sw none" data-c="none" title="Шаффоф"></div></div>'
      +'<div class="colorpick"><input type="color" id="bgColor"><label>Бошқа ранг</label></div>';
    // border (shapes, not line)
    if(isShape&&!isLine){
      const bw=Math.round(parseFloat(cs.borderTopWidth)||0);
      html+='<div class="row" style="margin-top:12px"><span class="lbl">Рамка</span><div class="stepper">'
        +'<button data-bd="-1">−</button><input id="bdInp" type="text" value="'+bw+'"><button data-bd="1">+</button></div>'
        +'<input type="color" id="bdColor" style="width:34px;height:32px;border:1px solid var(--ui-line);border-radius:7px;cursor:pointer;padding:2px;margin-left:6px"></div>';
      html+='<div class="row"><span class="lbl">Бурчак</span><div class="stepper">'
        +'<button data-rad="-2">−</button><input id="radInp" type="text" value="'+Math.round(parseFloat(cs.borderRadius)||0)+'"><button data-rad="2">+</button></div>'
        +'<span style="font-size:11px;color:var(--muted);font-weight:600">px</span></div>';
    }
    if(isImg){
      html+='<div class="row" style="margin-top:12px"><span class="lbl">Бурчак</span><div class="stepper">'
        +'<button data-rad="-2">−</button><input id="radInp" type="text" value="'+Math.round(parseFloat(cs.borderRadius)||0)+'"><button data-rad="2">+</button></div>'
        +'<span style="font-size:11px;color:var(--muted);font-weight:600">px</span></div>';
      html+='<button class="sb-btn" id="replaceImgBtn" style="margin-top:10px"><svg viewBox="0 0 24 24" fill="none"><path d="M4 4v6h6M20 20v-6h-6" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/><path d="M4 10a8 8 0 0114-3M20 14a8 8 0 01-14 3" stroke="currentColor" stroke-width="1.7"/></svg>Расмни алмаштириш</button>';
    }
    // opacity
    const op=Math.round((parseFloat(cs.opacity)||1)*100);
    html+='<div class="row" style="margin-top:12px"><span class="lbl">Шаффоф.</span><input type="range" class="slider" id="opSlider" min="10" max="100" value="'+op+'"><span id="opVal" style="font-size:11.5px;font-weight:700;color:var(--muted);width:34px;text-align:right">'+op+'%</span></div>';
    html+='</div>';

    // size (resizable elements)
    if(canResize(el)){
      html+='<div class="sb-sec"><h4>Ўлчам</h4><div class="row"><span class="lbl">Кенглик</span><div class="stepper"><button data-w="-10">−</button><input id="wInp" type="text" value="'+Math.round(el.offsetWidth)+'"><button data-w="10">+</button></div>'
        +(isLine?'':'<span class="lbl" style="width:auto;margin-left:auto">Бўйи</span><div class="stepper"><button data-h="-10">−</button><input id="hInp" type="text" value="'+Math.round(el.offsetHeight)+'"><button data-h="10">+</button></div>')
        +'</div></div>';
    }

    // arrange
    html+='<div class="sb-sec"><h4>Жойлашув</h4><div class="order-grid">'
      +'<button class="sb-btn" id="frontBtn">Олдинга</button>'
      +'<button class="sb-btn" id="backBtn">Орқага</button></div>'
      +'<button class="sb-btn" id="resetPosBtn" style="margin-top:8px"><svg viewBox="0 0 24 24" fill="none"><path d="M12 8V4L6 9l6 5V10a5 5 0 11-5 5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>Жойлашувни тиклаш</button>'
      +'</div>';

    // actions
    html+='<div class="sb-sec"><h4>Амаллар</h4>'
      +'<button class="sb-btn" id="dupBtn"><svg viewBox="0 0 24 24" fill="none"><rect x="8" y="8" width="12" height="12" rx="2" stroke="currentColor" stroke-width="1.7"/><rect x="4" y="4" width="12" height="12" rx="2" stroke="currentColor" stroke-width="1.7"/></svg>Нусха олиш (Ctrl+D)</button>'
      +'<button class="sb-btn danger" id="delBtn"><svg viewBox="0 0 24 24" fill="none"><path d="M5 7h14M10 7V5h4v2M6 7l1 13h10l1-13" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>Ўчириш (Del)</button>'
      +'</div>';

    sbProps.innerHTML=html;
    wireProps(el,isShape,shapeType);
  }

  function wireProps(el,isShape,shapeType){
    const Q=s=>sbProps.querySelector(s);
    const re=()=>{ if(canResize(el))addHandles(el); };
    // text style
    sbProps.querySelectorAll('[data-cmd]').forEach(b=>b.onclick=()=>{
      snapshot(); const c=b.dataset.cmd;
      if(c==='bold'){ el.style.fontWeight=(+getComputedStyle(el).fontWeight>=600)?'400':'800'; }
      else if(c==='italic'){ el.style.fontStyle=getComputedStyle(el).fontStyle==='italic'?'normal':'italic'; }
      else if(c==='underline'){ el.style.textDecoration=getComputedStyle(el).textDecorationLine.indexOf('underline')>=0?'none':'underline'; }
      else { el.style.textAlign=c; }
      save(); buildProps(el);
    });
    const fontSel=Q('#fontSel'); if(fontSel)fontSel.onchange=()=>{ snapshot(); el.style.fontFamily=fontSel.value; save(); };
    const fsInp=Q('#fsInp');
    if(fsInp){
      sbProps.querySelectorAll('[data-fs]').forEach(b=>b.onclick=()=>{ snapshot(); let v=Math.max(7,(parseInt(fsInp.value)||16)+(+b.dataset.fs)*2); fsInp.value=v; el.style.fontSize=v+'px'; save(); refresh(); re(); });
      fsInp.onchange=()=>{ snapshot(); let v=Math.max(7,parseInt(fsInp.value)||16); fsInp.value=v; el.style.fontSize=v+'px'; save(); refresh(); re(); };
    }
    const lhInp=Q('#lhInp');
    if(lhInp){
      sbProps.querySelectorAll('[data-lh]').forEach(b=>b.onclick=()=>{ snapshot(); let v=Math.max(0.8,Math.round(((parseFloat(lhInp.value)||1.3)+(+b.dataset.lh)*0.1)*100)/100); lhInp.value=v; el.style.lineHeight=v; save(); refresh(); re(); });
      lhInp.onchange=()=>{ snapshot(); let v=Math.max(0.8,parseFloat(lhInp.value)||1.3); lhInp.value=v; el.style.lineHeight=v; save(); refresh(); re(); };
    }
    // radius
    const radInp=Q('#radInp');
    if(radInp){
      sbProps.querySelectorAll('[data-rad]').forEach(b=>b.onclick=()=>{ snapshot(); let v=Math.max(0,(parseInt(radInp.value)||0)+(+b.dataset.rad)); radInp.value=v; el.style.borderRadius=v+'px'; save(); });
      radInp.onchange=()=>{ snapshot(); let v=Math.max(0,parseInt(radInp.value)||0); radInp.value=v; el.style.borderRadius=v+'px'; save(); };
    }
    // border
    const bdInp=Q('#bdInp'), bdColor=Q('#bdColor');
    if(bdInp){
      function applyBorder(){ const w=Math.max(0,parseInt(bdInp.value)||0); el.style.border=w?(w+'px solid '+(bdColor.value||'#000')):'none'; }
      sbProps.querySelectorAll('[data-bd]').forEach(b=>b.onclick=()=>{ snapshot(); bdInp.value=Math.max(0,(parseInt(bdInp.value)||0)+(+b.dataset.bd)); applyBorder(); save(); });
      bdInp.onchange=()=>{ snapshot(); applyBorder(); save(); };
      bdColor.oninput=()=>{ snapshot(); if((parseInt(bdInp.value)||0)===0)bdInp.value=2; applyBorder(); save(); };
    }
    // swatches
    sbProps.querySelectorAll('.swatches').forEach(grid=>{
      const target=grid.dataset.target;
      grid.querySelectorAll('.sw').forEach(s=>s.onclick=()=>{
        snapshot(); const c=s.dataset.c;
        if(target==='color'){ el.style.color=c; } else { el.style.background=(c==='none')?'transparent':c; }
        save();
      });
    });
    const tc=Q('#textColor'); if(tc)tc.oninput=()=>{ snapshot(); el.style.color=tc.value; save(); };
    const bc=Q('#bgColor'); if(bc)bc.oninput=()=>{ snapshot(); el.style.background=bc.value; save(); };
    // opacity
    const op=Q('#opSlider'), opv=Q('#opVal');
    if(op)op.oninput=()=>{ el.style.opacity=(op.value/100); opv.textContent=op.value+'%'; };
    if(op)op.onchange=()=>{ snapshot(); el.style.opacity=(op.value/100); save(); };
    // size
    const wInp=Q('#wInp'), hInp=Q('#hInp');
    if(wInp){
      function setW(v){ v=Math.max(10,v); wInp.value=Math.round(v); el.style.width=v+'px'; if(el.getAttribute('data-shape')==='circle'){ el.style.height=v+'px'; if(hInp)hInp.value=Math.round(v);} save(); refresh(); re(); }
      sbProps.querySelectorAll('[data-w]').forEach(b=>b.onclick=()=>{ snapshot(); setW((parseInt(wInp.value)||100)+(+b.dataset.w)); });
      wInp.onchange=()=>{ snapshot(); setW(parseInt(wInp.value)||100); };
    }
    if(hInp){
      function setH(v){ v=Math.max(8,v); hInp.value=Math.round(v); el.style.height=v+'px'; if(el.getAttribute('data-shape')==='circle'){ el.style.width=v+'px'; if(wInp)wInp.value=Math.round(v);} save(); refresh(); re(); }
      sbProps.querySelectorAll('[data-h]').forEach(b=>b.onclick=()=>{ snapshot(); setH((parseInt(hInp.value)||60)+(+b.dataset.h)); });
      hInp.onchange=()=>{ snapshot(); setH(parseInt(hInp.value)||60); };
    }
    // arrange
    const allZ=()=>[...canvas.querySelectorAll('*')].map(s=>+getComputedStyle(s).zIndex||0);
    Q('#frontBtn').onclick=()=>{ snapshot(); if(!isShape)el.style.position='relative'; el.style.zIndex=(Math.max(60,...allZ())+1); save(); };
    Q('#backBtn').onclick=()=>{ snapshot(); if(!isShape)el.style.position='relative'; el.style.zIndex=(Math.min(0,...allZ())-1); save(); };
    Q('#resetPosBtn').onclick=()=>{ snapshot(); el.style.transform=''; if(!isShape){ el.style.position=''; el.style.left=''; el.style.top=''; el.style.zIndex=''; } save(); refresh(); toast('Жойлашув тикланди'); };
    const ri=Q('#replaceImgBtn'); if(ri)ri.onclick=()=>{ const img=el.querySelector('img'); if(img)replaceImg(img); };
    // actions
    Q('#dupBtn').onclick=()=>duplicate(el);
    Q('#delBtn').onclick=()=>{ snapshot(); const p=el; deselect(); p.remove(); refresh(); save(); toast('Ўчирилди'); };
  }

  function duplicate(el){
    snapshot();
    const cl=el.cloneNode(true);
    cl.querySelectorAll('.rz-h').forEach(h=>h.remove()); cl.classList.remove('om-sel');
    if(isAbs(el)){ cl.style.left=((parseFloat(el.style.left)||0)+24)+'px'; cl.style.top=((parseFloat(el.style.top)||0)+24)+'px'; el.parentNode.appendChild(cl); }
    else { el.parentNode.insertBefore(cl,el.nextSibling); }
    refresh(); select(cl); save(); toast('Нусха олинди');
  }

  /* ---------- toast ---------- */
  let toastT;
  function toast(msg,warn){ const el=document.getElementById('toast'); el.textContent=msg; el.style.background=warn?'var(--red)':'var(--green)'; el.classList.add('show'); clearTimeout(toastT); toastT=setTimeout(()=>el.classList.remove('show'),1800); }

  /* ---------- help modal ---------- */
  const helpModal=document.getElementById('helpModal');
  document.getElementById('helpBtn').onclick=()=>helpModal.classList.add('show');
  document.getElementById('helpClose').onclick=()=>helpModal.classList.remove('show');
  helpModal.addEventListener('click',e=>{ if(e.target===helpModal)helpModal.classList.remove('show'); });

  /* ---------- PDF ---------- */
  document.getElementById('pdfBtn').onclick=()=>{
    deselect();
    // measure real content size at scale 1 and set @page to match -> always one page
    const prevTf=canvas.style.transform;
    canvas.style.transform='none';
    const h=Math.ceil(canvas.scrollHeight);
    canvas.style.transform=prevTf;
    let ps=document.getElementById('__printpage');
    if(!ps){ ps=document.createElement('style'); ps.id='__printpage'; document.head.appendChild(ps); }
    ps.textContent='@media print{@page{size:'+CANVAS_W+'px '+h+'px;margin:0;}#canvas{width:'+CANVAS_W+'px!important;height:'+h+'px!important;min-height:0!important;}}';
    setTimeout(()=>window.print(),140);
  };

  /* ---------- download HTML ---------- */
  document.getElementById('downloadBtn').onclick=async function(){
    deselect();
    toast('Файл тайёрланмоқда…');
    const styleCSS=document.querySelector('style').innerHTML;
    // build clean clone, inline images
    const cc=canvas.cloneNode(true);
    cc.querySelectorAll('.rz-h,.guide').forEach(h=>h.remove());
    cc.querySelectorAll('.om-sel').forEach(e=>e.classList.remove('om-sel'));
    cc.querySelectorAll('[contenteditable]').forEach(e=>e.removeAttribute('contenteditable'));
    // inline non-data images
    const liveImgs=[...canvas.querySelectorAll('img')], cloneImgs=[...cc.querySelectorAll('img')];
    for(let i=0;i<liveImgs.length;i++){
      const src=liveImgs[i].getAttribute('src')||'';
      if(src.indexOf('data:')!==0){
        try{
          const im=liveImgs[i];
          const cv=document.createElement('canvas'); cv.width=im.naturalWidth||im.width; cv.height=im.naturalHeight||im.height;
          cv.getContext('2d').drawImage(im,0,0); cloneImgs[i].setAttribute('src',cv.toDataURL('image/png'));
        }catch(e){/* leave relative src */}
      }
    }
    const doc='<!DOCTYPE html>\n<html lang="uz-Cyrl"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0">'
      +'<title>DMED — Рақамлаштириш ҳисоботи</title>'
      +'<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>'
      +'<link href="https://fonts.googleapis.com/css2?family=Golos+Text:wght@400;500;600;700;800;900&family=PT+Sans+Narrow:wght@400;700&display=swap" rel="stylesheet">'
      +'<style>'+styleCSS+'\n/* viewer */\nbody{background:#2c3340;overflow:auto;}#vwrap{display:flex;justify-content:center;align-items:flex-start;padding:24px;min-height:100vh;}#canvas{transform-origin:top center;box-shadow:0 12px 50px rgba(0,0,0,.4);}'
      +'@media print{@page{size:1920px 1245px;margin:0;}body{background:#fff;}#vwrap{padding:0;}#canvas{transform:none!important;box-shadow:none!important;}}'
      +'</style></head><body><div id="vwrap"><div id="canvas">'+cc.innerHTML+'</div></div>'
      +'<script>(function(){var c=document.getElementById("canvas");function fit(){c.style.transform="none";var h=c.offsetHeight;var s=Math.min((window.innerWidth-48)/1920,1);c.style.transform="scale("+s+")";document.getElementById("vwrap").style.height=(h*s+48)+"px";}window.addEventListener("resize",fit);window.addEventListener("load",fit);if(document.fonts&&document.fonts.ready)document.fonts.ready.then(fit);fit();})();<\/script>'
      +'</body></html>';
    const blob=new Blob([doc],{type:'text/html'});
    const a=document.createElement('a'); a.href=URL.createObjectURL(blob); a.download='DMED-hisobot.html';
    document.body.appendChild(a); a.click(); setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove();},1000);
    toast('HTML юклаб олинди');
  };

  /* ---------- reset all ---------- */
  document.getElementById('resetBtn').onclick=()=>{
    if(!confirm('Барча ўзгаришлар бекор қилиниб, ҳужжат аслига қайтарилади. Давом этасизми?'))return;
    snapshot(); canvas.innerHTML=ORIGINAL; deselect(); localStorage.removeItem(KEY); refresh(); toast('Аслига қайтарилди');
  };

  /* ---------- keyboard ---------- */
  document.addEventListener('keydown',e=>{
    const ae=document.activeElement;
    const editing=ae&&ae.getAttribute&&ae.getAttribute('contenteditable')==='true';
    if(editing)return;
    if(e.key==='Escape'){ if(helpModal.classList.contains('show')){helpModal.classList.remove('show');return;} deselect(); setTool('select'); return; }
    const code=e.code; // layout-independent (works on Cyrillic/other layouts)
    const isZ=code==='KeyZ'||e.key.toLowerCase()==='z';
    const isY=code==='KeyY'||e.key.toLowerCase()==='y';
    const isD=code==='KeyD'||e.key.toLowerCase()==='d';
    if((e.ctrlKey||e.metaKey)&&isZ){ e.preventDefault(); e.shiftKey?redo():undo(); return; }
    if((e.ctrlKey||e.metaKey)&&isY){ e.preventDefault(); redo(); return; }
    if((e.ctrlKey||e.metaKey)&&isD){ e.preventDefault(); if(selected)duplicate(selected); return; }
    if(ae&&ae.tagName==='INPUT')return;
    if(ae&&ae.tagName==='SELECT')return;
    if(e.key==='Delete'||e.key==='Backspace'){ if(selected){ e.preventDefault(); snapshot(); const p=selected; deselect(); p.remove(); refresh(); save(); } return; }
    // arrow nudge
    if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key)){
      if(!selected)return; e.preventDefault();
      snapshot();
      const step=e.shiftKey?10:1;
      const abs=isAbs(selected);
      if(!abs)selected.style.position='relative';
      let l=parseFloat(selected.style.left)||0, t=parseFloat(selected.style.top)||0;
      if(e.key==='ArrowLeft')l-=step; if(e.key==='ArrowRight')l+=step;
      if(e.key==='ArrowUp')t-=step; if(e.key==='ArrowDown')t+=step;
      selected.style.left=l+'px'; selected.style.top=t+'px'; save();
      return;
    }
    const toolMap={KeyV:'select',KeyT:'text',KeyR:'rect',KeyO:'circle',KeyL:'line',KeyI:'image'};
    const map={v:'select',t:'text',r:'rect',o:'circle',l:'line',i:'image'};
    const t=toolMap[code]||map[e.key.toLowerCase()];
    if(t){ setTool(t); }
  });

  /* ---------- init ---------- */
  const saved=localStorage.getItem(KEY);
  if(saved){ canvas.innerHTML=saved; }
  function boot(){ fit(); updateUndo(); }
  if(document.fonts&&document.fonts.ready){ document.fonts.ready.then(boot); }
  window.addEventListener('load',boot); boot();
})();
