import {escapeHTML as esc,num,download} from './data.js';
import {icon} from './views.js';
import {PineRunner,plotValue} from './pine.js';
import {documentData} from './storage.js';

const $=s=>document.querySelector(s);
const groups=[
  ['Kỹ thuật', [['emaFast','EMA nhanh'],['emaSlow','EMA chậm'],['bbands','Bollinger Bands'],['vwap','VWAP'],['rsi','RSI'],['macd','MACD'],['supertrend','TUN Supertrend V2']]],
  ['Crazii', [['colored','Màu nến Hyper Wave'],['ksi','KSI'],['kcx','KCX'],['changes','CCRY / CCYR'],['major','Kim cương Major'],['minor','Chấm Minor'],['diamond','Diamond Line'],['patternTri','Tam Điểm Hội Tụ'],['patternEngulf','Nhấn chìm M5'],['patternDiamond','Xác nhận DL'],['gth','Giờ quan sát GTH']]],
  ['Mức giá', [['op','Giá mở phiên OP'],['mlp','Trung bình MLP'],['pivot','Pivot'],['ktr','KTR'],['wma','WMA ngày'],['kcl','KCL'],['kcb','KCB']]]
];
const off=Object.fromEntries(groups.flatMap(([,items])=>items.map(([k])=>[k,false])));
const examples=[
  ['EMA 9 và 21',`//@version=6
indicator("EMA 9 và 21", overlay=true)
fast = ta.ema(close, 9)
slow = ta.ema(close, 21)
plot(fast, "EMA 9", color=#37D5AF, linewidth=2)
plot(slow, "EMA 21", color=#FF9E4A, linewidth=2)
plotshape(ta.crossover(fast, slow), "Cắt lên", location=location.belowbar, color=color.green, text="Lên")
plotshape(ta.crossunder(fast, slow), "Cắt xuống", location=location.abovebar, color=color.red, text="Xuống")`],
  ['RSI và đường tín hiệu',`//@version=6
indicator("RSI và đường tín hiệu", overlay=false)
length = input.int(14, "Chu kỳ RSI", minval=2)
r = ta.rsi(close, length)
plot(r, "RSI", color=#CF97FF, linewidth=2)
plot(ta.ema(r, 7), "EMA 7", color=color.orange)
hline(70, "Cao", color=color.red)
hline(30, "Thấp", color=color.green)`],
  ['Khối lượng',`//@version=5
indicator("Khối lượng", overlay=false)
plot(volume, "Khối lượng", color=close >= open ? color.teal : color.red, style=plot.style_columns)
plot(ta.sma(volume, 20), "SMA 20", color=color.yellow)`],
  ['Chỉ báo mới',`//@version=6
indicator("Chỉ báo mới", overlay=true)
plot(close, "Giá đóng", color=color.orange)`]
];
const choices={auto:'Theo mã Pine',price:'Trên biểu đồ giá',pane:'Ô riêng bên dưới'};
const tool=(action,id,title)=>`<button type="button" class="square" data-script="${action}" aria-label="${title}" title="${title}">${icon(id)}</button>`;
const tabs=active=>`<div class="tabs indicator-tabs">
  <button data-action="settings" class="${active==='switches'?'active':''}">Bật / tắt</button>
  <button data-action="mine" class="${active==='mine'?'active':''}">Chỉ báo của tôi</button>
  <button data-action="options" class="${active==='options'?'active':''}">Thông số</button></div>`;
const newButton=`<button class="primary" data-action="writeIndicator">${icon('plus')} Viết chỉ báo</button>`;
const buttonRow=extra=>`<div class="indicator-row">${extra}<div class="spacer"></div>${newButton}</div>`;

