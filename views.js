import {num,clock,dateLabel,percent,tone,digits,instruments,escapeHTML as esc,tzLabel,now} from './data.js';
import {alignment,multiRows} from './market.js';
import {sessionLevels} from './indicators.js';
import {colors,overlays,inWindow} from './studies.js';
import {plotValue} from './pine.js';

export const icon=id=>`<svg aria-hidden="true"><use href="icons/ui.svg#${id}"></use></svg>`;
const empty=text=>`<div class="empty">${text}</div>`;
const kv=(k,v,style='')=>`<div class="kv"><span>${k}</span><b class="${style}">${v}</b></div>`;
const title=text=>`<div class="block-title">${text}</div>`;
export const dateTime=(t,z)=>`${dateLabel(t,z)} ${clock(t,z,true)}`;
export function avatar(s) {
  const [type,label]=({XAUUSD:['metal','Au'],XAGUSD:['silver','Ag'],XPTUSD:['silver','Pt'],BTCUSD:['btc','₿'],ETHUSD:['eth','Ξ']})[s]??['',s.slice(0,2)];
  return `<span class="avatar ${type}">${label}</span>`;
}

export function watchList(watch,quotes,current,cfg) {
  return watch.map(s=>{
    const q=quotes?.quotes?.[s];
    const change=q?.closed||q?.stale||quotes?.offline?null:q?.change;
    const label=q?.closed?'Đóng':q?.stale||quotes?.offline?'Đã lưu':percent(change);
    return `<button class="market-row ${s===current?'selected':''}" data-symbol="${s}" title="${instruments[s]} · ${q?dateTime(q.time,cfg.zone):'Chưa có giá'}">
      <span>${avatar(s)}<b>${s}</b></span><span>${num(q?.price,digits(s))}</span><span class="${tone(change)}">${label}</span></button>`;
  }).join('')||empty('Nhấn + để thêm mã.');
}

export function picker(filter,watch,quotes) {
  const key=s=>s.toLowerCase().normalize('NFD').replace(/\p{Diacritic}|[\s/]/gu,'').replaceAll('đ','d');
  return Object.entries(instruments).filter(([s,name])=>key(s+name+(s==='XAUUSD'?'gold':'')).includes(key(filter))).map(([s,name])=>
    `<div class="picker"><button data-symbol="${s}">${avatar(s)}<b>${s}</b>${name}<em>${num(quotes?.quotes[s]?.price,digits(s))}</em></button>
    <button class="square ${watch.includes(s)?'starred':''}" data-star="${s}" title="${watch.includes(s)?'Bỏ':'Thêm'} theo dõi ${s}">${icon('star')}</button></div>`
  ).join('')||empty('Không tìm thấy mã.');
}

function pineTables(tables) {
  const safeColor=c=>/^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(c)?c:'';
  const cell=c=>`<td style="background:${safeColor(c?.bgcolor)};color:${safeColor(c?.text_color)==='#000000'&&!c?.bgcolor?'inherit':safeColor(c?.text_color)}">${esc(c?.text??'')}</td>`;
  return tables.map(rows=>`<div class="pine-table"><table>${rows.map(row=>`<tr>${Array.from(row,cell).join('')}</tr>`).join('')}</table></div>`).join('');
}

function technical(m,i,showTables=false) {
  const {cfg,decimals}=m,v=m.ta[i],fmt=x=>num(x,decimals);
  const metric=(key,name,value)=>kv(`<i class="swatch" style="color:${colors[key]}"></i>${name}`,value);
  let html='';
  for (const [key,name] of overlays(cfg)) {
    if (name) html+=metric(key,name,fmt(v[key]));
  }
  if (cfg.bbands) html+=kv('Dải trên / dưới',`${fmt(v.high)} / ${fmt(v.low)}`);
  if (cfg.vwap && v.vwap==null) html+='<div class="tiny">Thiếu khối lượng để tính VWAP.</div>';
  if (cfg.rsi) html+=metric('rsi','RSI '+cfg.rsiPeriod,num(v.rsi));
  if (cfg.macd) {
    const dec=Math.max(3,decimals);
    html+=metric('macd',`MACD ${cfg.macdFast}/${cfg.macdSlow}`,num(v.macd,dec))+
      metric('signal',`Tín hiệu ${cfg.macdSignal}`,num(v.signal,dec))+kv('Histogram',num(v.hist,dec),tone(v.hist));
  }
  for (const entry of m.pine??[]) {
    html+=title(esc(entry.name));
    if (showTables && entry.tables.length) html+=pineTables(entry.tables);
    for (const p of entry.plots) {
      if (p.values && !['barcolor','background','fill'].includes(p.style)) html+=kv(esc(p.name),fmt(plotValue(p,i)));
    }
  }
  return html?title('Chỉ báo kỹ thuật')+html:'';
}

