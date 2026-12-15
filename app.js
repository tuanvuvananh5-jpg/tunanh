import {defaults,periods} from './indicators.js';
import {instruments,frames,api,fetchPracticeGold,load,save,readCSV,exportCSV,now,clock,num,digits,escapeHTML as esc,tzLabel} from './data.js';
import {available,fetchSeries,makeModel,applyTick,localSeries} from './market.js';
import {Chart} from './chart.js';
import {settings,values,guide} from './settings.js';
import {icon,dateTime,avatar,watchList,picker,panel,signalList,calendarList,inspectBar,ruleBook} from './views.js';
import {updateDrawing,drawingMenu,layers,editDrawing,calculator} from './drawing-ui.js';
import {IndicatorLibrary} from './indicator-ui.js';

const $=s=>document.querySelector(s);
const $$=s=>[...document.querySelectorAll(s)];
const dialog=$('dialog');
const mobile=matchMedia('(max-width:980px)');
let cfg={...defaults,...load('settings',{})};
if (cfg.showPatterns===false) cfg.patternTri=cfg.patternEngulf=cfg.patternDiamond=false;
delete cfg.showPatterns;
let hiddenStudies=load('hiddenStudies',false);
let symbol=load('symbol','XAUUSD'), tf=load('frame','5m');
let watch=load('watch',Object.keys(instruments).slice(0,8));
let alerts=load('alerts',[]);
let bundle,model,quotes,csv=null,replay=null,tab='analysis';
let seq=0,loading=false,quoting=false,multiLoading=false,playTimer,toastTimer,lastFetch=0;
let lastMulti=0,calendar;
let lesson=null;
let simTrade=null,simHistory=[];

for (const el of $$('[data-icon]')) {
  el.insertAdjacentHTML('afterbegin',icon(el.dataset.icon));
  if (el.title) el.setAttribute('aria-label',el.title);
}
let inspectIndex=null,pinnedTime=null;
const chart=new Chart($('#chart'),(d,msg,action,draft)=>{
  if (action==='error') return toast(msg);
  updateDrawing(d,msg);
  if (action==='edit'||action==='note') editDrawing(d,show,toast,draft);
},(index,pin)=>{
  if (!model || tab!=='inspect') return;
  if (pin) pinnedTime=pinnedTime===model.bars[index][0]?null:model.bars[index][0];
  if (!pin && (pinnedTime || inspectIndex===index)) return;
  inspectIndex=index; drawPanel();
});
const drawing=chart.drawing;
const library=new IndicatorLibrary({show,toast,getState:()=>({cfg,model,bundle,hidden:hiddenStudies}),update:updateStudies});
function updateEye() {
  const eye=$('#eye');
  eye.title=hiddenStudies?'Hiện lại chỉ báo':'Ẩn tất cả chỉ báo';
  eye.setAttribute('aria-label',eye.title);
  eye.classList.toggle('active',hiddenStudies);
  eye.innerHTML=icon(hiddenStudies?'eye-off':'eye');
}
function updateStudies(changes,hidden=hiddenStudies) {
  if (changes) {cfg={...cfg,...changes};save('settings',cfg);}
  hiddenStudies=hidden;save('hiddenStudies',hidden);
  updateEye();render();
}
updateEye();

function toast(text) {
  const el=$('#toast');
  (dialog.open?dialog:document.body).append(el);
  el.textContent=text; el.hidden=false;
  clearTimeout(toastTimer); toastTimer=setTimeout(()=>el.hidden=true,4300);
}
function show(title,html,wide=false) {
  pause();
  library.preview.stop();
  closeVideo();
  $('#quick').hidden=true;
  $('#candle-pop').hidden=true;
  $('#heading').textContent=title;
  $('#body').innerHTML=html;
  dialog.classList.toggle('wide',wide);
  if (!dialog.open) dialog.showModal();
  $('#body').scrollTop=0;
}
function closeVideo() {
  const video=dialog.querySelector('video');
  if (!video) return;
  video.pause();
  if (video.src.startsWith('blob:')) URL.revokeObjectURL(video.src);
  video.removeAttribute('src');
  video.load();
}
async function openGuide() {
  show('Hướng dẫn TunAnh',guide,true);
  const video=$('.lesson-video');
  // The local server sends complete files. A blob also permits seeking offline.
  try {
    const response=await fetch('TunAnh.mp4');
    if (!response.ok) throw new Error();
    const media=await response.blob();
    if (dialog.open && video.isConnected) video.src=URL.createObjectURL(media);
  } catch {
    if (dialog.open && video.isConnected) toast('Không tải được video TunAnh.mp4.');
  }
}
dialog.addEventListener('click',e=>{
  const r=dialog.getBoundingClientRect();
  if (e.target===dialog && (e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)) dialog.close();
});
dialog.addEventListener('close',()=>{
  if (!dialog.open) {closeVideo();library.preview.stop();}
  if (dialog.contains($('#toast'))) { $('#toast').hidden=true; document.body.append($('#toast')); }
});

