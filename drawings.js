import {load,save,num} from './data.js';
import {periods} from './indicators.js';
import {documentData} from './storage.js';

export const tools={
  pointer:['Con trỏ','crosshair',0],trend:['Đường xu hướng','trending-up',2],ray:['Tia chéo','move-up-right',2],
  line:['Đường ngang','move-horizontal',1],horizontal:['Tia ngang','arrow-right',1],vertical:['Đường dọc','align-justify',1],
  channel:['Kênh song song','combine',3],fib:['Fibonacci thoái lui','align-left',2],box:['Vùng giá','square-dashed',2],
  measure:['Đo biến động','ruler',2],arrow:['Mũi tên','arrow-up-right',2],note:['Ghi chú','type',1],
  long:['Vị thế mua','trending-up',3],short:['Vị thế bán','trending-down',3],brush:['Bút tự do','paintbrush',1]
};
export const positions=['long','short'];
export const ratios=[0,0.236,0.382,0.5,0.618,0.786,1];
export const hints={channel:['Điểm đầu','Điểm cuối đường xu hướng','Điểm trên đường song song'],
  long:['Giá vào','Dừng lỗ bên dưới','Mục tiêu bên trên'],short:['Giá vào','Dừng lỗ bên trên','Mục tiêu bên dưới'],
  fib:['Đầu nhịp giá','Cuối nhịp giá'],brush:['Giữ và kéo để vẽ'],note:['Chọn vị trí ghi chú']};
export const validPlan=(type,points)=>{
  const sign=type==='long'?1:-1;
  return points.every(p=>p.v>0) && (points[1].v-points[0].v)*sign<0 &&
    (points.length===2 || (points[2].v-points[0].v)*sign>0);
};
const dist=(p,a)=>Math.hypot(p.x-a.x,p.y-a.y);
const near=(p,a,b)=>{
  const dx=b.x-a.x,dy=b.y-a.y;
  const f=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/(dx*dx+dy*dy||1)));
  return dist(p,{x:a.x+f*dx,y:a.y+f*dy})<6;
};

