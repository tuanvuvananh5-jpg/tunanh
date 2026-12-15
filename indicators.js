// All bars are [UTC seconds, open, high, low, close, volume], oldest first.
export const periods = {'1m':60, '5m':300, '15m':900, '30m':1800, '1h':3600, '4h':14400, '1d':86400};
export const defaults = {
  session:'05:00', zone:7, basis:'1h', op:true, mlp:true, pivot:true, limitPivot:true, pivotMax:6,
  ktr:true, atrPeriod:14, multiple:0.25, steps:3, labels:true, prices:true, extend:3,
  opColor:'#ffffff', mlpColor:'#7cfc00', pivotColor:'#e040fb', k1:'#7cfc00', k2:'#ffff00', k3:'#daa520',
  opWidth:1, mlpWidth:1, pivotWidth:1, colored:true, waveLength:7, smooth:3, average:'SMA',
  bull:'#fdd835', bear:'#f23645', stdBull:'#26cfac', stdBear:'#fa5c6b', changes:false, major:true, minor:true, majorSize:15, minorSize:9,
  majorUp:'#00bcd4', majorDown:'#ff9800', minorUp:'#089981', minorDown:'#f23645',
  reversal:4, confirmed:true, diamond:true, lineCount:1, flowLength:35, flowSmooth:6,
  ksi:true, ksiScale:0.2, cap:true, ksiWidth:2, ksiGreen:'#00a000', ksiRed:'#ff0000', ksiStatus:true,
  kcx:true, kcxScale:7.5, extreme:300, bearish:100, kcxWidth:2, kcxBlue:'#1e90ff', kcxGreen:'#00ff00', kcxStatus:true,
  grid:true, supertrend:false, trades:true, stFactor:2.5, stLength:14, wma:false,
  kcl:false, kcb:false, gth:false, gthStart:'19:00', gthEnd:'23:00',
  gthPreset:'Canva', consecutive:4, engulfFlow:false, patternTri:true,patternEngulf:true,patternDiamond:true,volumeFactor:2,
  emaFast:true, fastLength:30, emaSlow:false, slowLength:200, vwap:false, bbands:false, bbPeriod:20, bbMult:2,
  rsi:false, rsiPeriod:14, macd:false, macdFast:12, macdSlow:26, macdSignal:9,
};

export function aggregate(bars, seconds, offset=0) {
  const out=[];
  for (const [time,o,h,l,c,v] of bars) {
    const start=Math.floor((time-offset)/seconds)*seconds+offset;
    const a=out.at(-1);
    if (!a || a[0]!==start) out.push([start,o,h,l,c,v]);
    else {
      a[2]=Math.max(a[2],h); a[3]=Math.min(a[3],l); a[4]=c; a[5]+=v;
    }
  }
  return out;
}

export function sessionOffset(cfg) {
  const [hh,mm]=cfg.session.split(':').map(Number);
  return (hh-cfg.zone)*3600+mm*60;
}

const day=86400;
export const sessionTime=(t,offset)=>Math.floor((t-offset)/day)*day+offset;

function weighted(bars,n) {
  if (bars.length<n) return null;
  return bars.slice(-n).reduce((sum,b,i)=>sum+b[4]*(i+1),0)*2/(n*(n+1));
}

