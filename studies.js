import {sessionOffset,sessionTime} from './indicators.js';

const ema=(last,v,n)=>last==null?v:last+2*(v-last)/(n+1);
const body=b=>Math.abs(b[4]-b[1]);
const wick=b=>Math.max(b[2]-Math.max(b[1],b[4]),Math.min(b[1],b[4])-b[3]);

export const colors={fast:'#60baff',slow:'#e49aff',vwap:'#43dfca',mid:'#99a9dc',high:'#8497da',low:'#8497da',
  rsi:'#c89bff',macd:'#61afff',signal:'#ffb459'};

export function overlays(cfg) {
  const lines=[];
  if (cfg.emaFast) lines.push(['fast','EMA '+cfg.fastLength]);
  if (cfg.emaSlow) lines.push(['slow','EMA '+cfg.slowLength]);
  if (cfg.vwap) lines.push(['vwap','VWAP']);
  if (cfg.bbands) lines.push(['mid',`BB ${cfg.bbPeriod} × ${cfg.bbMult}`],['high'],['low']);
  return lines;
}

export function studies(bars,cfg) {
  const out=[], offset=sessionOffset(cfg),len=cfg.bbPeriod,period=cfg.rsiPeriod;
  let fast,slow,e1,e2,signal,up=0,down=0,sum=0,weighted=0,volume=0,session;
  for (let i=0;i<bars.length;i++) {
    const [t,,h,l,c,vol]=bars[i],day=sessionTime(t,offset);
    if (day!==session) {session=day;weighted=0;volume=0;}
    if (vol>0) {volume+=vol;weighted+=(h+l+c)/3*vol;}
    fast=ema(fast,c,cfg.fastLength);slow=ema(slow,c,cfg.slowLength);
    e1=ema(e1,c,cfg.macdFast);e2=ema(e2,c,cfg.macdSlow);
    const macd=e1-e2;
    signal=ema(signal,macd,cfg.macdSignal);
    const change=c-(bars[i-1]?.[4]??c);
    up=i<=period?up+Math.max(change,0)/period:up+(Math.max(change,0)-up)/period;
    down=i<=period?down+Math.max(-change,0)/period:down+(Math.max(-change,0)-down)/period;
    const rsi=i<period?null:up+down===0?50:100*up/(up+down);
    sum+=c-(bars[i-len]?.[4]??0);
    const mid=i+1>=len?sum/len:null;
    let high=null,low=null;
    if (cfg.bbands && mid!==null) {
      let variance=0;
      for (let k=i-len+1;k<=i;k++) variance+=(bars[k][4]-mid)**2;
      const deviation=cfg.bbMult*Math.sqrt(variance/len);
      high=mid+deviation; low=mid-deviation;
    }
    out.push({session,fast,slow,macd,signal,hist:macd-signal,rsi,mid,high,low,vwap:volume?weighted/volume:null});
  }
  return out;
}

// Only use the first available bar's open, never a later close from its session.
export function opensBySession(base,cfg,step,daily=[]) {
  const offset=sessionOffset(cfg), map=new Map();
  for (const b of base) {
    const day=sessionTime(b[0],offset);
    if (!map.has(day)) map.set(day,b);
  }
  if (base.length) {
    const first=sessionTime(base[0][0],offset);
    if (base[0][0]-first>Math.max(3600,step)) map.delete(first);
  }
  for (const b of daily) {
    const day=sessionTime(b[0],offset);
    if (!map.has(day)) map.set(day,b);
  }
  return map;
}