export class Drawings {
  constructor(chart,ui) {
    this.chart=chart; this.ui=ui; this.items=[]; this.points=[]; this.hits=[];
    this.tool='pointer'; this.magnet=load('magnet',false);
    this.continuous=load('continuous',false);
    this.past=[]; this.future=[]; this.selected=-1;
  }
  async load(m) {
    this.choose('pointer');
    if (!m) return;
    this.tf=m.tf;
    const key='shapes.'+m.symbol+'.'+m.source+'.'+(m.fileName??'');
    if (key!==this.key) {
      this.key=key; this.items=[];this.loading=true;
      this.past=[]; this.future=[];
      let items;
      try {items=await documentData(key);}
      catch (err) {if (key===this.key) this.ui(this,err.message,'error');return;}
      if (key!==this.key) return;
      this.loading=false;
      this.items=items??load(key,null)??[];
      if (!items && load(key,null)==null) {
        for (const tf of Object.keys(periods)) {
          const old=load(`draw.${m.symbol}.${tf}.${m.source}.${m.fileName??''}`,[]);
          for (const d of old) this.items.push({type:d.type,points:d.type==='line'?[d.a]:[d.a,d.b],frame:tf,color:'#79acff',width:1});
        }
        if (this.items.length) this.store();
      }
    }
    this.ui(this);this.chart.request();
  }
  get current() { return this.items[this.selected]; }
  choose(tool,index=-1) {
    this.tool=tool; this.points=[]; this.selected=index; this.drag=null; this.hits=[];
    this.ui(this); this.chart.request();
  }
  store() {
    if (this.key && !this.loading) documentData(this.key,this.items).catch(()=>this.ui(this,'Không đủ chỗ lưu hình vẽ. Nét mới chỉ còn trên trang đang mở.','error'));
    this.ui(this); this.chart.request();
  }
  commit(next,selected=-1,tool='pointer') {
    if (this.loading) return;
    this.past.push(this.items);
    if (this.past.length>60) this.past.shift();
    this.future=[]; this.items=next;
    this.choose(tool,selected); this.store();
  }
  replace(item) {
    if (!this.current) return;
    this.commit(this.items.with(this.selected,item),this.selected);
  }
  undo(redo=false) {
    if (this.points.length) return this.choose(this.tool);
    const [src,dst]=redo?[this.future,this.past]:[this.past,this.future];
    if (!src.length) return;
    dst.push(this.items); this.items=src.pop(); this.choose(this.continuous?this.tool:'pointer'); this.store();
  }
  remove() {
    if (this.current && !this.current.locked) this.commit(this.items.filter((_,i)=>i!==this.selected));
  }
  copy() {
    const d=this.current;
    if (!d) return;
    const dv=this.chart.value(0)-this.chart.value(16);
    const copy={...d,locked:false,hidden:false,points:d.points.map(p=>({v:p.v+dv,t:p.t+periods[this.tf]}))};
    this.commit([...this.items,copy],this.items.length);
  }
  toggleMagnet() {
    this.magnet=!this.magnet; save('magnet',this.magnet); this.ui(this); this.chart.request();
  }
  toggleContinuous(on) {
    this.continuous=on;save('continuous',on);this.ui(this);
  }
  timeAt(i) {
    const bars=this.chart.model.bars;
    if (i>=0 && i<bars.length-1 && !Number.isInteger(i)) {
      const j=Math.floor(i);
      return bars[j][0]+(i-j)*(bars[j+1][0]-bars[j][0]);
    }
    return bars[i]?.[0]??(i<0?bars[0][0]+i*periods[this.tf]:bars.at(-1)[0]+(i-bars.length+1)*periods[this.tf]);
  }
  barAt(t) {
    const {model,locate}=this.chart,bars=model.bars;
    if (t<bars[0][0]) return (t-bars[0][0])/periods[this.tf];
    if (t>bars.at(-1)[0]) return bars.length-1+(t-bars.at(-1)[0])/periods[this.tf];
    const i=locate(t);
    if (!i || bars[i][0]===t) return i;
    return i-1+(t-bars[i-1][0])/(bars[i][0]-bars[i-1][0]);
  }
  point(p,snap=this.magnet) {
    const c=this.chart, i=c.index(p.x), b=c.model.bars[i];
    let v=c.value(p.y);
    if (b && snap) v=b.slice(1,5).reduce((a,b)=>Math.abs(a-v)<Math.abs(b-v)?a:b);
    return {t:this.timeAt(this.tool==='brush'?c.fraction(p.x):i),v};
  }
  pixel(p) { return {x:this.chart.x(this.barAt(p.t)),y:this.chart.y(p.v)}; }
  hit(p) {
    return this.hits.findLast(h=>h.handle!==undefined && dist(p,h.a)<9)??this.hits.findLast(h=>h.b && near(p,h.a,h.b));
  }
  down(p) {
    if (this.loading) return false;
    if (this.tool==='brush') this.points=[this.point(p,false)];
    if (this.tool!=='pointer') return true;
    const hit=this.hit(p);
    this.choose('pointer',hit?.index??-1);
    if (!hit || this.current.locked) return false;
    this.drag={...hit,from:p,original:this.current};
    return true;
  }
  move(p) {
    const c=this.chart;
    if (this.tool==='brush' && this.points.length && c.inPlot(p)) {
      if (dist(this.pixel(this.points.at(-1)),p)>1.5) this.points.push(this.point(p,false));
    }
    if (!this.drag) return;
    const {from,original,handle}=this.drag;
    if (dist(from,p)<2) return;
    const dy=c.value(p.y)-c.value(from.y);
    const dx=c.index(p.x)-c.index(from.x);
    const points=original.points.map((a,i)=>{
      if (handle!==undefined) return handle===i?this.point(p):a;
      return {t:dx?this.timeAt(this.barAt(a.t)+dx):a.t,v:a.v+dy};
    });
    if (positions.includes(original.type) && !validPlan(original.type,points)) return;
    if (original.type==='channel' && points[0].t===points[1].t) return;
    this.drag.preview={...original,points};
  }
  up(p) {
    if (this.drag) {
      const updated=this.drag.preview;
      this.drag=null;
      if (updated) this.replace(updated);
      return;
    }
    const type=this.tool;
    if (type==='pointer') return;
    if (type==='brush') this.move(p);
    else this.points.push(this.point(p));
    if (this.points.length===2 && type==='channel' && this.points[0].t===this.points[1].t) {
      this.points.pop(); return this.ui(this,'Hãy chọn nến khác cho điểm thứ hai.');
    }
    if (positions.includes(type) && this.points.length>=2 && !validPlan(type,this.points)) {
      this.points.pop(); return this.ui(this,'Chọn lại mức giá. '+hints[type][this.points.length]+'.');
    }
    if (this.points.length<tools[type][2]) return this.ui(this);
    if (type==='brush' && this.points.length<2) return this.choose('brush');
    const d={type,points:this.points,color:type==='note'?'#ffca59':'#7bb4ff',width:2,
      label:type==='note'?'Ghi chú':'',style:'solid',frame:'',created:this.chart.model.bars.at(-1)[0]};
    if (type==='note') {this.ui(this,'','note',d);this.choose('note');}
    else this.add(d);
  }
  add(d) {
    const repeat=this.continuous;
    this.commit([...this.items,d],repeat?-1:this.items.length,repeat?d.type:'pointer');
  }
  render() {
    this.hits=[];
    const c=this.chart,m=c.model;
    this.items.forEach((item,i)=>{
      const d=i===this.selected && this.drag?.preview || item;
      if (d.hidden || d.frame && d.frame!==m.tf || m.replay && d.created>m.bars.at(-1)[0]) return;
      this.paint(d,i);
    });
    if (this.tool==='pointer' || !c.hover || !c.inPlot(c.hover)) return;
    const p=this.point(c.hover,this.tool!=='brush' && this.magnet);
    const points=this.tool==='brush'?this.points:[...this.points,p];
    if (points.length) this.paint({type:this.tool,color:'#ffcf66',width:1,points},-1);
    const pixel=this.pixel(p);
    if (this.magnet && this.tool!=='brush') c.tag(num(p.v,m.decimals),pixel.x,pixel.y-18,'#ffca59','#11151e','center');
  }
  paint(d,index) {
    const c=this.chart, g=c.ctx, {type,points,color,width}=d;
    const selected=index===this.selected || index<0;
    const pixels=points.map(p=>this.pixel(p));
    const [a,b,k]=pixels;
    const price=v=>num(v,c.model.decimals);
    const hit=(u,v)=>{if(index>=0) this.hits.push({index,a:u,b:v});};
    const line=(u,v,col=color,dash=d.style==='dashed'?[6,4]:d.style==='dotted'?[2,3]:[])=>{
      c.line(u.x,u.y,v.x,v.y,col,width,dash); hit(u,v);
    };
    const h=(y,l,r,col=color)=>line({x:l,y},{x:r,y},col);
    const tag=(text,x,y,col=color)=>c.tag(text,x,y,'#111d2cf5',col,'left',11);
    if (type==='line' || type==='horizontal') {
      const start=type==='horizontal'?a.x:0;
      h(a.y,start,c.right);
      if (start<c.right) tag(`${d.label||'Giá'}  ${price(points[0].v)}`,Math.max(5,start+4),a.y-10);
    } else if (type==='vertical') line({x:a.x,y:c.top},{x:a.x,y:c.bottom});
    else if (type==='note') {
      const text=d.label||'Ghi chú'; tag(text,a.x,a.y);
      hit(a,{x:a.x+g.measureText(text).width+12,y:a.y});
    } else if (type==='brush') {
      g.save();g.strokeStyle=color;g.lineWidth=width;g.lineCap='round';g.lineJoin='round';
      g.setLineDash(d.style==='dashed'?[6,4]:d.style==='dotted'?[2,3]:[]);
      g.beginPath();g.moveTo(a.x,a.y);
      for (let i=1;i<pixels.length;i++) {g.lineTo(pixels[i].x,pixels[i].y);hit(pixels[i-1],pixels[i]);}
      g.stroke();g.restore();
    } else if (b) {
      if (['trend','ray','channel','arrow'].includes(type)) {
        const dx=b.x-a.x,dy=b.y-a.y, slope=dy/(dx||1);
        const left=d.extend==='both'||d.extend==='left',right=d.extend==='both'||d.extend==='right';
        const startX=dx && (dx>0?left:right)?(dx>0?0:c.right):a.x;
        const endX=dx && (type==='ray'||(dx>0?right:left))?(dx>0?c.right:0):b.x;
        const start={x:startX,y:a.y+(startX-a.x)*slope};
        const end={x:endX,y:dx?a.y+(endX-a.x)*slope:b.y};
        line(start,end);
        if (type==='arrow') {
          const angle=Math.atan2(dy,dx);
          for (const delta of [-0.46,0.46]) line(b,{x:b.x-13*Math.cos(angle+delta),y:b.y-13*Math.sin(angle+delta)});
        }
        if (type==='channel' && k && dx) {
          const off=k.y-a.y-(k.x-a.x)*slope;
          const u={x:start.x,y:start.y+off},v={x:end.x,y:end.y+off};
          g.fillStyle=color+'13';g.beginPath();g.moveTo(start.x,start.y);g.lineTo(end.x,end.y);g.lineTo(v.x,v.y);g.lineTo(u.x,u.y);g.fill();
          line(u,v);line({x:u.x,y:u.y-off/2},{x:v.x,y:v.y-off/2},color+'99',[5,5]);
        }
      } else if (type==='fib') {
        line(a,b,color+'aa',[3,5]);
        const l=['left','both'].includes(d.extend)?0:Math.min(a.x,b.x);
        const r=['right','both'].includes(d.extend)?c.right:Math.max(a.x,b.x);
        const occupied=[];
        for (const ratio of d.ratios??ratios) {
          const v=points[1].v+ratio*(points[0].v-points[1].v),y=c.y(v);
          const col=ratio===0.618?'#ffca59':ratio===0.5?'#39d7a2':color;
          h(y,l,r,col);
          if (occupied.every(other=>Math.abs(y-other)>=19)) {
            occupied.push(y);
            tag(`${+(ratio*100).toFixed(2)}%  ${price(v)}`,Math.max(3,Math.min(l,c.right-125)),y-9,col);
          }
        }
      } else if (positions.includes(type)) {
        const r=Math.max(a.x+55,b.x,k?.x??0);
        for (const [point,col,label] of [[b,'#ff6375','SL'],[k,'#28ce9e','TP']]) {
          if (!point) continue;
          g.fillStyle=col+'30'; g.fillRect(a.x,point.y,r-a.x,a.y-point.y);
          h(point.y,a.x,r,col); tag(`${label}  ${price(c.value(point.y))}`,a.x+3,point.y,col);
        }
        h(a.y,a.x,r);
        const rr=k?`  ·  ${num(Math.abs((k.y-a.y)/(b.y-a.y)))}R`:'';
        tag(`${type==='long'?'Mua':'Bán'} ${price(points[0].v)}${rr}`,a.x+3,a.y);
      } else {
        g.fillStyle=color+'19'; g.fillRect(a.x,a.y,b.x-a.x,b.y-a.y);
        h(a.y,a.x,b.x); h(b.y,a.x,b.x); line(a,{x:a.x,y:b.y});line(b,{x:b.x,y:a.y});
        if (type==='measure') {
          const delta=points[1].v-points[0].v;
          tag(`${price(delta)}  (${num(delta/points[0].v*100)}%)  ·  ${Math.round(Math.abs(a.x-b.x)/c.step)} nến`,Math.min(a.x,b.x),Math.min(a.y,b.y)-11);
        }
      }
    }
    if (d.label && !['note','line','horizontal'].includes(type)) tag(d.label,a.x+4,a.y-14);
    if (selected && type!=='brush') pixels.forEach((p,handle)=>{
      g.beginPath();g.arc(p.x,p.y,4.5,0,Math.PI*2);g.fillStyle='#0b121d';g.fill();g.strokeStyle=color;g.lineWidth=2;g.stroke();
      this.hits.push({index,handle,a:p});
    });
  }
}