function drawWatch() {
  $('#watch').innerHTML=watchList(watch,quotes,csv?null:symbol,cfg);
  $('#favorite').classList.toggle('starred',watch.includes(symbol));
}
function toolbar() {
  document.title=`${symbol} · ${tf} | TunAnh · Crazii`;
  $('#instrument').innerHTML=avatar(symbol)+symbol+icon('chevron-down');
  $('#frames').innerHTML=frames.map(k=>`<button data-frame="${k}" class="${tf===k?'active':''}" ${available(csv,k)?'':'disabled'}>${k}</button>`).join('');
  $('#live').hidden=!csv;
  $('#playbar').hidden=replay===null;
  $('[data-action=replay]').classList.toggle('active',replay!==null);
  drawWatch();
}
function quote() { return quotes?.quotes?.[symbol]; }
function updateStatus() {
  const q=quote(), main=bundle?.main;
  let label='Đang kết nối', color='gold';
  if (replay!==null) label='Phát lại';
  else if (csv) label='CSV cục bộ';
  else if (!main && !loading) { label='Thiếu dữ liệu'; color='down'; }
  else if (main?.offline||quotes?.offline) label='Dữ liệu đã lưu';
  else if (q?.closed) label='Đã đóng cửa';
  else if (q?.stale || (q && now()-q.time>300)) label='Giá trễ';
  else if (q) { label='Biquote'; color='up'; }
  else if (main) label='Chỉ có nến';
  $('#source').innerHTML=`<i class="dot ${color}"></i><span>${label}</span>`;
  $('#source').title=label+' · Chi tiết nguồn giá';
  const stamp=replay!==null||csv ? model?.bars.at(-1)[0] : main?.source==='Biquote'&&q ? q.time : main?.fetched;
  $('#feed').textContent=main?`${main.source}  ·  ${replay!==null?'Phát lại':csv?'Nến cuối':main.source==='Biquote'&&q?'Báo giá':'Dữ liệu'} ${dateTime(stamp,cfg.zone)}  ·  ${model.bars.length} nến`:label;
  $('#time').textContent=clock(now(),cfg.zone,true)+' '+tzLabel(cfg.zone);
}
function drawPanel() {
  const q=replay===null && bundle?.main.source==='Biquote' && !quotes?.offline && !bundle.main.offline ? quote():null;
  const el=$('#analysis');
  const scroll=el.scrollTop;
  if (model && tab==='inspect') {
    const index=pinnedTime?model.bars.findIndex(b=>b[0]===pinnedTime):inspectIndex;
    el.innerHTML=inspectBar(model,bundle,index,!!pinnedTime);
  } else el.innerHTML=panel(model,bundle,tab,csv,q,tab==='multi'?multiLoading:loading);
  el.scrollTop=scroll;
}
function render() {
  if (!bundle) return;
  model=makeModel(bundle,library.config(cfg,hiddenStudies),replay,csv);
  library.calculate(model,bundle,hiddenStudies,()=>{chart.set(model);drawPanel();});
  chart.set(model);
  $('#cover').hidden=true;
  drawPanel(); updateStatus();
  if (replay!==null) {
    $('#seek').max=bundle.main.bars.length;
    $('#seek').value=replay;
    $('#playcount').textContent=`${replay}/${bundle.main.bars.length} nến`;
    $('#playtime').textContent=dateTime(model.bars.at(-1)[0],cfg.zone);
    $('[data-action=next]').disabled=replay>=bundle.main.bars.length;
    $('[data-action=back]').disabled=replay<=1;
    updateSim();
  }
}
async function loadMarket(force=false,keep=false) {
  const id=++seq;
  loading=true;
  lastFetch=now();
  $('#refresh').classList.add('busy');
  if (!keep) {
    pinnedTime=null; inspectIndex=null;
    library.stop();bundle=null; model=null; chart.set(null);
    $('#cover').hidden=false; $('#cover').textContent=`Đang tải ${symbol} · ${tf}…`;
    toolbar(); drawPanel(); updateStatus();
  }
  let fresh;
  try {
    fresh=await fetchSeries(symbol,tf,cfg,csv,force);
  } catch (err) {
    if (id!==seq) return;
    if (bundle) { bundle.main.offline=true; drawPanel(); }
    else {
      $('#cover').innerHTML=`${esc(err.message)}<button class="primary" data-action="refresh">Thử lại</button>`;
    }
  } finally {
    if (id===seq) { loading=false; $('#refresh').classList.remove('busy'); }
  }
  if (id!==seq) return;
  if (!fresh) { updateStatus(); drawPanel(); return; }
  if (keep && bundle && bundle.main.source===fresh.main.source) {
    fresh.series={...bundle.series,...fresh.series};
    const old=bundle.main.bars.at(-1)[0];
    if (chart.offset>0) chart.offset+=fresh.main.bars.filter(b=>b[0]>old).length;
  }
  bundle=fresh;
  if (!quotes?.offline) applyTick(bundle.main,quote());
  render();
  if (tab==='multi' || tab==='analysis') loadMulti(force);
}
async function loadMulti(force=false) {
  if (!bundle) return;
  const target=bundle;
  multiLoading=true; lastMulti=now(); drawPanel();
  await Promise.allSettled(frames.filter(k=>available(csv,k) && k!==tf && k!==bundle.basis && k!=='1d').map(async k=>{
    const item=csv?localSeries(csv,k):await api(`bars?s=${symbol}&tf=${k}`,force);
    if (item.source===target.main.source) target.series[k]=item;
  }));
  if (target!==bundle) return;
  multiLoading=false;
  if (library.scripts.some(s=>s.enabled && s.code.includes('request.'))) render();
  else drawPanel();
}
async function getQuotes(force=false) {
  if (quoting) return;
  quoting=true;
  try { quotes=await api('quotes',force); }
  catch { if (quotes) quotes.offline=true; }
  finally { quoting=false; }
  drawWatch(); updateStatus();
  if (!quotes?.offline) checkAlerts();
  if (!bundle || csv || replay!==null) return;
  const q=quote(), last=bundle.main.bars.at(-1);
  if (!quotes?.offline && applyTick(bundle.main,q)) render();
  else drawPanel();
  const newBar=q && !q.closed && !q.stale && !quotes.offline && q.time>=last[0]+periods[tf];
  if (!loading && now()-lastFetch>=(newBar?4:60)) loadMarket(true,true);
  else if (['analysis','multi'].includes(tab) && !multiLoading && now()-lastMulti>60) loadMulti(true);
}
function selectMarket(s,k,file=null) {
  pause(); stopLesson(); replay=null; csv=file;
  symbol=s; tf=k;
  if (!csv) { save('symbol',symbol); save('frame',tf); }
  dialog.close(); document.body.classList.remove('panel-open');
  loadMarket(true);
}
function toggleStar(s) {
  watch=watch.includes(s)?watch.filter(k=>k!==s):[...watch,s];
  save('watch',watch); drawWatch();
  if ($('#search')) $('#picker').innerHTML=picker($('#search').value,watch,quotes);
}
function symbols() {
  show('Chọn mã thị trường',`<div class="filter flex"><input type="search" id="search" placeholder="Tìm vàng, BTC, EURUSD…" aria-label="Tìm mã"></div>
    <div class="tiny">Chọn mã để xem biểu đồ. Nhấn ngôi sao để thêm hoặc bỏ theo dõi.</div><div id="picker">${picker('',watch,quotes)}</div>`);
  $('#search').focus();
  $('#search').oninput=e=>$('#picker').innerHTML=picker(e.target.value,watch,quotes);
  $('#search').onkeydown=e=>{if (e.key==='Enter') $('#picker [data-symbol]')?.click();};
}