// Compute the levels at the open of the session containing t. Never use a
// partly formed daily candle for an earlier session during replay.
export function sessionLevels(t,base,daily,cfg,baseTF,price) {
  const offset=sessionOffset(cfg);
  const start=sessionTime(t,offset);
  const step=periods[baseTF];
  const source=base.filter(b=>b[0]<=t && (b[0]>=start || b[0]+step<=t));
  const sessions=aggregate(source,day,offset);
  const current=sessions.at(-1)?.[0]===start ? sessions.pop() : null;
  const partial=source.length && step<day && source[0][0]-sessionTime(source[0][0],offset)>Math.max(step,3600);
  if (partial && sessions.length) sessions.shift();
  const older=daily.filter(b=>b[0]+day<=start);
  const boundary=sessions[0]?.[0]??start;
  const fill=step<day && sessions.length<cfg.atrPeriod
    ? older.filter(b=>b[0]+day<=boundary).slice(-(cfg.atrPeriod+1-sessions.length)) : [];
  const history=fill.concat(sessions);
  const old=history.at(-1);
  const dailyOpen=daily.findLast(b=>b[0]>=start && b[0]<=t);
  const useDaily=!current || (partial && source[0][0]>=start);
  const op=useDaily ? dailyOpen?.[1]??null : current[1];
  const mlp=old ? (old[1]+old[4])/2 : null;
  // A transparent classic floor-pivot estimate, independent of proprietary levels.
  const pivot=old ? (old[2]+old[3]+old[4])/3 : null;
  const p1=old ? 2*pivot-old[3] : null, p2=old ? 2*pivot-old[2] : null;
  const ranges=history.map((bar,i)=>trueRange(bar,history[i-1]?.[4]));
  const atr=ranges.length>=cfg.atrPeriod ? ranges.slice(-cfg.atrPeriod).reduce((a,b)=>a+b,0)/cfg.atrPeriod : null;
  const ktr=atr===null ? null : atr*cfg.multiple;
  const levels=[];
  function add(name,value,color,show,width=1,dash=[]) {
    if (Number.isFinite(value)) levels.push({name,value,color,show,width,dash});
  }
  add('OP',op,cfg.opColor,cfg.op,cfg.opWidth,[3,4]);
  add('MLP',mlp,cfg.mlpColor,cfg.mlp,cfg.mlpWidth);
  for (const [name,v] of [['Pivot 1',p1],['Pivot 2',p2]]) {
    const far=cfg.limitPivot && ktr && op!==null && Math.abs(v-op)>cfg.pivotMax*ktr;
    add(name,v,cfg.pivotColor,cfg.pivot&&!far,cfg.pivotWidth);
  }
  if (ktr && op!==null) for (let n=1;n<=cfg.steps;n++) {
    const color=cfg['k'+Math.min(n,3)];
    add('KTR +'+n,op+n*ktr,color,cfg.ktr,1,[6,5]);
    add('KTR −'+n,op-n*ktr,color,cfg.ktr,1,[6,5]);
  }
  for (const n of [30,200]) add('WMA '+n,weighted(older,n),'#91afff',cfg.wma,1,[5,3]);
  if (cfg.kcl) {
    const change=oscillators(older,cfg).findLast(a=>a.turn && a.turn*a.flow>0);
    if (change) add('KCL ≈',older.find(b=>b[0]===change.t)[4],'#ef96cd',true,2);
  }
  if (cfg.kcb && op!=null && price!=null && price!==op) {
    // Working proxy: retain the two nearest D1 highs or lows which later
    // completed candles have not crossed, on the current side of the open.
    const side=Math.sign(price-op), field=side>0?2:3, targets=[];
    let edge=price;
    for (let i=older.length-1;i>=0;i--) {
      const v=older[i][field];
      if ((v-edge)*side<=0) continue;
      targets.push(v); edge=v;
    }
    targets.slice(0,2).forEach((v,i)=>add(`KCB ${i+1} ≈`,v,'#b29aff',true,1,[4,4]));
  }
  const doji=old && old[2]>old[3] && Math.abs(old[1]-old[4])<=(old[2]-old[3])*0.15;
  return {start,op,mlp,p1,p2,atr,ktr,levels,doji,count:Math.min(history.length,cfg.atrPeriod),
    basis:baseTF+(fill.length||useDaily&&dailyOpen?' + 1d':''),approx:!!fill.length || useDaily || offset%step!==0};
}

function trueRange(b,prev=b[4]) {
  return Math.max(b[2],prev)-Math.min(b[3],prev);
}
const ema=(prev,val,n)=>prev==null ? val : prev+(val-prev)*2/(n+1);