export function setups(bars,osc,ta,opens,cfg,tf) {
  let streak=0,run=0,prior=0,flips=0,previousMajor=-Infinity,volSum=0;
  const out=[];
  for (let i=0;i<bars.length;i++) {
    const b=bars[i],a=osc[i],day=ta[i].session,old=bars[i-1];
    const first=opens.get(day),op=first && first[0]<=b[0]?first[1]:null;
    const same=day===ta[i-1]?.session;
    const bias=op==null?0:Math.sign(b[4]-op);
    const side=a.signal!=null?a.side:0;
    streak=side && bias===side?(same && prior===side?streak+1:1):0;
    const previousRun=same?run:0;
    run=side?(same && prior===side?run+1:1):0;
    prior=side;
    const flow=!!side && a.flow*side>0;
    const kcx=!!side && a.kcx!=null && (side===1?a.kcx===0:a.kcx<0 && a.kcx>-cfg.extreme);
    const sync=!!(flow && kcx && bias===side);
    const tri=streak>=cfg.consecutive && sync && out[i-1]?.sync && out[i-2]?.sync?side:0;
    const trigger=tri && tri!==out.at(-1)?.tri?tri:0;
    const shortWicks=wick(b)<body(b);
    const covers=!!(old && side && same &&
      (b[4]-b[1])*side>0 && (old[4]-old[1])*side<0 &&
      (b[1]-old[4])*side<=0 && (b[4]-old[1])*side>=0 && body(b)>body(old));
    const qualifies=tf==='5m' && a.turn && bias===side && previousRun>=2 && previousRun<=3 && covers && shortWicks;
    const engulf=qualifies && (!cfg.engulfFlow||flow)?side:0;
    const prevBuyDL=osc[i-1]?.major===1 && same;
    const buyDL=prevBuyDL && b[3]>=old[4] && b[4]>old[4] && shortWicks;
    const prevSellDL=osc[i-1]?.major===-1 && same;
    const sellDL=prevSellDL && b[2]<=old[4] && b[4]<old[4] && shortWicks;
    const diamond=prevBuyDL?(buyDL?1:-1):0;
    const diamondSell=prevSellDL?(sellDL?1:-1):0;
    flips+=(a.turn?1:0)-(osc[i-5]?.turn?1:0);
    const zebra=i>=5 && ta[i-5].session===day && flips>=4;
    const burst=i>=20 && volSum>0 && b[5]>=volSum/20*cfg.volumeFactor;
    volSum+=b[5]-(bars[i-20]?.[5]??0);
    const stacked=a.major && a.major===osc[previousMajor]?.major && i-previousMajor<=5;
    if (a.major) previousMajor=i;
    const labels=[];
    if (a.closed) {
      if (trigger) labels.push(trigger>0?'Tam Điểm ↑':'Tam Điểm ↓');
      if (engulf) labels.push(engulf>0?'Nhấn chìm ↑':'Nhấn chìm ↓');
      if (diamond>0) labels.push('Giữ trên DL');
      if (diamondSell>0) labels.push('Giữ dưới DL');
      if (zebra && !out.at(-1)?.zebra) labels.push('Zebra');
      if (stacked) labels.push('Kim cương lồng ≈');
      if (burst) labels.push('Khối lượng cao');
    }
    let plan=null;
    if (a.closed && (trigger || engulf || buyDL || sellDL)) {
      const direction=trigger||engulf||(buyDL?1:-1);
      const sample=trigger?bars.slice(i+1-cfg.consecutive,i+1):engulf?[b]:[old];
      const stop=direction>0?Math.min(...sample.map(x=>x[3])):Math.max(...sample.map(x=>x[2]));
      const risk=(b[4]-stop)*direction;
      if (risk>0) plan={direction,entry:b[4],stop,target:b[4]+direction*risk};
    }
    out.push({op,bias,streak,sync,flow,kcx,tri,trigger,engulf,diamond,diamondSell,zebra,burst,stacked,labels,plan,
      previousRun,shortWicks,covers});
  }
  return out;
}

export function windows(cfg) {
  if (cfg.gthPreset==='Canva') return [[360,660],[1200,0]];
  if (cfg.gthPreset==='Âu – Mỹ (14–23h)') return [[840,1380]];
  if (cfg.gthPreset==='Mỹ mở cửa (19:30–23:30)') return [[1170,1410]];
  const minutes=s=>{const [h,m]=s.split(':').map(Number);return h*60+m;};
  return [[minutes(cfg.gthStart),minutes(cfg.gthEnd)]];
}

export function inWindow(t,cfg) {
  const min=Math.floor((t+cfg.zone*3600)/60)%1440;
  return windows(cfg).some(([from,to])=>from<to?min>=from&&min<to:min>=from||min<to);
}