function pause() {
  clearInterval(playTimer); playTimer=null;
  $('[data-action=play]').innerHTML=icon('play');
}
function seek(value) {
  if (!bundle) return;
  const max=bundle.main.bars.length;
  replay=Math.max(1,Math.min(value,max));
  inspectIndex=null; pinnedTime=null;
  if (replay===max) pause();
  chart.offset=0; chart.hover=null;
  render();
}
function startReplay(index) {
  if (!model) return;
  dialog.close(); pause(); stopLesson(); chart.pickReplay=null;
  const n=bundle.main.bars.length;
  $('#seek').max=n;
  $('#replay-range').value='';
  seq++; loading=false; $('#refresh').classList.remove('busy');
  seek(index??Math.max(1,n-Math.min(200,Math.floor(n*0.65))));
  toolbar(); document.body.classList.remove('panel-open');
}
function play() {
  if (playTimer) return pause();
  if (replay>=bundle.main.bars.length) seek(1);
  $('[data-action=play]').innerHTML=icon('pause');
  playTimer=setInterval(()=>seek(replay+1),1000/(parseFloat($('#speed').value)||1));
}
function endReplay() {
  pause(); stopLesson(); chart.pickReplay=null; simTrade=null; simHistory=[]; updateSim();
  replay=null; toolbar(); chart.reset(); render();
  if (!csv) loadMarket(true,true);
}
function updateSim() {
  const closeBtn=$('#sim-close'), stats=$('#sim-stats');
  if (!closeBtn || !stats) return;
  closeBtn.hidden=!simTrade;
  const dec=model?.decimals??2, price=model?.bars.at(-1)?.[4];
  const openText=simTrade && price!=null
    ? `${simTrade.side>0?'MUA':'BÁN'} @ ${num(simTrade.entry,dec)} (${(price-simTrade.entry)*simTrade.side>=0?'+':''}${num((price-simTrade.entry)*simTrade.side,dec)})`
    : '';
  const wins=simHistory.filter(t=>t.pnl>0).length, losses=simHistory.filter(t=>t.pnl<0).length;
  const total=simHistory.reduce((s,t)=>s+t.pnl,0);
  const histText=simHistory.length ? `${wins}W/${losses}L (${total>=0?'+':''}${num(total,dec)})` : '';
  stats.textContent=[openText,histText].filter(Boolean).join(' · ');
  stats.className=simTrade && price!=null ? ((price-simTrade.entry)*simTrade.side>=0?'up':'down') : total>0?'up':total<0?'down':'';
}
function simOpen(side) {
  if (replay===null || !model) return;
  if (simTrade) simClose();
  const entry=model.bars.at(-1)[4];
  simTrade={side,entry,t:model.bars.at(-1)[0]};
  updateSim();
  toast(`${side>0?'Mua':'Bán'} thử tại ${num(entry,model.decimals)}`);
}
function simClose() {
  if (!simTrade || !model) return;
  const exit=model.bars.at(-1)[4];
  const pnl=(exit-simTrade.entry)*simTrade.side;
  simHistory.push({side:simTrade.side,pnl});
  simTrade=null; updateSim();
  toast(`Đã chốt lệnh thử: ${pnl>=0?'+':''}${num(pnl,model.decimals)}`);
}
async function loadPractice(startAtReplay=false) {
  try {
    const data=await fetchPracticeGold();
    dialog.close(); pause(); stopLesson(); replay=null;
    csv={...data,name:'xauusd-m5-mt5.json'};
    symbol='XAUUSD'; tf='5m';
    await loadMarket(true);
    if (startAtReplay && bundle?.main.bars.length) {
      const n=bundle.main.bars.length;
      startReplay(Math.max(1,n-Math.min(500,Math.floor(n*0.5))));
      toast(`Đã nạp ${n} nến XAUUSD M5 (MT5) để luyện tập.`);
    } else toast(`Đã nạp ${data.bars.length} nến XAUUSD M5 (MT5).`);
  } catch (err) { toast(err.message); }
}
function pickReplayBar() {
  if (!bundle) return;
  pause(); stopLesson();
  if (replay!==null) { replay=null; toolbar(); render(); }
  chart.pickReplay=idx=>{
    chart.pickReplay=null;
    startReplay(idx+1);
    toast(`Phát lại từ nến ${idx+1}/${bundle.main.bars.length}`);
  };
  chart.request();
  toast('Nhấp vào cây nến trên biểu đồ để bắt đầu phát lại (Esc để hủy).');
}
function candleMenu() {
  const el=$('#candle-pop');
  if (!el.hidden) { el.hidden=true; return; }
  $('#quick').hidden=true;
  const presets=[
    ['Crazii Chuẩn',true,'#fdd835','#f23645'],
    ['Crazii Tươi',true,'#ffeb3b','#ff1744'],
    ['Xanh / Đỏ thường',false,'#26cfac','#fa5c6b'],
    ['TradingView',false,'#089981','#f23645']
  ];
  const draw=()=>{
    const bullKey=cfg.colored?'bull':'stdBull', bearKey=cfg.colored?'bear':'stdBear';
    el.innerHTML=`<div class="flex"><b>Màu nến ${replay!==null?'(Phát lại)':''}</b><button class="square" data-action="closeCandle">${icon('x')}</button></div>
      <label class="field">Tô màu Crazii (Hyper Wave)<input id="cp-hw" type="checkbox" role="switch" ${cfg.colored?'checked':''}></label>
      <div class="candle-presets">${presets.map(([name,hw,b,s],idx)=>`<button type="button" data-cpreset="${idx}"><span class="swatch-pair"><i style="background:${b}"></i><i style="background:${s}"></i></span>${name}</button>`).join('')}</div>
      <label class="field">Nến tăng (${cfg.colored?'Vàng Crazii':'Tăng'})<input id="cp-bull" type="color" value="${cfg[bullKey]}"></label>
      <label class="field">Nến giảm (${cfg.colored?'Đỏ Crazii':'Giảm'})<input id="cp-bear" type="color" value="${cfg[bearKey]}"></label>`;
    $('#cp-hw').onchange=e=>{ updateStudies({colored:e.target.checked}); draw(); };
    $('#cp-bull').oninput=e=>updateStudies({[bullKey]:e.target.value});
    $('#cp-bear').oninput=e=>updateStudies({[bearKey]:e.target.value});
    for (const btn of el.querySelectorAll('[data-cpreset]')) btn.onclick=()=>{
      const [,hw,b,s]=presets[+btn.dataset.cpreset];
      updateStudies(hw?{colored:true,bull:b,bear:s}:{colored:false,stdBull:b,stdBear:s});
      draw();
    };
  };
  draw(); el.hidden=false;
}
function stopLesson() {
  lesson=null; $('#lesson').hidden=true;
}
function practice() {
  if (!model) return toast('Chờ tải xong biểu đồ để thực hành.');
  const i=model.osc.findLastIndex((a,i)=>a.major && i<model.bars.length-6 && a.closed);
  const index=i>=0?i:model.osc.findLastIndex((a,i)=>a.turn && i<model.bars.length-6 && a.closed);
  if (index<0) return toast('Chưa đủ tín hiệu. Thử khung 5m hoặc nhập thêm nến.');
  startReplay(index+1);
  chart.reset(); drawing.choose('pointer');
  tab='analysis';
  for (const btn of $$('[data-tab]')) btn.classList.toggle('active',btn.dataset.tab===tab);
  drawPanel();
  const a=model.osc[index],price=model.bars[index][4];
  lesson={step:0,index,price,kind:a.major?'kim cương':'đổi màu'};
  lessonNext();
}
function lessonNext() {
  if (!lesson) return;
  const {index,price,kind}=lesson;
  const fmt=v=>num(v,model.decimals);
  const start=bundle.main.bars[index];
  const time=dateTime(start[0],cfg.zone);
  const step=++lesson.step;
  if (step>4) {endReplay();return;}
  pause();
  if (step<=3 && replay!==index+1) seek(index+1);
  let text;
  if (step===1) {
    const op=model.levels.op;
    text=`${symbol} ${tf} · Nến ${kind} lúc ${time} đóng tại ${fmt(price)}. ${op==null?'Thiếu OP cho phiên này.':`Giá ${price>op?'trên':price<op?'dưới':'ngang'} OP ${fmt(op)}.`} Xem màu KSI phía dưới.`;
  } else if (step===2) {
    drawing.choose('horizontal');
    text=`Tia ngang đã được chọn. Nhấp vào giá đóng ${fmt(price)} của nến cuối. Dùng nút chỉnh sửa để nhập giá chính xác.`;
  } else if (step===3) {
    drawing.choose('note');
    text='Nhấp vào khoảng trống để ghi dự đoán giá sẽ giữ hay phá mức vừa vẽ. Lưu ghi chú rồi xem 5 nến tiếp theo.';
  } else {
    drawing.choose('pointer');
    seek(index+6);
    const close=model.bars.at(-1)[4];
    text=`Sau 5 nến, giá đóng ${fmt(close)}, ${close>price?'tăng':close<price?'giảm':'thay đổi'} ${fmt(Math.abs(close-price))} so với mốc ${fmt(price)}. Đối chiếu với ghi chú của bạn.`;
  }
  $('#lesson').hidden=false;
  $('#exercise').textContent=`${step}/4 · ${text}`;
  $('[data-action=lessonNext]').textContent=step===4?'Kết thúc':step===3?'Xem 5 nến':'Tiếp theo';
}
$('#seek').oninput=e=>{pause(); seek(Number(e.target.value));};
$('#speed').onchange=()=>{if (playTimer) {pause(); play();}};
$('#replay-range').onchange=e=>{
  const v=e.target.value; e.target.value='';
  if (!v || !bundle) return;
  const n=bundle.main.bars.length;
  if (v==='pick') return pickReplayBar();
  if (v==='practice6000') return loadPractice(true);
  let len=Number(v);
  if (v==='custom') {
    const raw=prompt(`Nhập số nến muốn phát lại (tối đa ${n} nến đang tải):`,String(Math.min(500,n)));
    if (!raw) return;
    len=Math.max(1,Math.min(n,Math.floor(Number(raw)||0)));
  }
  pause();
  seek(v==='all'?1:Math.max(1,n-len));
};