function summary(m,i) {
  const {cfg,tf}=m,r=m.rules[i],a=m.osc[i];
  const text=a.closed?r.labels.join(' · ')||'Chưa có mẫu mới':'Chờ đóng nến';
  return title('Crazii · Mẫu nến')+`<div class="reading">${text}</div>`+
    kv('Chuỗi cùng phía OP',`${r.streak} / ${cfg.consecutive}`)+
    (cfg.gth && tf!=='1d'?kv('Giờ quan sát GTH',inWindow(a.t,cfg)?'Trong khung':'Ngoài khung'):'')+
    `<button class="outline full" data-rule="${a.t}">${icon('diamond')} Bảng kiểm Crazii</button>`;
}

export function ruleBook(m,i) {
  const {cfg,tf,bars,osc,rules,decimals}=m,a=osc[i],r=rules[i],b=bars[i];
  if (!a) return empty('Đang chờ nến đóng.');
  const fmt=v=>num(v,decimals), dir=r.bias||a.side, up=dir>0;
  const sample=osc.slice(Math.max(i-2,0),i+1).filter(o=>o.t>=m.ta[i].session);
  const flows=sample.filter(o=>o.flow*dir>0).length;
  const kcxs=sample.filter(o=>o.kcx!=null && (up?o.kcx===0:o.kcx<0 && o.kcx>-cfg.extreme)).length;
  const check=(ok,label,detail='')=>`<div class="condition"><span class="${ok?'up':'muted'}">${icon(ok?'circle-check':'circle-dot')}${label}</span><small>${detail}</small></div>`;
  const group=(name,ok,details)=>`<section class="rule-group"><div class="flex"><b>${name}</b><div class="spacer"></div><small class="${ok&&a.closed?'up':'muted'}">${!a.closed?'Tạm tính':ok?'Đủ điều kiện':'Chưa đủ'}</small></div>${details}</section>`;
  const buyDL=r.diamond!==0, sellDL=r.diamondSell!==0;
  const dlDir=buyDL?1:sellDL?-1:0, dl=dlDir?bars[i-1][4]:null;
  const dlOK=buyDL?r.diamond>0:r.diamondSell>0;
  const plan=r.plan;
  let html=`<div class="tabs crazii-tabs"><button class="active" data-crazii-tab="check">Bảng kiểm nến</button><button data-crazii-tab="handbook">Kiến thức &amp; 10 nguyên tắc</button></div><div id="crazii-check">`;
  html+=`<div class="rule-head"><b>${m.symbol} · ${tf}</b><span>${dateTime(a.t,cfg.zone)} ${tzLabel(cfg.zone)}</span></div>`+
    `<div class="tiny">${a.closed?'Đã đóng':'Đang chạy · Chờ nến đóng để xác nhận'} · Giá ${fmt(b[4])} · OP ${fmt(r.op)}</div>`;
  html+=group('Tam Điểm Hội Tụ',r.tri,
    check(r.streak>=cfg.consecutive,`Nến ${up?'vàng trên':'đỏ dưới'} OP`,`${r.streak} / ${cfg.consecutive}`)+
    check(flows===3,`KSI ${up?'xanh':'đỏ'} liên tiếp`,`${flows} / 3`)+
    check(kcxs===3,up?'KCX trống (Bullishness)':'KCX xanh dương, chưa Xtreme',`${kcxs} / 3`));
  html+=group('Nhấn chìm M5',r.engulf,tf==='5m'?
    check(a.turn && r.previousRun>=2 && r.previousRun<=3,'Đổi màu sau 2–3 nến trái màu',a.turn?`${r.previousRun} nến`:'Chưa đổi màu')+
    check(r.bias && r.bias===a.turn,'Đổi màu đúng phía OP')+check(r.covers,'Thân mới bao trọn và lớn hơn thân trước')+
    check(r.shortWicks,'Hai râu đều ngắn hơn thân')+(cfg.engulfFlow?check(r.flow,'KSI cùng chiều'):''):
    '<p>Chọn khung 5m trên thanh công cụ để kiểm tra mẫu này.</p>');
  html+=group(sellDL?'Xác nhận kim cương cam':'Xác nhận kim cương xanh',dlOK,
    check(!!dlDir,sellDL?'Nến trước có kim cương cam':'Nến trước có kim cương xanh',dlDir?`DL ${fmt(dl)}`:'')+
    check(dlDir && (dlDir>0?b[3]>=dl:b[2]<=dl),dlDir>0?'Đáy không xuyên DL':'Đỉnh không vượt DL',fmt(dlDir>0?b[3]:b[2]))+
    check(dlDir && (dlDir>0?b[4]>dl:b[4]<dl),dlDir>0?'Đóng trên DL':'Đóng dưới DL',fmt(b[4]))+
    check(r.shortWicks,'Hai râu đều ngắn hơn thân'));
  if (r.zebra) html+='<div class="reading"><b>Cảnh báo Zebra:</b> Giá đổi màu liên tục trong 5 nến gần đây — thị trường giằng co, thận trọng tín hiệu nhiễu.</div>';
  if (r.labels.length) html+=`<div class="reading">${r.labels.join(' · ')}</div>`;
  if (plan) html+=title('Mô phỏng 1R · '+(plan.direction>0?'Mua':'Bán'))+kv('Giá đóng',fmt(plan.entry))+kv('Dừng lỗ',fmt(plan.stop),'down')+kv('Mục tiêu',fmt(plan.target),'up');
  html+=`<div class="tiny">TĐ, NC và DL✓ đánh dấu nến xác nhận. Mỗi chuỗi Tam Điểm chỉ đánh dấu lần đầu. Tín hiệu ước tính từ dữ liệu đã tải.</div></div>`;
  html+=`<div id="crazii-handbook" hidden>
    <h3>Bộ công cụ &amp; cách đọc Crazii</h3>
    <div class="rule-group">
      ${kv('OP (Opening Price)','Giá mở phiên — Trên OP chỉ Buy, dưới OP chỉ Sell')}
      ${kv('MLP (Mid-Level Price)','Trung bình Mở + Đóng phiên trước · Mốc neo phụ trợ')}
      ${kv('CCRY / CCYR','Đổi màu nến: Đỏ→Vàng (Mua) · Vàng→Đỏ (Bán)')}
      ${kv('KSI (Big Boys)','Dòng tiền lớn: Xanh gom mua · Đỏ xả bán')}
      ${kv('KCX (Retail Extreme)','Tâm lý nhỏ lẻ: Trống = Bullishness · Xanh dương = Bearishness · Xanh lá ≤ −300 = Xtreme')}
      ${kv('Diamond Line (DML)','Giá đóng tại nến kim cương Major — Ranh giới xu hướng')}
      ${kv('KTR (±1, ±2, ±3)','Biên độ chuẩn ATR phiên × 0,25 — Đặt mục tiêu TP / theo dõi đảo chiều')}
      ${kv('KCL / KCB','Mức quan trọng ngày (KCL) &amp; Đỉnh/Đáy mục tiêu ngày (KCB)')}
      ${kv('GTH &amp; Zebra','Giờ vàng thanh khoản cao (GTH) · Zebra = Đổi màu liên tục cảnh báo sideway')}
    </div>
    <h3>10 Nguyên tắc giao dịch Crazii</h3>
    <ol class="crazii-rules">
      <li><b>Tuân thủ OP tuyệt đối:</b> Trên OP chỉ tìm lệnh Mua, dưới OP chỉ tìm lệnh Bán. Không đánh ngược OP.</li>
      <li><b>Nương theo dòng tiền:</b> Chỉ vào lệnh khi KSI đồng thuận màu với hướng giao dịch, không bắt đỉnh đáy ngược dòng tiền lớn.</li>
      <li><b>Tránh cực điểm KCX:</b> Không bán đuổi khi KCX chạm Xtreme (xanh lá) và chờ màu nến xác nhận đảo chiều.</li>
      <li><b>Chờ nến đóng cửa:</b> Chỉ xác nhận CCRY/CCYR, Tam Điểm, Nhấn chìm hay Diamond Line sau khi cây nến đóng hoàn chỉnh.</li>
      <li><b>Đặt dừng lỗ ngay từ đầu:</b> Luôn xác định SL tại đáy/đỉnh cấu trúc hoặc mức KTR/KCL trước khi vào lệnh.</li>
      <li><b>Không trung bình giá xuống:</b> Tuyệt đối không nhồi thêm lệnh vào vị thế đang thua lỗ.</li>
      <li><b>Quản lý khối lượng chuẩn:</b> Rủi ro cố định mỗi lệnh (1–2% tài khoản), sai khối lượng phải đóng ngay.</li>
      <li><b>Giới hạn số lệnh mở:</b> Không giữ quá nhiều lệnh đồng thời gây phân tán tâm lý và chồng chéo rủi ro.</li>
      <li><b>Ưu tiên giờ vàng GTH:</b> Tập trung giao dịch lúc thanh khoản cao (phiên Âu, phiên Mỹ), tránh giờ nhiễu.</li>
      <li><b>Bảo toàn vốn tinh thần:</b> Dừng đúng kế hoạch khi đạt mục tiêu hoặc chạm giới hạn lỗ ngày; kỷ luật tạo lợi nhuận bền vững.</li>
    </ol>
  </div>`;
  return html+`<div class="actions"><button data-action="settings">Cài đặt</button><a class="outline" href="huong-dan-vao-lenh.html" target="_blank" rel="noopener" style="display:inline-flex;align-items:center;height:32px;padding:0 10px;border-radius:4px;text-decoration:none">Hướng dẫn vào lệnh</a><div class="spacer"></div><button class="primary" data-replay-time="${a.t}">${icon('history')} Phát lại từ đây</button></div>`;
}

