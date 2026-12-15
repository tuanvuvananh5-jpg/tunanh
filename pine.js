import {periods} from './indicators.js';

function marketData(m,bundle) {
  const series={[m.tf]:m.bars};
  for (const [tf,item] of Object.entries(bundle.series)) {
    if (tf!==m.tf) series[tf]=item.bars.filter(b=>b[0]+periods[tf]<=m.cutoff);
  }
  return {series,tf:m.tf,symbol:m.symbol,decimals:m.decimals,source:m.source};
}

// Reuse a worker for each batch. A broken script does not stop the others.
export class PineRunner {
  stop() {
    clearTimeout(this.timer);
    this.worker?.terminate(); this.worker=null;
  }
  run(m,bundle,entries,done) {
    this.stop();
    if (!entries.length) return;
    let i=0;
    const finish=result=>{
      clearTimeout(this.timer);
      const item=entries[i++];
      const overlay=item.place==='auto'?result.overlay:item.place==='price';
      done({...result,id:item.id,name:item.name,overlay},i===entries.length);
      if (i<entries.length) next();
      else this.stop();
    };
    const fail=error=>{this.stop();finish({error});};
    const next=()=>{
      let market;
      if (!this.worker) {
        this.worker=new Worker(new URL('./pine-worker.js',import.meta.url),{type:'module'});
        this.worker.onmessage=e=>finish(e.data);
        this.worker.onerror=e=>fail(e.message||'Không mở được trình chạy Pine.');
        market=marketData(m,bundle);
      }
      this.timer=setTimeout(()=>fail('Mã chạy quá lâu. Kiểm tra lại vòng lặp và số nến.'),12000);
      this.worker.postMessage({market,code:entries[i].code});
    };
    next();
  }
}

export function plotValue(plot,i) {
  return plot.values?.[i-(plot.options?.offset||0)];
}

function domain(plot) {
  if (plot.items || ['fill','barcolor','background'].includes(plot.style)) return false;
  return !['char','shape'].includes(plot.style) || plot.options.location==='Absolute';
}

export function plotRange(entries,first,stop) {
  let lo=Infinity,hi=-Infinity;
  for (const entry of entries) for (const plot of entry.plots) {
    if (!domain(plot)) continue;
    if (['style_histogram','style_columns','style_area'].includes(plot.style)) {
      const base=plot.options.histbase??0;
      lo=Math.min(lo,base);hi=Math.max(hi,base);
    }
    for (let i=first;i<=stop;i++) {
      const v=plotValue(plot,i);
      if (Number.isFinite(v)) {lo=Math.min(lo,v);hi=Math.max(hi,v);}
    }
  }
  return {lo,hi};
}

function objects(chart,plot,y) {
  const x=(v,d)=>chart.x(d.xloc==='bt'?chart.drawing.barAt(v/1000):v);
  const g=chart.ctx;
  for (const d of plot.items) {
    const col=d.color||'#559aff';
    if (plot.style==='label') {
      const bar=chart.model.bars[d.x];
      const py=d.yloc==='bl'&&bar?y(bar[3])+14:d.yloc==='ab'&&bar?y(bar[2])-14:y(d.y);
      if (Number.isFinite(py)) chart.tag(d.text,x(d.x,d),py,col,d.textcolor||'#fff','center',10);
    } else if (plot.style==='drawing_box') {
      const a=x(d.left,d),b=x(d.right,d),t=y(d.top),u=y(d.bottom);
      g.fillStyle=d.bgcolor||'#559aff20';g.fillRect(a,t,b-a,u-t);
      g.strokeStyle=d.border_color||col;g.lineWidth=d.border_width||1;g.strokeRect(a,t,b-a,u-t);
      if (d.text) chart.text(d.text,(a+b)/2,(t+u)/2,d.text_color||'#fff','center');
    } else {
      const a=x(d.x1,d),b=x(d.x2,d),u=y(d.y1),v=y(d.y2),slope=(v-u)/(b-a||1);
      const left=['left','both'].includes(d.extend)?0:a,right=['right','both'].includes(d.extend)?chart.right:b;
      chart.line(left,u+(left-a)*slope,right,v+(right-b)*slope,col,d.width||1,d.style==='style_solid'?[]:[4,4]);
    }
  }
}

export function paintPine(chart,entry,y,first,stop,top,end,foreground=false) {
  const g=chart.ctx,{bars}=chart.model,w=chart.step;
  const marker=style=>['shape','char'].includes(style);
  for (const plot of entry.plots) {
    const {style,options:o,items,colors}=plot;
    if (style==='barcolor' || foreground!==!!(items||marker(style))) continue;
    if (items) {objects(chart,plot,y);continue;}
    const fill=style==='fill',p1=fill?entry.plots.find(p=>p.name===o.plot1):plot;
    const p2=fill?entry.plots.find(p=>p.name===o.plot2):null;
    if (!p1 || fill&&!p2) continue;
    const width=Math.min(12,o.linewidth||1.5),base=o.histbase??0;
    for (let i=first;i<=stop;i++) {
      const j=i-(o.offset||0),v=plotValue(p1,i),col=colors[j]??'#60acff';
      if (!Number.isFinite(v) || col==='transparent') continue;
      const px=chart.x(i),py=y(v),prev=plotValue(p1,i-1);
      g.fillStyle=col;
      if (style==='background') {
        if (v) g.fillRect(px-w/2,top,w,end-top);
      } else if (marker(style)) {
        if (!v) continue;
        const above=o.location==='AboveBar'||o.location==='Top',bar=bars[i];
        const pos=o.location==='Absolute'?py:o.location==='Top'?top+10:o.location==='Bottom'?end-10:
          entry.overlay?(above?y(bar[2])-15:y(bar[3])+15):(above?top+11:end-11);
        const label=o.text||o.char||(above?'▼':'▲');
        if (o.text) chart.tag(label,px,pos,col,o.textcolor||'#fff','center',10);
        else chart.text(label,px,pos,col,'center',12,650);
      } else if (style==='style_histogram'||style==='style_columns') {
        const sw=style==='style_columns'?w*.8:Math.min(w,width);
        g.fillRect(px-sw/2,y(base),sw,py-y(base));
      } else if (style==='style_circles'||style==='style_cross') {
        chart.text(style==='style_circles'?'●':'+',px,py,col,'center',width+7);
      } else if (Number.isFinite(prev) && i>first) {
        const x0=chart.x(i-1);
        if (fill||style==='style_area') {
          const a=fill?plotValue(p2,i-1):base,b=fill?plotValue(p2,i):base;
          if (!Number.isFinite(a)||!Number.isFinite(b)) continue;
          g.beginPath();g.moveTo(x0,y(prev));g.lineTo(px,py);g.lineTo(px,y(b));g.lineTo(x0,y(a));g.fill();
        } else if (style==='style_stepline') {
          chart.line(x0,y(prev),px,y(prev),col,width);chart.line(px,y(prev),px,py,col,width);
        } else chart.line(x0,y(prev),px,py,col,width,style==='hline'?[5,4]:[]);
      }
    }
  }
}