function crazii(time=tab==='inspect'?pinnedTime:null) {
  if (!model) return toast('Chờ tải xong biểu đồ để xem bảng kiểm.');
  const i=time?model.bars.findIndex(b=>b[0]===time):model.bars.length-1-Number(cfg.confirmed && model.lastOpen);
  show('Bảng kiểm Crazii',ruleBook(model,i));
}
function signals() {
  show(`Tín hiệu · ${symbol} ${tf}`,`<label class="field">Chỉ hiện Tam Điểm, nhấn chìm và xác nhận DL<input id="patterns-only" type="checkbox" role="switch"></label>
    <label class="field">Kèm tín hiệu đổi màu<input id="all" type="checkbox" role="switch"></label>
    <p class="tiny">Chọn một nến để phát lại. Hiển thị tối đa 250 tín hiệu ước tính gần nhất. Dấu * là nến đang chạy.</p>
    <div id="history">${signalList(model,false)}</div>`);
  $('#all').onchange=$('#patterns-only').onchange=()=>{
    $('#all').disabled=$('#patterns-only').checked;
    $('#history').innerHTML=signalList(model,$('#all').checked,$('#patterns-only').checked);
  };
}
async function openCalendar() {
  show('Lịch kinh tế',`<div class="filter flex"><select id="currency" aria-label="Đồng tiền"><option value="">Tất cả tiền tệ</option>
    ${['USD','EUR','GBP','JPY','AUD','CAD','CNY','CHF'].map(c=>`<option>${c}</option>`).join('')}</select>
    <select id="impact" aria-label="Độ quan trọng"><option value="">Tất cả mức độ</option><option value="high">Cao</option><option value="medium">Trung bình</option></select>
    <button class="square" data-action="calendar" title="Tải lại lịch">${icon('refresh-cw')}</button></div>
    <div id="events" aria-live="polite">Đang tải lịch…</div>`,true);
  const el=$('#events');
  const renderEvents=()=>el.innerHTML=calendarList(calendar,$('#currency').value,$('#impact').value,cfg.zone);
  try { calendar=await api('calendar',!!calendar); }
  catch { if (calendar) calendar.offline=true; else {el.textContent='Không tải được lịch kinh tế.'; return;} }
  if (!el.isConnected) return;
  $('#currency').onchange=$('#impact').onchange=renderEvents;
  renderEvents();
}
function openData() {
  show('Dữ liệu biểu đồ',`<p>${csv?`CSV · ${esc(csv.name)} · ${csv.bars.length} nến`:'Biquote · Giá giữa Bid và Ask. Báo giá cập nhật khoảng 5 giây một lần khi mở trang.'}</p>
    <div class="flex filter"><button class="outline" data-action="export" ${model?'':'disabled'}>${icon('file-down')} Xuất CSV</button>
    <button class="outline" data-action="loadPractice">${icon('history')} Nạp ~7.700 nến XAUUSD M5</button>
    ${csv?'<button class="outline" data-action="live">Về giá thị trường</button>':''}</div>
    <h3>Nhập CSV từ sàn</h3><form id="import"><input type="file" accept=".csv,.tsv,.txt" required aria-label="Chọn tệp CSV">
    <label class="field">Mã trong tệp<select name="symbol">${Object.keys(instruments).map(s=>`<option ${s===symbol?'selected':''}>${s}</option>`).join('')}</select></label>
    <label class="field">Múi giờ dữ liệu<select name="zone">${Array.from({length:27},(_,i)=>i-12).map(z=>`<option value="${z}" ${z===0?'selected':''}>${tzLabel(z)}</option>`).join('')}</select></label>
    <label class="field">Bỏ nến cuối nếu xuất tệp giữa phiên<input name="omit" type="checkbox" role="switch"></label>
    <p>Cần time, open, high, low, close. Có thể thêm volume hoặc tick_volume. Hỗ trợ Unix giây, mili giây, ISO và DATE + TIME của MT5. Giờ ISO có sẵn múi giờ được giữ nguyên.</p>
    <p>Unix chuẩn chọn UTC+0. Tệp xauusd_m1_mt5.csv trên máy dùng UTC+2. Tệp được đọc trong trình duyệt và tự nhận khung nến.</p>
    <div class="actions"><div class="spacer"></div><button class="primary">Mở biểu đồ CSV</button></div></form>`);
  $('#import input[type=file]').onchange=e=>{
    const known=e.target.files[0]?.name.toLowerCase()==='xauusd_m1_mt5.csv';
    if (known) {
      const fields=e.target.form.elements;
      fields.zone.value='2'; fields.symbol.value='XAUUSD'; fields.omit.checked=true;
    }
  };
  $('#import').onsubmit=async e=>{
    e.preventDefault();
    const form=e.target, f=form.querySelector('input').files[0];
    try {
      const parsed=await readCSV(f,+form.elements.zone.value);
      if (!form.isConnected || !dialog.open) return;
      if (form.elements.omit.checked) parsed.bars.pop();
      const s=form.elements.symbol.value;
      selectMarket(s,parsed.tf,{...parsed,symbol:s,name:f.name});
      toast(`Đã đọc ${parsed.bars.length} nến ${parsed.tf}. Bỏ qua ${parsed.skipped} dòng lỗi hoặc trùng.`);
    } catch (err) { toast(err.message); }
  };
}
function sourceInfo() {
  const main=bundle?.main,q=quote();
  const details=main?`<p>${symbol} · ${tf} · ${main.source} · ${model.bars.length} nến. ${main.offline?'Đang dùng lịch sử đã lưu.':''}</p>
    <p>Nến cuối mở lúc ${dateTime(model.bars.at(-1)[0],cfg.zone)} ${tzLabel(cfg.zone)}. ${csv?'Tệp '+esc(csv.name)+'.':'Lần lấy nến lúc '+dateTime(main.fetched,cfg.zone)+'.'}</p>`:'';
  show('Nguồn giá',details+`<p>Biquote cung cấp giá giữa Bid và Ask. Giá có thể lệch với TVC:GOLD hoặc sàn của bạn. Trang lấy báo giá theo nhóm mỗi 5 giây và cập nhật lại nến khi sang khung mới.</p>
    ${q?`<p>Báo giá Biquote ${symbol} lúc ${dateTime(q.time,cfg.zone)} ${tzLabel(cfg.zone)} · ${num(q.price,digits(symbol))}. ${q.closed?'Thị trường đã đóng cửa.':quotes.offline||q.stale?'Giá đã lưu hoặc trễ.':''}</p>`:''}
    <p>Máy chủ lưu dữ liệu gần nhất trên máy. Nếu không có nến vàng đã lưu, máy chủ có thể dùng dữ liệu lịch sử MT5 trên máy. Dữ liệu từng nguồn được tính riêng.</p>
    <button class="outline" data-action="data">${icon('database')} Dữ liệu CSV</button>`);
}
function openSettings(current=cfg) {
  show('Chỉ báo',library.options(settings(current)),true);
  $('#settings').onsubmit=e=>{
    e.preventDefault();
    const oldBasis=cfg.basis;
    try { cfg=values(e.target); } catch (err) {toast(err.message); return;}
    save('settings',cfg);hiddenStudies=false;save('hiddenStudies',false);updateEye();dialog.close();
    if (cfg.basis!==oldBasis) {
      if (replay!==null) {stopLesson(); replay=null; toolbar();}
      loadMarket(true);
    } else { render(); drawWatch(); }
  };
}