export function inspectBar(m,bundle,index,pinned) {
  const i=index==null||!m.bars[index]?m.bars.length-1:index;
  const {cfg}=m, bar=m.bars[i],a=m.osc[i];
  const [t,o,h,l,c,v]=bar, fmt=v=>num(v,m.decimals);
  const lv=sessionLevels(t,bundle.series[bundle.basis].bars,bundle.series['1d']?.bars??[],cfg,bundle.basis,c);
  const signal=a.major?'◆ Major':a.minor?'● Minor':a.turn?'Đổi màu':'—';
  return `<div class="tiny">${pinned?'Đã ghim nến.':'Di chuột để xem. Nhấp vào nến để ghim.'}</div>`+
    title(`${dateTime(t,cfg.zone)} · ${a.closed?'Đã đóng':'Đang chạy'}`)+
    kv('Mở / Đóng',`${fmt(o)} / ${fmt(c)}`,tone(c-o))+kv('Cao / Thấp',`${fmt(h)} / ${fmt(l)}`)+
    kv('Biên độ',fmt(h-l))+kv('Thân nến',percent(h===l?0:Math.abs(c-o)/(h-l)*100))+kv('Khối lượng / tick',v||'—')+
    title('Chỉ báo tại nến')+kv('OP / MLP',`${fmt(lv.op)} / ${fmt(lv.mlp)}`)+kv('Hyper Wave / Tín hiệu',`${num(a.wave)} / ${num(a.signal)}`)+
    kv('Money Flow',num(a.flow,3),tone(a.flow))+kv('KSI / KCX',`${num(a.ksi)} / ${num(a.kcx,1)}`)+
    kv('Đảo chiều',signal+(a.turn>0?' · CCRY':a.turn<0?' · CCYR':''),tone(a.turn))+kv('Diamond Line',fmt(a.dl?.price))+
    `<button class="outline full" data-replay-time="${t}">${icon('history')} Phát lại từ đây</button>`+
    (pinned?'<button class="full" data-action="unpin">Bỏ ghim</button>':'')+summary(m,i)+technical(m,i);
}

