import {periods} from './indicators.js';

export const instruments={
  XAUUSD:'Vàng / Đô la Mỹ', XAGUSD:'Bạc / Đô la Mỹ', EURUSD:'Euro / Đô la Mỹ', GBPUSD:'Bảng Anh / Đô la Mỹ',
  USDJPY:'Đô la Mỹ / Yên Nhật', BTCUSD:'Bitcoin / USD', ETHUSD:'Ethereum / USD', SOLUSD:'Solana / USD',
  USOIL:'Dầu thô WTI', UKOIL:'Dầu Brent', USTEC:'Nasdaq 100', US500:'S&P 500', US30:'Dow Jones',
  DXY:'Chỉ số Đô la Mỹ', AUDUSD:'Đô la Úc / USD', USDCHF:'USD / Franc Thụy Sĩ', USDCAD:'USD / Đô la Canada',
  DE30:'DAX', JP225:'Nikkei 225', HK50:'Hang Seng', UK100:'FTSE 100', NVDA:'NVIDIA', AAPL:'Apple', TSLA:'Tesla', XPTUSD:'Bạch kim / USD'
};
export const frames=Object.keys(periods);
export const now=()=>Math.floor(Date.now()/1000);
export const digits=s=>({XAUUSD:3,XAGUSD:3,XPTUSD:3,USDJPY:4,EURUSD:6,GBPUSD:6,AUDUSD:6,USDCHF:6,USDCAD:6,SOLUSD:4,USOIL:3,UKOIL:3,DXY:4}[s]??2);
export const num=(v,n=2)=>Number.isFinite(v)?v.toFixed(n):'—';
export const percent=v=>Number.isFinite(v)?(v>0?'+':'')+num(v)+'%':'—';
export const tone=v=>v>0?'up':v<0?'down':'';
export const pad=v=>String(v).padStart(2,'0');
export const tzLabel=z=>'UTC'+(z>=0?'+':'')+z;
export const stamp=(t,zone=7)=>new Date((t+zone*3600)*1000).toISOString();
export const clock=(t,z,seconds=false)=>stamp(t,z).slice(11,seconds?19:16);
export const dateLabel=(t,z,year=false)=>stamp(t,z).slice(0,10).split('-').reverse().slice(0,year?3:2).join('/');
export const escapeHTML=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function load(key,fallback) {
  try { return JSON.parse(localStorage.getItem('tunlab.'+key))??fallback; } catch { return fallback; }
}
export function save(key,value) {
  try { localStorage.setItem('tunlab.'+key,JSON.stringify(value));return true; } catch {return false;}
}

const BIQUOTE='https://biquote.io/api/';
let staticApi=false;

