import {escapeHTML as esc,load,save,num,stamp,tzLabel} from './data.js';
import {tools,hints,positions,ratios,validPlan} from './drawings.js';
import {icon} from './views.js';

const $=s=>document.querySelector(s);
const btn=(action,id,title,disabled=false)=>`<button class="square" data-action="${action}" title="${title}" aria-label="${title}" ${disabled?'disabled':''}>${icon(id)}</button>`;

export function updateDrawing(d,message='') {
  const current=d.current;
  const bar=$('#drawbar'),hint=$('#draw-hint');
  for (const el of document.querySelectorAll('[data-tool]')) el.classList.toggle('active',d.tool===el.dataset.tool);
  $('[data-action=magnet]').classList.toggle('active',d.magnet);
  $('[data-action=undo]').disabled=!d.past.length && !d.points.length;
  $('[data-action=redo]').disabled=!d.future.length;
  bar.hidden=!current; hint.hidden=d.tool==='pointer';
  if (current) {
    bar.innerHTML=`<b style="color:${current.color}">${tools[current.type][0]}</b>`+
      btn('edit','settings-2','Sửa giá, thời gian và kiểu vẽ',current.locked)+
      (positions.includes(current.type)?btn('risk','calculator','Tính khối lượng'):'' )+
      (['line','horizontal'].includes(current.type)?btn('levelAlert','bell-plus','Cảnh báo mức giá này'):'')+
      btn('lock',current.locked?'pin-off':'pin',current.locked?'Mở khóa':'Khóa hình')+
      btn('duplicate','copy','Nhân bản')+btn('remove','trash-2','Xóa hình (Delete)',current.locked)+btn('cancel','x','Bỏ chọn');
  }
  if (!hint.hidden) {
    const [name,,count]=tools[d.tool];
    const i=d.points.length;
    const text=message||hints[d.tool]?.[i]||(count===1?'Chọn một điểm':i?'Chọn điểm cuối':'Chọn điểm đầu');
    hint.innerHTML=`<span>${name} · ${i+1}/${count} · ${text}${d.continuous?' · Vẽ liên tục':''}</span>`+btn('cancel','x','Hủy vẽ');
  }
}

export function drawingMenu(d,position=false) {
  const el=$('#quick');
  if (!el.hidden && el.dataset.mode===String(position)) {el.hidden=true;return;}
  el.dataset.mode=String(position);
  el.innerHTML=`<div class="flex"><b>${position?'Vị thế mô phỏng':'Công cụ vẽ'}</b><div class="spacer"></div>${btn('cancel','x','Đóng')}</div>`+
    `<div class="drawing-grid">${Object.entries(tools).filter(([k])=>k!=='pointer' && (!position||positions.includes(k))).map(([key,[name,id]])=>
      `<button data-tool="${key}">${icon(id)}${name}</button>`).join('')}</div>`+
    `<label class="field">Vẽ liên tục<input id="continuous" type="checkbox" role="switch" ${d.continuous?'checked':''}></label>
    <div class="flex"><button data-action="risk">${icon('calculator')} Tính khối lượng</button><button data-action="layers">${icon('layers')} Hình đã lưu</button></div>`;
  $('#continuous').onchange=e=>d.toggleContinuous(e.target.checked);
  el.hidden=false;
}

export function layers(d,show) {
  const list=d.items.map((item,i)=>`<div class="list-item"><button data-pick="${i}">${icon(tools[item.type][1])}${esc(item.label||tools[item.type][0])}</button>
    <small>${item.frame||'Mọi khung'} ${item.locked?'· Khóa':''}</small><button class="square" data-hide="${i}" title="${item.hidden?'Hiện':'Ẩn'}">${icon(item.hidden?'eye-off':'eye')}</button></div>`);
  show('Quản lý hình vẽ',`<p>Hình vẽ được lưu trên trình duyệt theo mã và nguồn giá. Chọn một hình để chỉnh sửa.</p>
    ${list.join('')||'<p>Chưa có hình vẽ. Nhấn D để mở bộ công cụ.</p>'}
    <div class="actions"><button data-action="clear" ${list.length?'':'disabled'}>${icon('trash-2')} Xóa hình chưa khóa</button><div class="spacer"></div><button class="primary" data-action="close">Xong</button></div>`);
}