function readMarket(m,bundle,csv,i,bias) {
  const c=m.bars[i][4],a=m.osc[i],lv=m.analysisLevels;
  const rows=multiRows(bundle,m,csv,['5m','15m']);
  const sides=rows.map(r=>r.a?.signal!=null?r.a.side:0);
  const same=sides.length===2 && sides[0] && sides[0]===sides[1];
  const mtf=sides.length!==2||sides.includes(0)?'Chưa đủ nến':same?(sides[0]>0?'Cùng vàng':'Cùng đỏ'):'Khác màu';
  const next=lv.levels.filter(l=>l.name.startsWith('KTR') && (l.value-c)*bias>0).sort((x,y)=>Math.abs(x.value-c)-Math.abs(y.value-c))[0];
  const note=[];
  if (!bias) note.push('Chưa xác định được hướng so với OP.');
  else {
    if (a.signal==null) note.push('Thiếu nến để tính màu.');
    else if (a.side!==bias) note.push('Màu nến ngược hướng với vị trí giá so với OP.');
    else if (a.turn) note.push(`${a.turn>0?'CCRY trên':'CCYR dưới'} OP vừa xuất hiện.`);
    else note.push('Nến cùng hướng OP, chưa có lần đổi màu mới.');
    if (a.flow==null) note.push('Thiếu dữ liệu KSI.');
    else if (Math.sign(a.flow)!==bias) note.push('KSI chưa đồng thuận.');
    if (a.dl && (c-a.dl.price)*bias<0) note.push('Giá ở phía đối diện của Diamond Line.');
    if (lv.mlp!=null && (c-lv.mlp)*bias<0) note.push('Giá đang nằm giữa OP và MLP.');
    if (a.kcx!==null && a.kcx<=-m.cfg.extreme) note.push('KCX chạm Xtreme. Quan sát màu nến tiếp theo.');
    if (m.rules[i]?.zebra) note.push('Cảnh báo Zebra: đổi màu liên tục, dễ nhiễu.');
  }
  const ktrZone=lv.ktr && lv.op!=null ? ((c-lv.op)/lv.ktr).toFixed(2)+'× KTR' : '—';
  return kv('M5 / M15',mtf,same?tone(sides[0]):'')+
    kv('Biên độ so với OP',ktrZone,tone(c-(lv.op??c)))+
    (next?kv(next.name+' kế tiếp',num(next.value,m.decimals)):'')+
    `<div class="reading">${note.join(' ')}</div>`;
}