// Price-derived estimates. The scale factors and display conventions were
// observed on the user's chart. The oscillator inputs and reversals are local.
export function oscillators(bars,cfg,lastOpen=false) {
  const out=[], signed=[], totals=[];
  let wave=null, signal=null, flow=null, net=0, gross=0, side=0, dl=null, prevPrice;
  let lastMajor=-Infinity, lowWave=0, highWave=0;
  const n=cfg.waveLength, f=cfg.flowLength, s=cfg.smooth;
  for (let i=0;i<bars.length;i++) {
    const [t,o,h,l,c,vol]=bars[i];
    const price=(h+l+c)/3;
    const dir=Math.sign(price-(prevPrice??price));
    const weight=price*(vol>0?vol:1);
    prevPrice=price;
    signed.push(dir*weight); totals.push(Math.abs(dir)*weight);
    net+=signed[i]-(signed[i-f]??0); gross+=totals[i]-(totals[i-f]??0);
    if (i>=f) flow=ema(flow,gross>0 ? 50*net/gross : 0,cfg.flowSmooth);
    if (i>=n-1) {
      let hi=h,lo=l;
      for (let j=i-n+1;j<i;j++) { hi=Math.max(hi,bars[j][2]); lo=Math.min(lo,bars[j][3]); }
      wave=ema(wave,hi>lo ? 100*((c-lo)/(hi-lo)-0.5) : 0,s);
      if (cfg.average==='EMA') signal=ema(signal,wave,s);
      else if (i>=n+s-2) {
        let sum=wave;
        for (let j=i-s+1;j<i;j++) sum+=out[j].wave;
        signal=sum/s;
      }
    }
    const before=side;
    if (signal!==null && wave!==signal) side=Math.sign(wave-signal);
    const closed=!(lastOpen && i===bars.length-1);
    const turn=before && before!==side && (closed||!cfg.confirmed) ? side : 0;
    let major=0,minor=0;
    if (turn) {
      const depth=turn>0 ? -lowWave : highWave;
      const threshold=20+cfg.reversal*4;
      if (flow!==null && depth>=threshold && turn*flow<8 && i-lastMajor>cfg.reversal) {
        major=turn; lastMajor=i; dl={t,price:c,side:turn};
      } else if (depth>12) minor=turn;
    }
    if (side!==before) { lowWave=0; highWave=0; }
    lowWave=Math.min(lowWave,wave??0); highWave=Math.max(highWave,wave??0);
    const ksi=flow===null ? null : Math.min(cfg.cap?4:Infinity,Math.abs(flow)*cfg.ksiScale);
    const kcx=wave===null ? null : Math.max(-400,Math.min(0,wave*cfg.kcxScale));
    out.push({t,wave,signal,flow,ksi,kcx,side:side||Math.sign(c-o),turn,major,minor,dl,closed});
  }
  return out;
}

// Default Supertrend, re-entry and TP1 accounting from TUN-SUPERTREND-V2.pine.
// Positive side means bullish here, the opposite of Pine's stDirection.
export function supertrend(bars,cfg) {
  let atr=0,upper,lower,side=0,ma,armed=false,trade=null;
  const data=[], stats={signals:0,wins:0,losses:0,cancelled:0};
  const length=cfg.stLength;
  for (let i=0;i<bars.length;i++) {
    const [t,,h,l,c]=bars[i], prev=bars[i-1]?.[4];
    const tr=trueRange(bars[i],prev);
    const priorMA=ma;
    ma=ema(ma,c,9);
    atr=i<length ? atr+tr/length : atr+(tr-atr)/length;
    if (i<length-1) { data.push({side:0,ma}); continue; }
    const mid=(h+l)/2, width=cfg.stFactor*atr;
    upper=upper==null||prev>upper ? mid+width : Math.min(upper,mid+width);
    lower=lower==null||prev<lower ? mid-width : Math.max(lower,mid-width);
    const old=side;
    side=!old ? -1 : old<0 ? (c>upper?1:-1) : (c<lower?-1:1);
    const st=side>0 ? lower : upper;
    const ready=trade?.hit===3 && trade.side===side;
    const reverse=old && side!==old;
    const crossUp=c>ma && prev<=priorMA, crossDown=c<ma && prev>=priorMA;
    const back=side>0 ? (l<=st && c>st)||(l<=ma && c>ma)||(armed&&crossUp)
                      : (h>=st && c<st)||(h>=ma && c<ma)||(armed&&crossDown);
    if (ready && (side>0 ? crossDown : crossUp)) armed=true;
    const entry=atr>0 && (reverse||(ready&&back)) ? side : 0;
    let hit=0;
    if (entry) {
      if (trade?.hit===0) stats.cancelled++;
      const risk=side*atr*2.5;
      trade={t,side,entry:c,stop:c-risk,targets:[0.75,1.5,2.1].map(r=>c+r*risk),hit:0};
      stats.signals++; armed=false;
    } else if (trade && trade.hit>=0) {
      const buy=trade.side>0;
      if (!trade.hit && (buy ? l<=trade.stop : h>=trade.stop)) {
        trade.hit=-1; stats.losses++;
      } else {
        while (trade.hit<3 && (buy ? h>=trade.targets[trade.hit] : l<=trade.targets[trade.hit])) {
          if (!trade.hit) stats.wins++;
          hit=++trade.hit;
        }
      }
    }
    data.push({side,ma,st,entry,hit});
  }
  return {data,trade,stats};
}