async function biquoteDirect(path) {
  const [endpoint,qs='']=path.split('?');
  const params=new URLSearchParams(qs);
  const ts=s=>Math.floor(Date.parse(s)/1000);
  if (endpoint==='bars') {
    const symbol=params.get('s'), interval=params.get('tf');
    const res=await fetch(`${BIQUOTE}${encodeURIComponent(symbol)}/ohlc?interval=${encodeURIComponent(interval)}&limit=1000`,{signal:AbortSignal.timeout(14000)});
    if (!res.ok) throw new Error('Không tải được dữ liệu. Hãy kiểm tra kết nối hoặc nhập CSV.');
    const doc=await res.json();
    const bars=[];
    for (const bar of doc.bars??[]) {
      const t=ts(bar.openTime), o=+bar.open, h=+bar.high, l=+bar.low, c=+bar.close;
      if (Number.isFinite(t) && 0<l && l<=Math.min(o,c) && Math.max(o,c)<=h && Number.isFinite(h))
        bars.push([t,o,h,l,c,bar.volume||bar.tickVolume||0]);
    }
    if (!bars.length) throw new Error('Không có nến hợp lệ từ Biquote.');
    bars.sort((a,b)=>a[0]-b[0]);
    return {symbol,interval,bars,source:'Biquote',fetched:now(),offline:false};
  }
  if (endpoint==='quotes') {
    const query=Object.keys(instruments).map(s=>'symbols='+encodeURIComponent(s)).join('&');
    const res=await fetch(`${BIQUOTE}latest?${query}`,{signal:AbortSignal.timeout(14000)});
    if (!res.ok) throw new Error('Không tải được báo giá.');
    const raw=await res.json(), quotes={};
    for (const [k,row] of Object.entries(raw)) {
      if (k in instruments && row && row.mid) quotes[k]={price:row.mid,time:ts(row.timestamp),
        change:row.dayDiffPercent,closed:row.marketState==='closed',stale:!!row.stale,bid:row.bid,ask:row.ask};
    }
    return {quotes,source:'Biquote',fetched:now(),offline:false};
  }
  if (endpoint==='calendar') {
    const res=await fetch(`${BIQUOTE}calendar?importance=medium&countries=US,EU,GB,JP,AU,CA,CN,CH&limit=450`,{signal:AbortSignal.timeout(14000)});
    if (!res.ok) throw new Error('Không tải được lịch kinh tế.');
    const items=await res.json();
    const fields=['time','currency','countryCode','name','importance','unit','actual','forecast','previous','timeMode'];
    return {events:items.map(r=>Object.fromEntries(fields.map(k=>[k,r[k]]))),source:'Biquote',fetched:now(),offline:false};
  }
  throw new Error('Không tải được dữ liệu.');
}

export async function api(path,force=false) {
  if (!staticApi) {
    try {
      const suffix=force ? (path.includes('?')?'&':'?')+'refresh=1' : '';
      const response=await fetch('/api/'+path+suffix,{signal:AbortSignal.timeout(14000)});
      if (response.ok && response.headers.get('content-type')?.includes('json')) return response.json();
      if ([404,405,501].includes(response.status)) staticApi=true;
    } catch (err) {
      if (location.hostname && !['127.0.0.1','localhost'].includes(location.hostname)) staticApi=true;
      else throw err;
    }
  }
  return biquoteDirect(path);
}

export async function fetchPracticeGold() {
  const response=await fetch('./data/xauusd-m5-practice.json',{signal:AbortSignal.timeout(14000)});
  if (!response.ok) throw new Error('Không tải được dữ liệu luyện tập XAUUSD.');
  return response.json();
}

function splitLine(line,sep) {
  const values=[];
  let cell='', quoted=false;
  for (let i=0;i<line.length;i++) {
    const c=line[i];
    if (c==='"') {
      if (quoted && line[i+1]==='"') { cell+='"'; i++; }
      else quoted=!quoted;
    } else if (c===sep && !quoted) { values.push(cell.trim()); cell=''; }
    else cell+=c;
  }
  values.push(cell.trim());
  return values;
}

function asTime(raw,offset) {
  if (/^\d{10}(\.\d+)?$/.test(raw)) return Math.floor(+raw-offset*3600);
  if (/^\d{13}$/.test(raw)) return Math.floor(+raw/1000-offset*3600);
  let iso=raw.replace(/^(\d{4})[./](\d\d)[./](\d\d)/,'$1-$2-$3').replace(' ','T');
  if (/^\d{4}-\d\d-\d\d$/.test(iso)) iso+='T00:00';
  const aware=/(Z|[+-]\d\d:?\d\d)$/i.test(iso);
  return Math.floor(Date.parse(iso+(aware?'':'Z'))/1000)-(aware?0:offset*3600);
}