export function panel(m,bundle,tab,csv,q,loading) {
  if (!m) return empty(loading?'Đang tải nến…':'Chưa có nến.');
  const {symbol,tf,levels:lv,cfg,osc,bars,decimals}=m;
  const fmt=v=>num(v,decimals);
  const current=bars.at(-1);
  const i=bars.length-1-(cfg.confirmed && m.lastOpen ? 1:0);
  const a=osc[i];
  if (tab==='multi') {
    const rows=multiRows(bundle,m,csv);
    const row=({tf:k,a,offline})=>`<button class="tf-row ${tf===k?'active':''}" data-frame="${k}"><b>${k}${offline?' *':''}</b>
      <span style="color:${a?.side>0?cfg.bull:cfg.bear}">${a?(a.side>0?'Vàng':'Đỏ'):'—'}</span>
      <span class="${tone(a?.flow)}">${num(a?.ksi)}</span><span>${num(a?.kcx,1)}</span></button>`;
    return `<div class="tf-row"><span>Khung</span><span>Nến</span><span>KSI</span><span>KCX</span></div>`+rows.map(row).join('')+
      `<p class="tiny">${loading?'Đang tải các khung…':'Nến đã đóng · KSI và KCX ước tính.'} ${rows.some(r=>r.offline)?'* Dữ liệu đã lưu.':''}</p>`;
  }
  if (tab==='levels') {
    const levels=lv.levels.slice();
    if (a?.dl) levels.push({name:'Diamond Line',value:a.dl.price,color:a.dl.side>0?cfg.majorUp:cfg.majorDown});
    levels.push({name:'Giá nến cuối',value:current[4],color:'#ffca59'});
    return title(`Phiên ${dateLabel(lv.start,cfg.zone)} · ${cfg.session} ${tzLabel(cfg.zone)}`)+
      levels.sort((a,b)=>b.value-a.value).map(l=>kv(`<i class="swatch" style="color:${l.color}"></i>${l.name}`,fmt(l.value),l.name==='Giá nến cuối'?'gold':'')).join('')+
      title('Biên độ phiên')+kv('ATR',fmt(lv.atr))+kv('KTR',fmt(lv.ktr))+
      `<p class="tiny">${lv.approx?'≈ ':''}${lv.basis} · ${lv.count}/${cfg.atrPeriod} phiên. ${lv.ktr===null?'Thiếu lịch sử tính KTR.':''} ${lv.op===null?'Thiếu giá đầu phiên.':''} Pivot ước tính.</p>`+
      `<button class="outline full" data-action="settings">${icon('sliders-horizontal')} Cài đặt mức giá</button>`;
  }
  const {bias,count,total}=alignment(m,i);
  const quote=q && !q.closed && !q.stale ? q:null;
  const p=quote?.price??current[4];
  const pct=quote?.change;
  const label=a?.closed?'Nến đóng':'Nến đang chạy';
  const time=a?dateLabel(a.t,cfg.zone)+' '+clock(a.t,cfg.zone):'—';
  let html=`<div class="instrument-head flex">${avatar(symbol)}<div><b>${symbol}</b><small>${instruments[symbol]}</small></div></div>
    <div class="big-price">${fmt(p)} <small class="${tone(pct)}">${Number.isFinite(pct)?percent(pct):''}</small></div>
    <div class="tiny">${quote?`Bid ${fmt(quote.bid)} &nbsp; / &nbsp; Ask ${fmt(quote.ask)}`:`${m.source} · ${dateTime(current[0],cfg.zone)}`}</div>`;
  if (!a) return html+empty('Đang chờ nến đóng.');
  html+=title(`${label} · ${tf} · ${time}`)+
    `<div class="verdict ${tone(bias)}"><span>${icon(bias>0?'trending-up':bias<0?'trending-down':'move-horizontal')}${bias>0?'Trên OP':bias<0?'Dưới OP':'Chờ xác nhận'}</span>
      <small>${bias?`${count}/${total} cùng hướng`:'—'}</small></div>`+
    kv('Giá mở phiên · OP',fmt(m.analysisLevels.op))+kv('Trung bình · MLP',fmt(m.analysisLevels.mlp))+
    kv('Màu nến',`<em style="color:${a.side>0?cfg.bull:cfg.bear}">${a.side>0?'Vàng':'Đỏ'} ${a.turn>0?'· CCRY':a.turn<0?'· CCYR':''}</em>`)+
    kv('KSI',a.flow===null?'—':`${a.flow>0?'Mua':a.flow<0?'Bán':'Ngang'} · ${num(a.ksi,3)}`,tone(a.flow))+
    kv('KCX',a.kcx===null?'—':`${a.kcx<=-cfg.extreme?'Xtreme':a.kcx<=-cfg.bearish?'Bearishness':'Bullishness'} · ${num(a.kcx,1)}`)+
    kv('Diamond Line',fmt(a.dl?.price),tone(a.dl?.side))+readMarket(m,bundle,csv,i,bias)+summary(m,i)+technical(m,i,true);
  if (m.st) {
    const {stats:s,trade}=m.st, evaluated=s.wins+s.losses;
    html+=title('TUN V2 · Nến đã đóng')+kv('Tín hiệu / đã xét',`${s.signals} / ${evaluated}`)+kv('TP1 / SL',`${s.wins} / ${s.losses}`)+
      kv('Tỷ lệ chạm TP1',evaluated?num(100*s.wins/evaluated)+'%':'—')+kv('Bị thay thế',s.cancelled)+kv('Kết quả trước phí',num(s.wins*0.75-s.losses)+'R');
    if (trade) html+=title(`Kế hoạch gần nhất · ${trade.side>0?'BUY':'SELL'}`)+kv('Entry',fmt(trade.entry))+kv('SL',fmt(trade.stop),'down')+
      trade.targets.map((v,j)=>kv('TP'+(j+1)+(trade.hit>j?' ✓':''),fmt(v),'up')).join('');
  }
  return html+`<button class="outline full" data-action="signals">${icon('activity')} Lịch sử tín hiệu</button>`;
}