export function editDrawing(d,show,toast,draft=null) {
  const item=draft??d.current;
  if (!item || item.locked) return;
  const {cfg,decimals,tf}=d.chart.model;
  const label=positions.includes(item.type)?['Entry','SL','TP']:['A','B','C'];
  const advanced=['trend','channel','fib'].includes(item.type);
  const points=item.type==='brush'?'':item.points.map((p,i)=>`<div class="coord"><b>${label[i]}</b>
    <input type="datetime-local" required name="t${i}" aria-label="Thời điểm ${label[i]}" value="${stamp(p.t,cfg.zone).slice(0,16)}">
    <input type="number" step="any" required name="p${i}" aria-label="Giá ${label[i]}" value="${num(p.v,decimals)}"></div>`).join('');
  show(tools[item.type][0],`<form id="edit-drawing">
    <label class="field">Nhãn<input name="label" maxlength="70" placeholder="Ví dụ, hỗ trợ M15" value="${esc(item.label??'')}"></label>
    <label class="field">Màu<input type="color" name="color" value="${item.color}"></label>
    <label class="field">Độ dày<input type="number" name="width" min="1" max="5" required value="${item.width}"></label>
    <label class="field">Kiểu nét<select name="style"><option value="solid">Liền</option><option value="dashed">Gạch</option><option value="dotted">Chấm</option></select></label>
    ${advanced?'<label class="field">Kéo dài<select name="extend"><option value="none">Không</option><option value="left">Bên trái</option><option value="right">Bên phải</option><option value="both">Hai phía</option></select></label>':''}
    ${item.type==='fib'?`<label class="field">Tỷ lệ Fibonacci<input name="ratios" value="${(item.ratios??ratios).join(' ')}" required></label><p>Ví dụ 0 0.382 0.5 0.618 1 1.618</p>`:''}
    <label class="field">Chỉ hiện trên ${tf}<input name="local" type="checkbox" role="switch" ${item.frame?'checked':''}></label>
    ${points?`<p>Thời điểm ${tzLabel(cfg.zone)} và mức giá</p>`+points:''}
    <div class="actions"><div class="spacer"></div><button type="button" data-action="close">Hủy</button><button class="primary">Lưu hình</button></div></form>`);
  const form=$('#edit-drawing'), fields=form.elements;
  fields.style.value=item.style||'solid';
  if (advanced) fields.extend.value=item.extend||'none';
  if (item.type==='note') fields.label.select();
  form.onsubmit=e=>{
    e.preventDefault();
    const changes={label:fields.label.value.trim(),width:+fields.width.value,color:fields.color.value,
      frame:fields.local.checked?tf:'',style:fields.style.value,extend:fields.extend?.value};
    if (item.type==='fib') {
      changes.ratios=fields.ratios.value.trim().split(/\s+/).map(Number);
      if (changes.ratios.length>24 || changes.ratios.some(r=>!Number.isFinite(r)||Math.abs(r)>100)) return toast('Nhập tối đa 24 tỷ lệ từ −100 đến 100, cách nhau bằng dấu cách.');
    }
    if (points) {
      changes.points=item.points.map((p,i)=>({t:Date.parse(fields['t'+i].value+'Z')/1000-cfg.zone*3600,v:+fields['p'+i].value}));
      if (positions.includes(item.type) && !validPlan(item.type,changes.points)) return toast('Hãy kiểm tra thứ tự giá Entry, SL và TP.');
      if (item.type==='channel' && changes.points[0].t===changes.points[1].t) return toast('Hai điểm A và B cần có thời điểm khác nhau.');
    }
    if (draft) d.add({...item,...changes});
    else d.replace({...item,...changes});
    $('dialog').close();
  };
}

export function calculator(d,show) {
  const m=d.chart.model;
  if (!m) return;
  const plan=positions.includes(d.current?.type)?d.current.points:null;
  const entry=plan?.[0].v??m.bars.at(-1)[4];
  const unit=load('risk.'+m.symbol,{});
  const field=(name,label,v,min='0.00000001')=>`<label class="field">${label}<input type="number" name="${name}" value="${v??''}" step="any" min="${min}" required></label>`;
  show('Tính khối lượng · '+m.symbol,`<form id="risk">
    <p>Nhập số tiền bạn chấp nhận mất và quy cách hợp đồng tại sàn. Các ô tính theo cùng đơn vị tiền tài khoản.</p>
    ${field('risk','Số tiền rủi ro',unit.risk)}${field('entry','Giá vào',num(entry,m.decimals))}
    ${field('stop','Dừng lỗ',plan?num(plan[1].v,m.decimals):'')}${field('target','Mục tiêu',plan?num(plan[2].v,m.decimals):'')}
    ${field('factor','Giá trị khi giá đổi 1,00 trên 1 lot',unit.factor)}${field('step','Bước lot',unit.step??0.01)}
    ${field('cost','Phí và spread ước tính trên 1 lot',unit.cost??0,'0')}
    <div id="result" aria-live="polite"></div><p>Ví dụ, nếu 1 lot vàng là 100 oz và tài khoản USD, giá vàng thay đổi 1 USD/oz làm giá trị vị thế đổi 100 USD. Nhập 100 vào ô giá trị. Phép tính chưa xét ký quỹ hoặc trượt giá.</p>
    <div class="actions"><div class="spacer"></div><button class="primary">Lưu quy cách</button></div></form>`);
  const form=$('#risk');
  const update=()=>{
    const {risk,entry,stop,target,factor,step,cost}=Object.fromEntries([...new FormData(form)].map(([k,v])=>[k,Number(v)]));
    const result=$('#result');
    if (!form.checkValidity()) {result.textContent='Điền đủ các ô để xem kết quả.'; return;}
    if ((target-entry)*(stop-entry)>=0) {result.textContent='TP và SL phải ở hai phía của giá vào.'; return;}
    const loss=Math.abs(stop-entry)*factor+cost, gain=Math.abs(target-entry)*factor-cost;
    const qty=Math.floor(risk/loss/step+1e-10)*step;
    result.innerHTML=`<div class="verdict"><b>${+qty.toFixed(8)} lot</b><span>${num(gain/loss)}R sau phí</span></div>
      <div class="kv">Lỗ dự kiến tại SL<b class="down">${num(qty*loss)}</b></div><div class="kv">Kết quả tại TP<b>${num(qty*gain)}</b></div>`;
    return {risk,factor,step,cost};
  };
  form.oninput=update; update();
  form.onsubmit=e=>{e.preventDefault();const config=update();if (config) {save('risk.'+m.symbol,config);$('dialog').close();}};
}
