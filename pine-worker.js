// PineTS 0.13.1, LuxAlgo, AGPL-3.0-only. See vendor/PineTS-LICENSE.txt.
import {PineTS} from './vendor/pinets-0.13.1.js';
import {aggregate,periods} from './indicators.js';

const interval=seconds=>seconds===86400?'D':String(seconds/60);
const candles=(bars,step)=>bars.map(([t,open,high,low,close,volume])=>({
  open,high,low,close,volume,openTime:t*1000,closeTime:(t+step)*1000
}));

function localProvider({symbol,tf,decimals,series,source}) {
  const step=periods[tf], cache=new Map();
  const info={ticker:symbol,tickerid:symbol,main_tickerid:symbol,description:symbol,prefix:source,
    root:symbol,timezone:'Etc/UTC',session:'24x7',minmove:1,pricescale:10**decimals,mintick:10**-decimals,
    type:['BTCUSD','ETHUSD','SOLUSD'].includes(symbol)?'crypto':symbol.endsWith('USD')||symbol.startsWith('USD')?'forex':'index',
    currency:symbol==='USDJPY'?'JPY':'USD',basecurrency:symbol.slice(0,3),pointvalue:1,volumetype:'tick'};
  return {
    async getSymbolInfo() {return info;},
    async getMarketData(ticker,frame,limit,start,end) {
      if (ticker && ticker.split(':').at(-1)!==symbol) throw new Error('Chỉ có dữ liệu '+symbol+' trên biểu đồ này.');
      const seconds=/^1?D$/i.test(frame)?86400:Number(frame)*60;
      if (!cache.has(seconds)) {
        const key=Object.keys(periods).find(k=>periods[k]===seconds);
        let rows=series[key];
        if (!rows?.length && seconds>=step && seconds%step===0) rows=aggregate(series[tf],seconds);
        if (!rows?.length) throw new Error('Thiếu nến cho khung '+frame+'.');
        cache.set(seconds,candles(rows,seconds));
      }
      const rows=cache.get(seconds).filter(b=>(!start||b.openTime>=start)&&(!end||b.openTime<=end));
      return limit?rows.slice(-limit):rows;
    }
  };
}

const ignored=new Set(['drawing_polyline','linefill','plotcandle','plotbar']);
const objects=new Set(['label','drawing_line','drawing_box']);
function collect(ctx) {
  const plots=[],unsupported=[],tables=[];
  for (const [name,plot] of Object.entries(ctx.plots)) {
    const o=plot.options??{},style=o.style??'line',data=plot.data;
    if (['none','data_window','status_line','price_scale'].includes(o.display)) continue;
    if (style==='table') {
      for (const table of data.at(-1)?.value??[]) {
        if (!table._deleted && table.cells.some(row=>row.some(c=>c?.text))) tables.push(table.cells);
      }
      continue;
    }
    if (ignored.has(style)) {
      if (data.some(p=>Array.isArray(p.value)?p.value.length:!!p.value)) unsupported.push(style);
      continue;
    }
    if (objects.has(style)) {
      const items=(data.at(-1)?.value??[]).filter(v=>!v._deleted);
      if (items.length) plots.push({name,style,items});
      continue;
    }
    const values=data.map(p=>typeof p.value==='boolean'?Number(p.value):Number.isFinite(p.value)?p.value:null);
    const colors=data.map(p=>p.options?.color??(o.color===null?'transparent':o.color));
    plots.push({name,style,values,colors,options:o});
  }
  if (!plots.length && !tables.length) throw new Error('Chưa có đồ thị để hiển thị. Hãy thêm plot(close) hoặc plotshape(...).');
  return {title:ctx.indicator.title,overlay:!!ctx.indicator.overlay,plots,unsupported,tables};
}

let provider,market;
self.onmessage=async ({data})=>{
  if (data.market) {
    market=data.market;
    provider=localProvider(market);
  }
  try {
    const code=data.code.trim();
    if (!/^\/\/@version\s*=\s*[56]\s*$/m.test(code) || !/^\s*indicator\s*\(/m.test(code))
      throw new Error('Cần khai báo //@version=5 hoặc //@version=6 và indicator(...).');
    if (/^\s*import\s/m.test(code)) throw new Error('Trình chạy cục bộ chưa hỗ trợ import thư viện ngoài.');
    const engine=new PineTS(provider,market.symbol,interval(periods[market.tf]));
    const ctx=await engine.run(code);
    self.postMessage(collect(ctx));
  } catch (error) {
    self.postMessage({error:String(error.message||error)});
  }
};