export function signalList(m,all,patternsOnly=false) {
  if (!m) return empty('Chưa có nến.');
  const items=[];
  for (let i=m.osc.length-1;i>=0;i--) {
    const a=m.osc[i], st=m.st?.data[i],r=m.rules[i];
    if (patternsOnly && !r.plan) continue;
    const labels=[...r.labels];
    if (!patternsOnly) {
      if (a.major) labels.push(a.major>0?'◆ Major Buy':'◆ Major Sell');
      else if (a.minor) labels.push(a.minor>0?'● Minor Buy':'● Minor Sell');
      if (a.turn && all) labels.push(a.turn>0?'CCRY':'CCYR');
      if (st?.entry && (a.closed||!m.cfg.confirmed)) labels.push(st.entry>0?'V2 BUY':'V2 SELL');
    }
    if (!labels.length) continue;
    items.push(`<button class="list-item" data-replay-time="${a.t}"><time>${dateLabel(a.t,m.cfg.zone)} ${clock(a.t,m.cfg.zone)}</time>
      <span class="${tone(r.plan?.direction||a.turn||st?.entry)}">${labels.join(' · ')}${a.closed?'':' *'}</span><b>${num(m.bars[i][4],m.decimals)}</b>${icon('chevron-right')}</button>`);
    if (items.length===250) break;
  }
  return items.join('')||empty('Chưa có tín hiệu trên các nến đã tải.');
}

