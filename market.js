import {periods,aggregate,sessionLevels,oscillators,supertrend,sessionOffset,sessionTime} from './indicators.js';
import {api,now,frames,digits} from './data.js';
import {studies,opensBySession,setups} from './studies.js';

export function available(csv,tf) {
  return !csv || periods[tf]%periods[csv.tf]===0;
}

export function localSeries(csv,tf) {
  const bars=tf===csv.tf?csv.bars:aggregate(csv.bars,periods[tf]);
  const fetched=csv.bars.at(-1)[0]+periods[csv.tf];
  return {bars,interval:tf,source:'CSV',offline:false,fetched,symbol:csv.symbol};
}

export async function fetchSeries(symbol,tf,cfg,csv,force=false) {
  const basis=available(csv,cfg.basis)?cfg.basis:csv.tf;
  const list=[...new Set([tf,basis,'1d'])];
  const results=await Promise.allSettled(list.map(k=>csv?localSeries(csv,k):api(`bars?s=${symbol}&tf=${k}`,force)));
  if (results[0].status==='rejected') throw results[0].reason;
  const main=results[0].value;
  const series={};
  results.forEach((r,i)=>{
    if (r.status==='fulfilled' && r.value.source===main.source) series[list[i]]=r.value;
  });
  return {main,series,basis:series[basis]?basis:tf};
}

// Sampled ticks update only the current bar. On a rollover the caller fetches
// a new OHLC batch instead of inventing the intervening candles.
export function applyTick(main,q) {
  if (main.source!=='Biquote' || main.offline || !q || q.stale || q.closed || q.time<(main.updated??main.fetched)) return false;
  const b=main.bars.at(-1);
  if (q.time<b[0] || q.time>=b[0]+periods[main.interval]) return false;
  b[2]=Math.max(b[2],q.price); b[3]=Math.min(b[3],q.price); b[4]=q.price;
  main.updated=q.time;
  return true;
}

export function makeModel(bundle,cfg,replay,csv) {
  const {main,series,basis}=bundle;
  const {interval:tf,symbol,source}=main;
  const bars=replay===null?main.bars:main.bars.slice(0,replay);
  const t=bars.at(-1)[0];
  const asOf=source==='CSV'?main.fetched:Math.min(now(),main.updated??main.fetched);
  const ended=source==='MT5'||t+periods[tf]<=asOf;
  const lastOpen=!ended && bars.length===main.bars.length;
  const cutoff=lastOpen?asOf:t+periods[tf];
  const osc=oscillators(bars,cfg,lastOpen);
  const ta=studies(bars,cfg);
  const opens=opensBySession(series[basis].bars,cfg,periods[basis],series['1d']?.bars);
  const rules=setups(bars,osc,ta,opens,cfg,tf);
  const levelsAt=bar=>sessionLevels(bar[0],series[basis].bars,series['1d']?.bars??[],cfg,basis,bar[4]);
  const levels=levelsAt(bars.at(-1));
  const confirmed=lastOpen && cfg.confirmed ? bars.at(-2) : null;
  const analysisLevels=confirmed && sessionTime(confirmed[0],sessionOffset(cfg))!==levels.start ? levelsAt(confirmed) : levels;
  const st=cfg.supertrend ? supertrend(bars,cfg) : null;
  if (st && lastOpen) {
    const closed=supertrend(bars.slice(0,-1),cfg);
    st.stats=closed.stats;
    if (cfg.confirmed) {
      st.trade=closed.trade;
      st.data.at(-1).entry=0;
    }
  }
  const key=`${symbol}.${tf}.${source}.${csv?.name??''}`;
  return {key,symbol,tf,source,cfg,bars,osc,levels,analysisLevels,st,decimals:digits(symbol),lastOpen,cutoff,
    replay:replay!==null,fileName:csv?.name,ta,rules};
}

export function alignment(m,i=m.bars.length-1) {
  if (i<0) return {bias:0,count:0,total:0};
  const a=m.osc[i], price=m.bars[i][4], lv=m.analysisLevels;
  const bias=lv.op==null || a.t<lv.start ? 0 : Math.sign(price-lv.op);
  const checks=[bias,a.side,Math.sign(a.flow??0),a.dl?Math.sign(price-a.dl.price):0,lv.mlp==null?0:Math.sign(price-lv.mlp)];
  return {bias,count:bias ? checks.filter(v=>v===bias).length:0,total:checks.length};
}

export function multiRows(bundle,m,csv,selected=frames) {
  return selected.filter(tf=>available(csv,tf)).map(tf=>{
    const item=bundle.series[tf];
    if (!item) return {tf};
    const availableUntil=item.source==='MT5'?item.bars.at(-1)[0]+periods[tf]:item.updated??item.fetched;
    const cutoff=Math.min(m.cutoff,availableUntil);
    const bars=item.bars.filter(b=>b[0]+periods[tf]<=cutoff);
    if (!bars.length) return {tf};
    const a=tf===m.tf?m.osc[bars.length-1]:oscillators(bars,m.cfg).at(-1);
    return {tf,a,offline:item.offline,close:bars.at(-1)[4]};
  });
}
