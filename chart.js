import {num,clock,dateLabel,download} from './data.js';
import {periods} from './indicators.js';
import {Drawings} from './drawings.js';
import {colors,overlays,windows} from './studies.js';
import {paintPine,plotRange,plotValue} from './pine.js';

const bg='#131722', grid='#1d2230', axisLine='#2a2e39', muted='#787b86', ink='#d1d4dc';
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
function interval(range,count) {
  const step=range/count, base=10**Math.floor(Math.log10(step));
  return base*([1,2,2.5,5,10].find(x=>x*base>=step)??10);
}

export class Chart {
  constructor(el,ui,onInspect) {
    this.el=el;
    this.canvas=el.querySelector('canvas');
    this.ctx=this.canvas.getContext('2d');
    this.legend=el.querySelector('#legend');
    this.drawing=new Drawings(this,ui);
    this.onInspect=onInspect;
    this.pickReplay=null;
    this.dpr=window.devicePixelRatio||1;
    this.reset();
    new ResizeObserver(()=>this.render()).observe(el);
    document.fonts.ready.then(()=>this.render());
    const canvas=this.canvas;
    const touches=new Map();
    const separation=()=>{
      const [p,q]=touches.values();
      return Math.hypot(p.x-q.x,p.y-q.y);
    };
    let pinch=0;
    canvas.addEventListener('wheel',e=>{
      e.preventDefault();
      if (e.offsetX>=this.right) this.scale=clamp(this.scale*Math.exp(e.deltaY*0.002),0.2,10);
      else this.zoom(e.deltaY<0?1.14:1/1.14,e.offsetX);
      this.render();
    },{passive:false});
    canvas.addEventListener('dblclick',()=>{
      if (this.drawing.current) this.drawing.ui(this.drawing,'','edit');
      else if (this.drawing.tool==='pointer') this.reset();
    });
    canvas.addEventListener('pointerdown',e=>{
      if (!this.model || e.button!==0) return;
      if (e.isTrusted) canvas.setPointerCapture(e.pointerId);
      const p={x:e.offsetX,y:e.offsetY};
      if (e.pointerType==='touch') {
        touches.set(e.pointerId,p);
        if (touches.size===2) {
          pinch=separation(); this.drag=null; this.hover=null; this.drawing.choose('pointer');
        }
      }
      if (!e.isPrimary) return;
      const editing=this.inPlot(p) && this.drawing.down(p);
      this.drag={...p,offset:this.offset,scale:this.scale,shift:this.shift,editing};
      this.move(e);
    });
    canvas.addEventListener('pointermove',e=>{
      if (touches.has(e.pointerId)) touches.set(e.pointerId,{x:e.offsetX,y:e.offsetY});
      if (touches.size===2) {
        const [p,q]=touches.values(),dist=separation();
        if (pinch && dist) this.zoom(dist/pinch,(p.x+q.x)/2);
        pinch=dist;
      } else if (e.isPrimary) this.move(e);
    });
    canvas.addEventListener('pointerup',e=>{
      touches.delete(e.pointerId);
      if (!this.drag || !e.isPrimary) return;
      const p={x:e.offsetX,y:e.offsetY};
      if (this.drag.editing) {
        if (this.inPlot(p) || this.drawing.drag || this.drawing.tool==='brush') this.drawing.up(p);
      } else if (this.inPlot(p) && Math.hypot(p.x-this.drag.x,p.y-this.drag.y)<4) {
        const idx=clamp(this.index(p.x),0,this.model.bars.length-1);
        if (this.pickReplay) this.pickReplay(idx);
        else this.onInspect(idx,true);
      }
      this.drag=null;
      this.request();
    });
    canvas.addEventListener('pointercancel',e=>{touches.delete(e.pointerId);this.drag=null; this.hover=null; this.drawing.choose('pointer');});
    canvas.addEventListener('pointerleave',()=>{if (!this.drag) { this.hover=null; this.onInspect(null); this.request(); }});
  }
  inPlot(p) {return p.x>=0 && p.x<this.right && p.y>this.top-7 && p.y<this.bottom;}