function checkAlerts() {
  const triggered=[];
  for (const a of alerts) {
    const q=quotes?.quotes[a.symbol];
    if (a.hit || !q || q.stale || q.closed || q.time<a.created || now()-q.time>300) continue;
    if (a.dir==='up'?q.price>=a.price:q.price<=a.price) {
      a.hit=q.time;
      triggered.push(`${a.symbol} ${a.dir==='up'?'≥':'≤'} ${a.price}`);
    }
  }
  if (triggered.length) {
    save('alerts',alerts);
    if ($('#alert-list') && dialog.open) drawAlerts();
    toast('Đã chạm mức giá '+triggered.join(', '));
  }
  $('#notifications').classList.toggle('has',alerts.some(a=>a.hit));
}
function drawAlerts() {
  $('#alert-list').innerHTML=alerts.map((a,i)=>`<div class="list-item"><b>${a.symbol}</b><span>${a.dir==='up'?'≥':'≤'} ${a.price}</span>
    <small class="${a.hit?'gold':''}">${a.hit?dateTime(a.hit,cfg.zone):'Đang chờ'}</small>
    <button class="square" data-remove="${i}" title="Xóa cảnh báo">${icon('trash-2')}</button></div>`).join('')||'<div class="empty">Bạn chưa đặt cảnh báo nào.</div>';
}
function openAlerts(price) {
  show('Cảnh báo giá',`<p>Kiểm tra giá Biquote khi trang đang mở. Mỗi mức chỉ báo một lần. Biến động giữa hai lần lấy giá có thể bị bỏ qua.</p>
    <form class="filter flex" id="new-alert"><b>${symbol}</b><select aria-label="Điều kiện" name="dir"><option value="up">Lên tới ≥</option><option value="down">Xuống ≤</option></select>
    <input name="price" aria-label="Mức giá" type="number" step="any" min="0.000001" required placeholder="${num(quote()?.price,digits(symbol))}">
    <button class="primary">Thêm</button></form><div id="alert-list"></div>`);
  drawAlerts();
  if (Number.isFinite(price)) {
    $('#new-alert').elements.price.value=num(price,digits(symbol));
    $('#new-alert').elements.dir.value=price<quote()?.price?'down':'up';
  }
  $('#new-alert').onsubmit=e=>{
    e.preventDefault();
    const form=e.target;
    alerts.unshift({symbol,dir:form.elements.dir.value,price:+form.elements.price.value,created:now()});
    save('alerts',alerts); drawAlerts(); form.reset();
  };
}
function expand() {
  document.body.classList.remove('panel-open');
  const active=document.body.classList.toggle('expanded');
  $('[data-action=expand]').innerHTML=icon(active?'minimize':'maximize');
}
function togglePanel() {
  if (mobile.matches) document.body.classList.toggle('panel-open');
  else {
    document.body.classList.remove('expanded');
    $('[data-action=expand]').innerHTML=icon('maximize');
    const hidden=document.body.classList.toggle('hide-panel');
    $('[data-action=panel]').innerHTML=icon(hidden?'panel-right-open':'panel-right-close');
  }
}
function refresh() {
  if (csv) {toast('Đang xem CSV. Chọn Về giá thị trường để cập nhật.'); return;}
  if (replay!==null) {toast('Thoát phát lại để cập nhật biểu đồ.'); return;}
  getQuotes(true); loadMarket(true,!!bundle);
}
const actions={
  home:()=>{document.body.classList.remove('panel-open');chart.reset();},
  close:()=>dialog.close(),symbols,star:()=>toggleStar(symbol),guide:openGuide,
  settings:()=>library.switches(),mine:()=>library.mine(),writeIndicator:()=>library.editor(),options:()=>openSettings(),
  hideStudies:()=>{updateStudies(null,!hiddenStudies);if (dialog.open) library.mine();},
  defaults:()=>openSettings(defaults),crazii,signals,calendar:openCalendar,
  source:sourceInfo,refresh,data:openData,export:()=>exportCSV(model),alerts:openAlerts,
  live:()=>selectMarket(symbol,tf),panel:togglePanel,expand,photo:()=>chart.photo(),
  undo:()=>drawing.undo(),redo:()=>drawing.undo(true),in:()=>chart.zoom(1.25),out:()=>chart.zoom(0.8),reset:()=>chart.reset(),
  drawingMenu:()=>drawingMenu(drawing),position:()=>drawingMenu(drawing,true),magnet:()=>drawing.toggleMagnet(),
  edit:()=>editDrawing(drawing,show,toast),risk:()=>calculator(drawing,show),layers:()=>layers(drawing,show),
  practice,lessonNext,lessonClose:stopLesson,
  clear:()=>{drawing.commit(drawing.items.filter(d=>d.locked)); dialog.close();},
  duplicate:()=>drawing.copy(),remove:()=>drawing.remove(),
  lock:()=>drawing.replace({...drawing.current,locked:!drawing.current.locked}),
  cancel:()=>{drawing.choose('pointer');$('#quick').hidden=true;},
  levelAlert:()=>openAlerts(drawing.current?.points[0].v),
  unpin:()=>{pinnedTime=null;inspectIndex=null;drawPanel();},
  replay:()=>replay===null?startReplay():endReplay(),play,end:endReplay,
  pickReplay:pickReplayBar,
  candleMenu,closeCandle:()=>{$('#candle-pop').hidden=true;},
  loadPractice:()=>loadPractice(true),
  simBuy:()=>simOpen(1),simSell:()=>simOpen(-1),simClose,
  back:()=>{pause(); seek(replay-1);},next:()=>{pause(); seek(replay+1);}
};
document.addEventListener('click',e=>{
  const el=e.target.closest('button,[data-action]');
  if (!e.target.closest('#quick,[data-action=drawingMenu],[data-action=position]')) $('#quick').hidden=true;
  if (!e.target.closest('#candle-pop,[data-action=candleMenu]')) $('#candle-pop').hidden=true;
  if (!el || el.disabled) return;
  const d=el.dataset;
  if (d.craziiTab) {
    for (const btn of $$('[data-crazii-tab]')) btn.classList.toggle('active',btn===el);
    $('#crazii-check').hidden=d.craziiTab!=='check';
    $('#crazii-handbook').hidden=d.craziiTab!=='handbook';
    return;
  }
  if (d.action) actions[d.action]?.();
  if (d.tool) { drawing.choose(d.tool); $('#quick').hidden=true; }
  if (d.pick!==undefined) {
    const item=drawing.items[+d.pick];
    drawing.choose('pointer',+d.pick); dialog.close();
    if (item.hidden || item.frame && item.frame!==tf) drawing.replace({...item,frame:'',hidden:false});
  }
  if (d.hide!==undefined) {
    drawing.choose('pointer',+d.hide); drawing.replace({...drawing.current,hidden:!drawing.current.hidden});
    drawing.choose('pointer');layers(drawing,show);
  }
  if (d.frame) selectMarket(symbol,d.frame,csv);
  if (d.symbol) selectMarket(d.symbol,tf);
  if (d.star) toggleStar(d.star);
  if (d.rule) crazii(+d.rule);
  if (d.replayTime) {
    const index=bundle?.main.bars.findIndex(b=>b[0]===+d.replayTime)??-1;
    if (index>=0) startReplay(index+1);
    else toast('Nến này không còn trong dữ liệu đã tải.');
  }
  if (d.remove!==undefined) {
    alerts.splice(+d.remove,1); save('alerts',alerts); drawAlerts();
    $('#notifications').classList.toggle('has',alerts.some(a=>a.hit));
  }
  if (d.tab) {
    tab=d.tab;
    for (const btn of $$('[data-tab]')) btn.classList.toggle('active',btn===el);
    $('#analysis').scrollTop=0;
    if (tab==='multi' || tab==='analysis' && now()-lastMulti>60) loadMulti();
    else drawPanel();
  }
});
document.addEventListener('keydown',e=>{
  if (dialog.open || e.target.matches('input,select,textarea')) return;
  const key=e.key.toLowerCase();
  if (e.ctrlKey || e.metaKey) {
    if (key==='z'||key==='y') {e.preventDefault(); drawing.undo(e.shiftKey || key==='y');}
    return;
  }
  if (e.altKey) return;
  if (e.key==='Escape') {
    if (chart.pickReplay) { chart.pickReplay=null; chart.request(); toast('Đã hủy chọn nến phát lại.'); }
    else if (!$('#candle-pop').hidden) $('#candle-pop').hidden=true;
    else if (document.body.classList.contains('panel-open')) togglePanel();
    else if (drawing.tool!=='pointer' || drawing.current || !$('#quick').hidden) actions.cancel();
    else if (document.body.classList.contains('expanded')) expand();
    else if (replay!==null) endReplay();
    return;
  }
  const action=({'/':'symbols','+':'in','=':'in','-':'out',home:'reset',f:'expand',i:'settings',c:'candleMenu',d:'drawingMenu',m:'magnet',delete:'remove',
    ...(replay===null?{}:{arrowleft:'back',arrowright:'next',' ':'play'})})[e.key.toLowerCase()];
  if (action) { e.preventDefault(); actions[action](); }
});
mobile.addEventListener('change',()=>document.body.classList.remove('panel-open','hide-panel'));
document.addEventListener('visibilitychange',()=>{
  if (!document.hidden) getQuotes();
  else pause();
});
library.ready.then(()=>{if (model && library.scripts.length) render();});
loadMarket(true); getQuotes();
setInterval(()=>{if (!document.hidden||alerts.some(a=>!a.hit)) getQuotes();},5000);
setInterval(updateStatus,1000);