export function parseCSV(text,offset=0) {
  const lines=text.trim().split(/\r?\n/).filter(s=>s.trim());
  if (lines.length<3) throw new Error('CSV cần tiêu đề và ít nhất 2 nến.');
  const head=lines.shift().replace(/^\uFEFF/,'');
  const sep=[',',';','\t'].sort((a,b)=>head.split(b).length-head.split(a).length)[0];
  const names=splitLine(head,sep).map(x=>x.toLowerCase().replace(/[<> _-]/g,''));
  const find=(...keys)=>names.findIndex(x=>keys.includes(x));
  const dt=find('date'), time=find('time','timestamp','datetime','opentime');
  const cols=[find('open','o'),find('high','h'),find('low','l'),find('close','c')];
  const volume=find('volume','tickvol','tickvolume','vol','v');
  if (cols.includes(-1) || (time<0 && dt<0)) throw new Error('Thiếu cột time (hoặc date), open, high, low, close.');
  const unique=new Map();
  const number=s=>s ? Number(s.replace(',','.')) : NaN;
  for (const line of lines) {
    const row=splitLine(line,sep);
    const t=asTime([row[dt],row[time]].filter(Boolean).join(' '),offset);
    const [o,h,l,c]=cols.map(j=>number(row[j]));
    const v=number(row[volume]);
    if (Number.isFinite(t) && t>0 && t<1e11 && Number.isFinite(h) && l>0 && l<=Math.min(o,c) && Math.max(o,c)<=h)
      unique.set(t,[t,o,h,l,c,Number.isFinite(v)&&v>0?v:0]);
  }
  const bars=[...unique.values()].sort((a,b)=>a[0]-b[0]);
  if (bars.length<2) throw new Error('Không tìm thấy đủ nến hợp lệ. Kiểm tra cột thời gian và OHLC.');
  const diffs=new Map();
  for (let i=1;i<bars.length;i++) {
    const interval=bars[i][0]-bars[i-1][0];
    diffs.set(interval,(diffs.get(interval)??0)+1);
  }
  const seconds=[...diffs].sort((a,b)=>b[1]-a[1])[0][0];
  const tf=frames.find(k=>periods[k]===seconds);
  if (!tf) throw new Error(`Khoảng nến ${seconds} giây chưa được hỗ trợ. Chọn CSV có khung ${frames.join(', ')}.`);
  return {bars,tf,skipped:lines.length-bars.length};
}

export async function readCSV(file,offset) {
  if (file.size>30*1024*1024) throw new Error('Vui lòng chọn tệp dưới 30 MB.');
  const bytes=new Uint8Array(await file.arrayBuffer());
  const enc=bytes[0]===255 || bytes[1]===0 ? 'utf-16le' : bytes[0]===254 ? 'utf-16be' : 'utf-8';
  return parseCSV(new TextDecoder(enc).decode(bytes),offset);
}

export function download(blob,name) {
  const a=document.createElement('a');
  a.href=URL.createObjectURL(blob); a.download=name; a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),3000);
}

export function exportCSV(model) {
  const cfg=model.cfg;
  const lines=['time,open,high,low,close,volume,Hyper Wave,Signal,Money Flow,KSI,KCX,Major,Minor,Diamond Line,Closed,'+
    `OP,EMA ${cfg.fastLength},EMA ${cfg.slowLength},VWAP,BB High,BB Mid,BB Low,RSI ${cfg.rsiPeriod},MACD,MACD Signal,Histogram,Tam Diem,Nhan chim M5,DL confirmed`];
  model.bars.forEach((bar,i)=>{
    const a=model.osc[i],v=model.ta[i],r=model.rules[i];
    lines.push([...bar,a.wave,a.signal,a.flow,a.ksi,a.kcx,a.major,a.minor,a.dl?.price,+a.closed,
      r.op,v.fast,v.slow,v.vwap,v.high,cfg.bbands?v.mid:null,v.low,v.rsi,v.macd,v.signal,v.hist,
      a.closed?r.trigger:null,a.closed?r.engulf:null,a.closed?Number(r.diamond>0):null].join(','));
  });
  download(new Blob([lines.join('\r\n')],{type:'text/csv'}),`TunAnh-${model.symbol}-${model.tf}.csv`);
}