  set(model) {
    this.model=model;
    if (model?.key!==this.key) {
      this.key=model?.key;
      this.drawing.load(model); this.reset();
    } else this.render();
  }
  reset() {
    this.offset=0; this.step=8; this.scale=1; this.shift=0; this.hover=null; this.drag=null;
    this.render();
  }
  zoom(ratio,anchor=this.endX) {
    if (!this.model) return;
    const newStep=clamp(this.step*ratio,1.6,35);
    this.offset+=(this.endX-anchor)*(1/this.step-1/newStep);
    this.step=newStep; this.render();
  }
  move(e) {
    if (!this.model) return;
    const x=e.offsetX, y=e.offsetY;
    this.hover={x,y};
    this.drawing.move(this.hover);
    if (this.drag && !this.drag.editing) {
      if (this.drag.x>=this.right) this.scale=clamp(this.drag.scale*Math.exp((y-this.drag.y)/140),0.2,10);
      else {
        this.offset=this.drag.offset+(x-this.drag.x)/this.step;
        this.shift=this.drag.shift+(y-this.drag.y)/(this.bottom-this.top);
      }
    }
    this.onInspect(clamp(this.index(x),0,this.model.bars.length-1));
    this.canvas.style.cursor=x>=this.right?'ns-resize':this.pickReplay?'col-resize':this.drag && !this.drag.editing?'grabbing':this.drawing.tool==='pointer' && this.drawing.hit(this.hover)?'move':'crosshair';
    this.request();
  }
  request() {
    if (this.pending) return;
    this.pending=requestAnimationFrame(()=>{this.pending=null; this.render();});
  }
  photo() {
    if (!this.model) return;
    this.hover=null; this.render();
    const {symbol,tf,source}=this.model;
    this.ctx.drawImage(document.querySelector('.logo img'),10,4,24,24);
    this.text(`TunAnh   /   ${symbol}   ${tf}   ·   ${source}`,42,16,ink,'left',13,600);
    this.canvas.toBlob(b=>{if (b) download(b,`TunAnh-${symbol}-${tf}.png`);});
    this.request();
  }
  snap(v,width=1) {
    const d=this.dpr||1;
    return (Math.round(v*d)+(Math.round(width*d)%2?0.5:0))/d;
  }
  px(v) {
    const d=this.dpr||1;
    return Math.round(v*d)/d;
  }
  line(x1,y1,x2,y2,color,width=1,dash=[]) {
    const g=this.ctx;
    g.strokeStyle=color; g.lineWidth=width; g.setLineDash(dash);
    const sx1=x1===x2?this.snap(x1,width):x1, sx2=x1===x2?sx1:x2;
    const sy1=y1===y2?this.snap(y1,width):y1, sy2=y1===y2?sy1:y2;
    g.beginPath(); g.moveTo(sx1,sy1); g.lineTo(sx2,sy2); g.stroke();
    g.setLineDash([]);
  }
  text(str,x,y,color=muted,align='left',size=11,weight=450) {
    const g=this.ctx;
    g.font=`${weight} ${size}px Inter, sans-serif`; g.textAlign=align;
    g.textBaseline='middle'; g.fillStyle=color; g.fillText(str,x,y);
  }
  tag(str,x,y,fill,color=bg,align='left',size=11) {
    const g=this.ctx;
    g.font=`600 ${size}px Inter, sans-serif`;
    const width=Math.ceil(g.measureText(str).width)+12;
    const left=this.px(align==='right'?x-width:align==='center'?x-width/2:x);
    const top=this.px(y-9);
    g.fillStyle=fill;
    g.beginPath(); g.roundRect(left,top,width,18,2); g.fill();
    this.text(str,left+width/2,top+9.5,color,'center',size,600);
  }
  render() {
    const pine=this.model?.pine?.filter(s=>s.plots.length)??[],custom=pine.filter(s=>s.overlay),extra=pine.filter(s=>!s.overlay);
    const minHeight=extra.length?260+extra.length*100+((this.model.cfg.ksi||this.model.cfg.kcx)?120:0)+
      (this.model.cfg.rsi?90:0)+(this.model.cfg.macd?90:0):0;
    this.el.style.minHeight=minHeight+'px';
    const g=this.ctx, w=this.el.clientWidth, h=this.el.clientHeight;
    if (!w || !h) return;
    const dpr=this.dpr=window.devicePixelRatio||1;
    if (this.canvas.width!==Math.round(w*dpr) || this.canvas.height!==Math.round(h*dpr)) {
      this.canvas.width=Math.round(w*dpr); this.canvas.height=Math.round(h*dpr);
    }
    g.setTransform(dpr,0,0,dpr,0,0); g.fillStyle=bg; g.fillRect(0,0,w,h);
    const m=this.model;
    if (!m) { this.legend.innerHTML=''; return; }
    const {bars,osc,cfg,tf,decimals,levels,ta,rules}=m;
    const last=bars.length-1, small=w<540;
    const right=this.right=w-(small?72:85);
    const chartEnd=h-29, lines=overlays(cfg);
    const panes=[(cfg.ksi||cfg.kcx)&&'flow',cfg.rsi&&'rsi',cfg.macd&&'macd',...extra].filter(Boolean);
    const head=(w<500?55:40)+(lines.length||custom.length?20:0);
    const free=Math.max(0,chartEnd-head);
    const units=panes.reduce((sum,k)=>sum+(k==='flow'?1.5:1),0);
    const unit=units?Math.min(172,Math.max(free*0.55/units,extra.length?92:0),free*0.19):0;
    const bottom=this.bottom=chartEnd-unit*units;
    const top=this.top=Math.min(head,bottom-20);
    const margin=Math.min(right*0.32,(small?27:72)+cfg.extend*this.step);
    const endX=this.endX=right-margin;
    this.offset=clamp(this.offset,-endX/this.step*0.98,Math.max(0,last-Math.min(last,Math.floor(endX/this.step)*0.65)));
    const end=last-this.offset, step=this.step;
    const x=this.x=i=>endX+(i-end)*step;
    this.fraction=px=>end+(px-endX)/step;
    const index=this.index=px=>Math.round(this.fraction(px));
    const first=clamp(index(0)-1,0,last), stop=clamp(index(right)+1,0,last);
    this.el.querySelector('#latest').hidden=Math.abs(this.offset)<1 && this.scale===1 && Math.abs(this.shift)<0.02;
    let {hi,lo}=plotRange(custom,first,stop);
    for (let i=first;i<=stop;i++) {
      const st=m.st?.data[i]?.st;
      hi=Math.max(hi,bars[i][2],st??-Infinity); lo=Math.min(lo,bars[i][3],st??Infinity);
      for (const [key] of lines) {
        const v=ta[i][key];
        if (v!=null) {hi=Math.max(hi,v);lo=Math.min(lo,v);}
      }
    }
    const range=hi-lo||Math.abs(hi)*0.002||1;
    const mid=(hi+lo)/2, spread=range*0.61*this.scale;
    const max=mid+spread+2*spread*this.shift, min=max-2*spread;
    const y=this.y=v=>top+(max-v)/(max-min)*(bottom-top);
    this.value=py=>max-(py-top)/(bottom-top)*(max-min);
    const price=v=>num(v,decimals);
    const tick=Math.max(10**-decimals,interval(max-min,Math.max(2,Math.floor((bottom-top)/44))));
    for (let n=0;n<100;n++) {
      const v=(Math.ceil(min/tick)+n)*tick;
      if (v>max) break;
      const vy=y(v);
      if (cfg.grid) this.line(0,vy,right,vy,grid);
      this.line(right,vy,right+4,vy,axisLine);
      this.text(price(v),w-9,vy,muted,'right',small?10:11);
    }
    const inc=Math.ceil((small?70:93)/step);
    for (let i=Math.ceil(first/inc)*inc;i<=stop;i+=inc) {
      const time=bars[i][0], vx=x(i);
      if (vx>right-15 || vx<16) continue;
      if (cfg.grid) this.line(vx,0,vx,chartEnd,grid);
      this.line(vx,chartEnd,vx,chartEnd+4,axisLine);
      const newDay=i>0 && dateLabel(time,cfg.zone)!==dateLabel(bars[Math.max(0,i-inc)][0],cfg.zone);
      const label=tf==='1d'||newDay ? dateLabel(time,cfg.zone,tf==='1d') : clock(time,cfg.zone);
      this.text(label,vx,h-14,newDay?ink:muted,'center',11);
    }
    this.line(right,0,right,chartEnd,axisLine); this.line(0,chartEnd,w,chartEnd,axisLine);
    const at=this.hover?clamp(index(this.hover.x),0,last):last;
    const bar=bars[at], a=osc[at];
    const color=b=>b[4]>=b[1]?(cfg.stdBull||'#26cfac'):(cfg.stdBear||'#fa5c6b');
    const data=`<b>${dateLabel(bar[0],cfg.zone)} ${clock(bar[0],cfg.zone)}</b>`+
      ['O','H','L','C'].map((k,i)=>`<span>${k} <em style="color:${color(bar)}">${price(bar[i+1])}</em></span>`).join('');
    this.legend.innerHTML=`<strong>${m.symbol} · ${tf}</strong><span class="ohlc">${data}</span>`;
    let left=12;
    for (const [key,name] of lines) {
      if (!name) continue;
      const label=name+(w>=lines.length*115?'  '+price(ta[at][key]):'');
      this.text(label,left,top-17,colors[key],'left',11,550);
      left+=g.measureText(label).width+16;
    }
    for (const entry of custom) {
      const p=entry.plots.find(plot=>plot.values && !['barcolor','background','fill'].includes(plot.style));
      const label=entry.name+(p?'  '+price(plotValue(p,at)):'');
      if (left+g.measureText(label).width>w-12) break;
      this.text(label,left,top-17,p?.colors[at]||'#c2cfdf','left',11,600);
      left+=g.measureText(label).width+16;
    }
    g.save(); g.beginPath(); g.rect(0,top-7,right,bottom-top+7); g.clip();
    this.text('TunAnh · Crazii',14,bottom-18,'#d1d4dc14','left',15,700);
    if (cfg.gth && tf!=='1d') {
      for (const [from,to] of windows(cfg)) for (const [minutes,col] of [[from,'#32d4a0'],[to,'#ff6277']]) {
        const seconds=minutes*60-cfg.zone*3600;
        for (let i=first;i<=stop;i++) {
          const delta=((seconds-bars[i][0])%86400+86400)%86400;
          if (delta>=periods[tf]) continue;
          const px=x(i)+(delta/periods[tf]-0.5)*step;
          this.line(px,top,px,bottom,col+'9a',1,[4,4]);
          if (step>3) this.text('GTH',px+3,top+5,col,'left',10);
        }
      }
    }
    const marks=[];
    const locate=this.locate=t=>{
      let l=0,r=bars.length;
      while (l<r) {const i=(l+r)>>1; if (bars[i][0]<t) l=i+1; else r=i;}
      return l;
    };
    const level=(name,v,t,col,width=1,dash=[])=>{
      const pos=y(v), start=t<bars[0][0]?0:Math.max(0,x(locate(t))-step/2);
      if (pos<top || pos>bottom || start>right) return;
      this.line(start,pos,right,pos,col+'aa',width,dash);
      if (cfg.labels) marks.push({pos,col,label:name+(!small&&cfg.prices?'  '+price(v):'')});
    };
    for (const item of levels.levels) {
      if (item.show) level(item.name,item.value,levels.start,item.color,item.width,item.dash);
    }
    if (cfg.diamond) {
      for (let i=last,count=0;i>=0 && count<cfg.lineCount;i--) {
        if (!osc[i].major) continue;
        level('DL',bars[i][4],bars[i][0],osc[i].major>0?cfg.majorUp:cfg.majorDown); count++;
      }
    }
    if (cfg.bbands) {
      const start=Math.max(first,cfg.bbPeriod-1);
      if (start<=stop) {
        g.fillStyle=colors.high+'12'; g.beginPath();
        for (let i=start;i<=stop;i++) g.lineTo(x(i),y(ta[i].high));
        for (let i=stop;i>=start;i--) g.lineTo(x(i),y(ta[i].low));
        g.closePath(); g.fill();
      }
    }
    for (const [key] of lines) this.curve(key,y,first,stop,key==='mid'?[4,4]:[]);
    for (const entry of custom) paintPine(this,entry,y,first,stop,top,bottom);
    if (m.st) {
      const {data,trade}=m.st;
      for (let i=first+1;i<=stop;i++) {
        const st=data[i], prev=data[i-1];
        if (st.side && prev.side===st.side) {
          this.line(x(i-1),y(prev.st),x(i),y(st.st),st.side>0?'#00b892':'#ff3f60',1.7);
        }
        this.line(x(i-1),y(prev.ma),x(i),y(st.ma),'#5b9cf6');
      }
      if (trade && cfg.trades) {
        level('Entry',trade.entry,trade.t,'#5b9cf6',1,[5,4]); level('SL',trade.stop,trade.t,'#f23645');
        trade.targets.forEach((v,j)=>level('TP'+(j+1)+(trade.hit>j?' ✓':''),v,trade.t,'#20cf9a'));
      }
    }
    const ww=Math.max(1,Math.round(dpr));
    let cw=Math.max(1,Math.round(step*0.72*dpr));
    if (cw>=3 && (cw-ww)%2!==0) cw--;
    const badges=[];
    const barColors=custom.flatMap(s=>s.plots.filter(p=>p.style==='barcolor'));
    for (let i=first;i<=stop;i++) {
      const b=bars[i], o=osc[i], px=x(i);
      const cx=Math.round(px*dpr);
      const col=barColors.findLast(p=>p.values[i] && p.colors[i])?.colors[i]??(cfg.colored ? (o.side>0?cfg.bull:cfg.bear) : color(b));
      g.fillStyle=col;
      const yHi=this.px(y(b[2])), yLo=this.px(y(b[3]));
      g.fillRect((cx-Math.floor(ww/2))/dpr,yHi,ww/dpr,Math.max(1/dpr,yLo-yHi));
      const yO=this.px(y(b[1])), yC=this.px(y(b[4]));
      const bodyTop=Math.min(yO,yC), bodyBot=Math.max(yO,yC);
      g.fillRect((cx-Math.floor(cw/2))/dpr,bodyTop,cw/dpr,Math.max(1/dpr,bodyBot-bodyTop));
      const mark=cfg.major&&o.major || cfg.minor&&o.minor;
      if (mark) {
        const pos=mark>0?y(b[3])+12:y(b[2])-12;
        g.beginPath();
        if (o.major) {
          const r=cfg.majorSize*0.46;
          g.fillStyle=mark>0?cfg.majorUp:cfg.majorDown;
          g.moveTo(px,pos-r); g.lineTo(px+r,pos); g.lineTo(px,pos+r); g.lineTo(px-r,pos); g.closePath();
        } else {
          g.fillStyle=mark>0?cfg.minorUp:cfg.minorDown;
          g.arc(px,pos,cfg.minorSize*0.32,0,Math.PI*2);
        }
        g.fill();
      }
      if (cfg.changes && o.turn) this.text(o.turn>0?'▲':'▼',px,o.turn>0?bottom-9:top+4,o.turn>0?cfg.bull:cfg.bear,'center',10);
      if (m.st?.data[i].entry) {
        const buy=m.st.data[i].entry>0;
        this.tag(buy?'BUY':'SELL',px,buy?y(b[3])+26:y(b[2])-26,buy?'#008e78':'#da3446','#ffffff','center',10);
      }
      const r=rules[i];
      const tri=cfg.patternTri&&r.trigger,engulf=cfg.patternEngulf&&r.engulf,dl=cfg.patternDiamond&&(r.diamond>0?1:r.diamondSell>0?-1:0);
      if (o.closed && (tri || engulf || dl)) {
        const side=tri||engulf||dl;
        const label=[tri&&'TĐ',engulf&&'NC',dl&&'DL✓'].filter(Boolean).join(' ');
        const offset=(mark?26:13)+(m.st?.data[i].entry?18:0);
        const anchor=side>0?y(b[3]):y(b[2]);
        badges.push({px,anchor,pos:anchor+side*offset,side,label});
      }
    }
    for (const entry of custom) paintPine(this,entry,y,first,stop,top,bottom,true);
    const occupied=[];
    for (const {px,anchor,pos,side,label} of badges.reverse()) {
      if (px<0 || px>right || anchor<top-7 || anchor>bottom) continue;
      const width=label.length*7+12;
      const cx=clamp(px,width/2,right-width/2);
      const row=[pos,pos+side*20,pos-side*36].find(v=>v>=top+2 && v<=bottom-10 &&
        !occupied.some(b=>Math.abs(cx-b.cx)<(width+b.width)/2+2 && Math.abs(v-b.row)<19));
      if (row==null) continue;
      occupied.push({cx,row,width});
      const col=side>0?'#38d7ad':'#ff7281';
      this.line(px,anchor,cx,row,col+'9e');
      this.tag(label,cx,row,side>0?'#103937':'#48212d',col,'center',10);
    }
    const current=bars[last], py=y(current[4]), latestColor=cfg.colored?(osc[last].side>0?cfg.bull:cfg.bear):color(current);
    if (stop===last) this.line(0,py,right,py,latestColor+'bb',1,[2,3]);
    this.drawing.render();
    let previous=top-12;
    marks.sort((a,b)=>a.pos-b.pos);
    for (const mark of marks) { mark.y=Math.max(mark.pos,previous+19); previous=mark.y; }
    let next=bottom+8;
    for (const mark of marks.reverse()) {
      next=Math.min(mark.y,next-19);
      if (next<top+2 || Math.abs(next-mark.pos)>38) continue;
      this.tag(mark.label,right-4,next,'#111821f2',mark.col,'right',10);
    }
    g.restore();
    if (stop===last && py>=top && py<=bottom) {
      const scaleMid=right+(w-right)/2;
      this.tag(price(current[4]),scaleMid,py,latestColor,bg,'center',small?10:11);
      if (!m.replay && m.lastOpen && tf!=='1d') {
        const rem=Math.max(0,current[0]+periods[tf]-Math.floor(Date.now()/1000));
        const mm=String(Math.floor(rem/60)).padStart(2,'0'), ss=String(rem%60).padStart(2,'0');
        const hh=rem>=3600?String(Math.floor(rem/3600)).padStart(2,'0')+':':'';
        const remText=rem>=3600?`${hh}${String(Math.floor((rem%3600)/60)).padStart(2,'0')}:${ss}`:`${mm}:${ss}`;
        this.tag(remText,scaleMid,py+17,'#2a2e39',ink,'center',10);
      }
    }
    let paneTop=bottom;
    for (const key of panes) {
      const end=paneTop+unit*(key==='flow'?1.5:1);
      if (key==='flow') this.histogram(m,a,x,first,stop,right,paneTop,end);
      else if (typeof key==='object') this.customPane(key,at,first,stop,paneTop,end);
      else this.indicatorPane(key,at,first,stop,paneTop,end);
      paneTop=end;
    }
    if (this.hover && this.hover.x<right && this.hover.y<chartEnd) {
      const selected=this.drawing.point(this.hover,this.drawing.tool!=='pointer'&&this.drawing.magnet);
      const cx=x(index(this.hover.x)), cy=this.hover.y;
      if (this.pickReplay) {
        this.line(cx,0,cx,chartEnd,'#ffca59cc',1.5,[5,4]);
        this.tag('Phát lại từ đây',clamp(cx,62,right-62),top+14,'#ffca59','#131722','center',10);
      } else {
        this.line(cx,0,cx,chartEnd,'#787b8688',1,[4,4]);
        this.line(0,cy,right,cy,'#787b8688',1,[4,4]);
      }
      this.tag(`${dateLabel(selected.t,cfg.zone,true)}  ${clock(selected.t,cfg.zone)}`,clamp(cx,62,w-62),h-14,'#363a45',ink,'center',10);
      if (cy<bottom && !this.pickReplay) this.tag(price(this.value(cy)),right+(w-right)/2,cy,'#363a45',ink,'center',small?10:11);
    }
  }
  customPane(entry,at,first,stop,top,end) {
    const g=this.ctx,right=this.right;
    let {lo,hi}=plotRange([entry],first,stop);
    if (!Number.isFinite(lo)) {lo=0;hi=1;}
    if (lo===hi) {lo--;hi++;}
    const y=v=>top+28+(hi-v)/(hi-lo)*(end-top-39);
    this.line(0,top,this.el.clientWidth,top,'#303a49');
    if (lo<=0 && hi>=0) this.line(0,y(0),right,y(0),'#36455a');
    const precision=Math.max(2,Math.min(7,2-Math.floor(Math.log10(hi-lo))));
    for (const v of [hi,lo]) this.text(num(v,precision),right+7,y(v),muted,'left',10);
    g.save();g.beginPath();g.rect(0,top,right,end-top);g.clip();
    this.text(entry.name,12,top+13,ink,'left',11,650);
    let x=26+g.measureText(entry.name).width;
    for (const plot of entry.plots) {
      const v=plotValue(plot,at);
      if (!Number.isFinite(v)) continue;
      this.text(num(v,precision),x,top+13,plot.colors[at]||ink,'left',11,550);
      x+=g.measureText(num(v,precision)).width+14;
    }
    g.beginPath();g.rect(0,top+20,right,end-top-20);g.clip();
    paintPine(this,entry,y,first,stop,top+20,end);
    paintPine(this,entry,y,first,stop,top+20,end,true);
    g.restore();
  }
  curve(key,y,first,stop,dash=[]) {
    const {ta}=this.model,g=this.ctx;
    g.beginPath(); g.setLineDash(dash); g.strokeStyle=colors[key];
    g.lineWidth=['high','low','mid'].includes(key)?1:1.55;
    for (let i=first;i<=stop;i++) {
      const v=ta[i][key];
      if (v==null) continue;
      if (i===first || ta[i-1][key]==null || key==='vwap' && ta[i].session!==ta[i-1].session) g.moveTo(this.x(i),y(v));
      else g.lineTo(this.x(i),y(v));
    }
    g.stroke(); g.setLineDash([]);
  }
  indicatorPane(key,at,first,stop,top,end) {
    const {ta,cfg,decimals}=this.model, g=this.ctx, right=this.right, value=ta[at];
    const rsi=key==='rsi', digits=Math.min(7,Math.max(3,decimals));
    const title=rsi?'RSI '+cfg.rsiPeriod:`MACD ${cfg.macdFast} ${cfg.macdSlow} ${cfg.macdSignal}`;
    const compact=end-top<60;
    const pad=compact?15:21, height=Math.max(1,end-top-pad-6);
    this.line(0,top,this.el.clientWidth,top,'#303a49');
    if (end-top<18) return;
    this.text(title,12,top+pad/2,ink,'left',11,650);
    let left=22+g.measureText(title).width;
    for (const k of rsi?['rsi']:['macd','signal','hist']) {
      const col=colors[k]??(value.hist>=0?'#32d4a0':'#ff6277');
      const s=num(value[k],rsi?2:digits);
      g.font='550 11px Inter, sans-serif';
      if (left+g.measureText(s).width>this.el.clientWidth-8) break;
      this.text(s,left,top+pad/2,col,'left',11,550);
      left+=g.measureText(s).width+13;
    }
    let max=rsi?100:0;
    if (!rsi) for (let i=first;i<=stop;i++) {
      const v=ta[i];
      max=Math.max(max,Math.abs(v.macd),Math.abs(v.signal),Math.abs(v.hist));
    }
    const y=v=>top+pad+height*(rsi?1-v/100:0.5-v/(max*2||1));
    for (const v of rsi?[70,30]:[0]) {
      this.line(0,y(v),right,y(v),'#445168',1,[4,4]);
      if (!rsi || height>=28) this.text(String(v),right+12,y(v),muted,'left',10);
    }
    if (height>48 && !rsi) this.text(num(max,digits),right+8,y(max),muted,'left',10);
    g.save();g.beginPath();g.rect(0,top,right,end-top);g.clip();
    if (rsi) {
      g.fillStyle='#ab76ee13'; g.fillRect(0,y(70),right,y(30)-y(70));
      this.curve(key,y,first,stop);
    } else {
      const cw=Math.max(1,Math.round(this.step*.65*this.dpr));
      const dpr=this.dpr, y0=this.px(y(0));
      for (let i=first;i<=stop;i++) {
        const v=ta[i].hist, y1=this.px(y(v)), cx=Math.round(this.x(i)*dpr);
        g.fillStyle=v>=0?'#20bc96ad':'#e95769bf';
        g.fillRect((cx-Math.floor(cw/2))/dpr,Math.min(y0,y1),cw/dpr,Math.max(1/dpr,Math.abs(y1-y0)));
      }
      this.curve('macd',y,first,stop); this.curve('signal',y,first,stop);
    }
    g.restore();
  }
  histogram(m,a,x,first,stop,right,top,end) {
    const {cfg,osc}=m, g=this.ctx, dpr=this.dpr;
    if (end-top<25) return;
    let max=cfg.ksi?4:0;
    if (cfg.ksi && !cfg.cap) for (let i=first;i<=stop;i++) max=Math.max(max,osc[i].ksi??0);
    const pad=end-top<100?20:28;
    const unit=Math.max(1,end-top-pad-7)/(max+(cfg.kcx?4:0));
    const zero=top+pad+max*unit;
    this.line(0,top,this.el.clientWidth,top,axisLine);
    this.line(0,zero,right,zero,'#363a45');
    const flowColor=a.flow>0?'#32d89c':a.flow<0?'#ff6471':muted;
    if (cfg.ksi) {
      this.text('KSI',12,top+15,ink,'left',12,650);
      this.text(num(a.ksi,3),42,top+15,flowColor,'left',12,550);
      if (cfg.ksiStatus && right>395) this.text(a.flow==null?'Chờ dữ liệu':a.flow>0?'MUA':a.flow<0?'BÁN':'TRUNG TÍNH',right-10,top+15,flowColor,'right',11,600);
      if (unit*max>12) this.text(num(max,1),right+12,zero-unit*max);
    }
    if (cfg.kcx) {
      const left=cfg.ksi?100:12;
      this.text('KCX',left,top+15,ink,'left',12,650);
      this.text(num(a.kcx,1),left+36,top+15,a.kcx!==null && a.kcx<=-cfg.extreme ? cfg.kcxGreen:'#60adff','left',12,550);
      let lastLabel=zero;
      for (const n of [cfg.bearish,cfg.extreme,400]) {
        const y=zero+unit*n/100;
        this.line(0,y,right,y,'#303c4e',1,[4,5]);
        if (cfg.kcxStatus && y-lastLabel>=11) {this.text('−'+n,right+12,y,muted,'left',10);lastLabel=y;}
      }
      if (cfg.kcxStatus && a.kcx!==null && right>330 && end-top>65)
        this.text(a.kcx<=-cfg.extreme?'XTREME':a.kcx<=-cfg.bearish?'BEARISHNESS':'BULLISHNESS',right-8,end-14,'#a6b3c8','right',10,550);
    }
    this.text('0',right+12,zero);
    g.save(); g.beginPath(); g.rect(0,top,right,end-top); g.clip();
    const col=(px,height,width,color)=>{
      const cw=Math.max(1,Math.min(Math.round(width*dpr),Math.floor(this.step*0.74*dpr)));
      const cx=Math.round(px*dpr);
      const y0=this.px(zero), y1=this.px(zero+height);
      g.fillStyle=color;
      g.fillRect((cx-Math.floor(cw/2))/dpr,Math.min(y0,y1),cw/dpr,Math.max(1/dpr,Math.abs(y1-y0)));
    };
    for (let i=first;i<=stop;i++) {
      const o=osc[i];
      if (cfg.ksi && o.ksi) col(x(i),-o.ksi*unit,cfg.ksiWidth,o.flow>0?cfg.ksiGreen:cfg.ksiRed);
      if (cfg.kcx && o.kcx) {
        if (o.kcx<=-cfg.extreme) col(x(i),-o.kcx*unit/100,cfg.kcxWidth,cfg.kcxGreen);
        col(x(i),Math.min(-o.kcx,cfg.extreme)*unit/100,cfg.kcxWidth,cfg.kcxBlue);
      }
    }
    g.restore();
  }
}