export class IndicatorLibrary {
  constructor({show,toast,getState,update}) {
    this.show=show;this.toast=toast;this.getState=getState;this.update=update;
    this.scripts=[];this.runner=new PineRunner();this.preview=new PineRunner();
    this.ready=documentData('indicators').then(items=>{this.scripts=items||[];})
      .catch(err=>{this.readError=err.message;this.toast(err.message);});
  }
  options(html) {return tabs('options')+html;}
  config(cfg,hidden) {return hidden?{...cfg,...off}:cfg;}
  stop() {this.runner.stop();this.cache=null;this.running=null;this.queued=null;}
  calculate(model,bundle,hidden,refresh) {
    model.pine=[];
    const active=this.scripts.filter(s=>s.enabled);
    if (hidden || !active.length) {this.stop();return;}
    const key=[model.key,model.bars.length,model.bars[0][0],model.bars.at(-1)[0],model.replay].join('|');
    // Keep the last completed frame while the same live bar is updating.
    if (this.cache?.key===key) model.pine=this.cache.plots;
    if (key===this.running) {
      this.queued=()=>{model.pine=this.cache.plots;refresh();this.calculate(model,bundle,hidden,refresh);};
      return;
    }
    this.running=key;this.queued=null;
    const results=[];
    this.runner.run(model,bundle,active,(r,done)=>{
      const item=active.find(s=>s.id===r.id);
      item.error=r.error;
      if (!r.error) results.push(r);
      if (done) {
        model.pine=results;
        this.cache={key,plots:results};
        this.running=null;
        if (this.queued) queueMicrotask(this.queued);
        else refresh();
      }
    });
  }
  async persist(items) {
    if (this.readError) {this.toast(this.readError);return false;}
    try {
      await documentData('indicators',items.map(({id,name,place,code,enabled})=>({id,name,place,code,enabled})));
      this.scripts=items;
      this.stop();this.update();
      return true;
    } catch(err) {this.toast(err.message);return false;}
  }
  switches() {
    const {cfg,hidden}=this.getState();
    const extra={emaFast:cfg.fastLength,emaSlow:cfg.slowLength,rsi:cfg.rsiPeriod,macd:`${cfg.macdFast}/${cfg.macdSlow}/${cfg.macdSignal}`};
    const fields=groups.map(([title,items])=>`<h3>${title}</h3><div class="switches">${items.map(([key,name])=>
      `<label class="field">${name} ${extra[key]??''}<input type="checkbox" role="switch" data-indicator="${key}" ${cfg[key]?'checked':''}></label>`).join('')}</div>`).join('');
    this.show('Chỉ báo',tabs('switches')+buttonRow(`<button class="outline" id="master">${icon(hidden?'eye':'eye-off')}${hidden?'Hiện lại chỉ báo':'Ẩn tất cả'}</button>`)+
      `<div class="tiny">${hidden?'Đang ẩn toàn bộ. Bật một chỉ báo sẽ hiện lại bộ đã chọn.':'Thay đổi được áp dụng ngay trên biểu đồ.'}</div>${fields}
      <div class="actions"><button data-action="options">${icon('sliders-horizontal')} Thông số</button><div class="spacer"></div><button class="primary" data-action="close">Xong</button></div>`,true);
    $('#master').onclick=()=>{this.update(null,!hidden);this.switches();};
    for (const input of document.querySelectorAll('[data-indicator]')) input.onchange=()=>{
      this.update({[input.dataset.indicator]:input.checked},input.checked?false:hidden);
      if (hidden && input.checked) this.switches();
    };
  }
  async mine() {
    await this.ready;
    const {hidden}=this.getState();
    const list=this.scripts.map((s,i)=>`<div class="script-row" data-row="${i}">
      <label class="field"><input type="checkbox" role="switch" ${s.enabled?'checked':''} aria-label="${esc(s.name)}"><span><b>${esc(s.name)}</b>
      <small class="${s.error?'down':''}">${esc(s.error||choices[s.place])}</small></span></label>
      ${tool('edit','pencil','Sửa mã')}${tool('copy','copy','Nhân bản')}${tool('download','download','Tải tệp .pine')}${tool('delete','trash-2','Xóa chỉ báo')}</div>`).join('');
    this.show('Chỉ báo',tabs('mine')+buttonRow(`<span class="tiny">${this.scripts.filter(s=>s.enabled).length} / ${this.scripts.length} đang bật</span>`)+
      (hidden?'<button class="outline full" data-action="hideStudies">Đang ẩn tất cả · Hiện lại</button>':'')+
      (list||`<div class="script-empty">${icon('chart-spline')}<h3>Tạo chỉ báo đầu tiên</h3><p>Chọn “Viết chỉ báo” để dùng mẫu, dán mã hoặc mở tệp .pine từ máy.</p></div>`)+
      `<p class="tiny">Lưu trên trình duyệt này. Bạn có thể tải từng tệp .pine để dùng trên máy khác.</p>
      <div class="actions"><div class="spacer"></div><button class="primary" data-action="close">Xong</button></div>`,true);
    for (const row of document.querySelectorAll('[data-row]')) {
      const i=+row.dataset.row,item=this.scripts[i],toggle=row.querySelector('input');
      toggle.onchange=async()=>{
        toggle.disabled=true;
        if (await this.persist(this.scripts.with(i,{...item,enabled:toggle.checked}))) {
          if (hidden && toggle.checked) this.update(null,false);
          if (row.isConnected) {const scroll=$('#body').scrollTop;this.mine().then(()=>$('#body').scrollTop=scroll);}
        } else {toggle.disabled=false;toggle.checked=item.enabled;}
      };
      row.onclick=async e=>{
        const btn=e.target.closest('button');if (!btn) return;
        switch(btn.dataset.script) {
          case 'edit':this.editor(item);break;
          case 'copy':this.editor({...item,id:null,name:item.name+' (bản sao)'});break;
          case 'download':download(new Blob([item.code],{type:'text/plain;charset=utf-8'}),item.name+'.pine');break;
          case 'delete':
            btn.dataset.script='confirm';btn.className='down';btn.textContent='Xóa?';btn.setAttribute('aria-label','Xác nhận xóa');break;
          case 'confirm':
            if (await this.persist(this.scripts.filter(s=>s.id!==item.id))) this.mine();break;
        }
      };
    }
  }
  async editor(item) {
    await this.ready;
    this.show(item?.id?'Sửa chỉ báo':'Viết chỉ báo',`<form id="pine-editor">
      <div class="indicator-row"><select id="template" aria-label="Chọn mẫu"><option value="">Chọn mã mẫu</option>${examples.map(([name],i)=>`<option value="${i}">${name}</option>`).join('')}</select>
      <div class="spacer"></div><label class="file-label">${icon('file-up')} Mở tệp .pine<input id="pine-file" type="file" accept=".pine,.txt" hidden></label></div>
      <div class="script-fields"><label>Tên chỉ báo<input name="title" required value="${esc(item?.name||examples[0][0])}"></label>
      <label>Vị trí<select name="place">${Object.entries(choices).map(([k,name])=>`<option value="${k}" ${item?.place===k?'selected':''}>${name}</option>`).join('')}</select></label></div>
      <label class="code-label">Pine Script v5 / v6<textarea name="code" spellcheck="false" autocorrect="off" autocapitalize="off" wrap="off" required>${esc(item?.code||examples[0][1])}</textarea></label>
      <div id="pine-result" role="status" class="tiny">Bấm Kiểm tra để chạy thử trên nến đang xem.</div>
      <details><summary>Cách viết và phạm vi hỗ trợ</summary>
      <p>Đặt <code>overlay=true</code> để vẽ trên giá, <code>overlay=false</code> để dùng ô riêng. Sửa tên, công thức, màu và giá trị mặc định của <code>input</code> ngay trong mã. Nhấn Ctrl+Enter để lưu và bật.</p>
      <p>Hỗ trợ đồ thị đường, cột, hline, plotshape, plotchar, tô màu và một số hình vẽ. Bảng trong mã Pine xuất hiện ở thẻ Phân tích. Dữ liệu chỉ có cho mã đang mở và các khung đã tải. Một số hàm và cách hiển thị có thể khác TradingView. Chưa hỗ trợ nhập thư viện ngoài.</p>
      <p>Chạy cục bộ bằng <a href="https://github.com/LuxAlgo/PineTS/tree/100357e4297209e4693a75b3f56005ce6a73b259" target="_blank" rel="noopener">PineTS 0.13.1</a> · LuxAlgo · <a href="vendor/PineTS-LICENSE.txt" target="_blank">AGPL-3.0</a></p></details>
      <div class="actions"><button type="button" data-action="mine">Quay lại</button><div class="spacer"></div>
        <button type="button" class="outline" id="test-script">Kiểm tra</button><button class="primary">Lưu và bật</button></div></form>`,true);
    const form=$('#pine-editor'),{title,code,place}=form.elements,out=$('#pine-result');
    const status=(s,tone='')=>{out.className='tiny '+tone;out.textContent=s;};
    const busy=value=>{for (const b of form.querySelectorAll('#test-script,.primary')) b.disabled=value;};
    form.oninput=()=>{this.preview.stop();busy(false);status('Đã thay đổi mã hoặc thông tin.');};
    $('#template').onchange=e=>{
      if (!e.target.value) return;
      [title.value,code.value]=examples[+e.target.value];place.value='auto';e.target.value='';
    };
    $('#pine-file').onchange=async e=>{
      const file=e.target.files[0];if (!file) return;
      try {code.value=await file.text();title.value=file.name.replace(/\.(pine|txt)$/i,'');place.value='auto';}
      catch {status('Không đọc được tệp.','down');}
      e.target.value='';
    };
    const test=save=>{
      const {model,bundle,hidden}=this.getState();
      if (!model) return status('Chờ dữ liệu nến rồi thử lại.','down');
      if (!form.reportValidity() || !title.value.trim()) return status('Nhập tên và mã chỉ báo.','down');
      const entry={id:item?.id||crypto.randomUUID(),name:title.value.trim(),code:code.value,place:place.value,enabled:true};
      busy(true);status('Đang kiểm tra trên '+model.symbol+' · '+model.tf+'…');
      this.preview.run(model,bundle,[entry],async r=>{
        if (!form.isConnected || !$('dialog').open) return;
        if (r.error) {busy(false);return status('Lỗi Pine · '+r.error,'down');}
        const values=r.plots.filter(p=>p.values && !['barcolor','background','fill'].includes(p.style))
          .map(p=>p.name+' '+num(plotValue(p,model.bars.length-1),model.decimals));
        const warning=r.unsupported.length?' · Chưa hiển thị '+r.unsupported.join(', '):'';
        if (r.tables.length) values.push(r.tables.length+' bảng trong Phân tích');
        status(['Chạy được',r.overlay?'Trên giá':'Ô riêng',...values].join(' · ')+warning,'up');
        if (save) {
          const next=item?.id?this.scripts.map(s=>s.id===item.id?entry:s):[...this.scripts,entry];
          if (await this.persist(next)) {
            if (hidden) this.update(null,false);
            $('dialog').close();this.toast('Đã bật '+entry.name+warning);
          }
        }
        busy(false);
      });
    };
    form.onsubmit=e=>{e.preventDefault();test(true);};
    $('#test-script').onclick=()=>test(false);
    code.onkeydown=e=>{
      if ((e.ctrlKey||e.metaKey)&&e.key==='Enter') {e.preventDefault();form.requestSubmit();}
      if (e.key==='Tab' && !e.shiftKey) {e.preventDefault();code.setRangeText('    ',code.selectionStart,code.selectionEnd,'end');form.oninput();}
    };
  }
}