export function calendarList(data,currency,impact,zone) {
  const events=data.events.filter(e=> (!currency||currency===e.currency) && (!impact||e.importance===impact));
  let lastDay='';
  const rows=events.map(e=>{
    const t=Date.parse(e.time)/1000;
    if (!Number.isFinite(t)) return '';
    const day=dateLabel(t,zone,true), header=day!==lastDay?title(day+(day===dateLabel(now(),zone,true)?' · Hôm nay':'')):'';
    lastDay=day;
    const val=v=>v==null?'—':esc(v)+(e.unit==='percent'?'%':'');
    return header+`<div class="calendar-row"><span>${e.timeMode==='exact'?clock(t,zone):'—'}</span>
      <b class="${e.importance==='high'?'down':'gold'}">${esc(e.currency)}</b><span>${esc(e.name)}</span><b>${val(e.actual)}</b><span>${val(e.forecast)}</span><span>${val(e.previous)}</span></div>`;
  }).join('');
  return `<div class="tiny">Biquote · ${dateTime(data.fetched,zone)} ${tzLabel(zone)}${data.offline?' · Đã lưu':''} · <span class="down">Cao</span> / <span class="gold">Trung bình</span></div>
    <div class="calendar-table"><div class="calendar-row">${['Giờ','Tiền tệ','Sự kiện','Thực tế','Dự báo','Kỳ trước'].map(k=>`<small>${k}</small>`).join('')}</div>${rows||empty('Không có sự kiện phù hợp.')}</div>`;
}
