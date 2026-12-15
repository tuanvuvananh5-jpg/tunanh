import {defaults} from './indicators.js';
import {tzLabel} from './data.js';

const groups=[
  ['Crazii · Mẫu nến và giờ quan sát',[
    ['patternTri','Đánh dấu Tam Điểm Hội Tụ'],['patternEngulf','Đánh dấu nhấn chìm M5'],['patternDiamond','Đánh dấu xác nhận DL'],['consecutive','Số nến liên tiếp',[3,4]],
    ['engulfFlow','Nhấn chìm cần KSI cùng chiều'],['volumeFactor','Khối lượng cao so với 20 nến',1.1,20,0.1],
    ['gth','Đánh dấu thời gian GTH'],['gthPreset','Khung giờ vàng GTH',['Canva','Âu – Mỹ (14–23h)','Mỹ mở cửa (19:30–23:30)','Tự chọn']],
    ['gthStart','Giờ bắt đầu tự chọn','time'],['gthEnd','Giờ kết thúc tự chọn','time']
  ]],
  ['Chỉ báo kỹ thuật',[
    ['emaFast','EMA nhanh'],['fastLength','Chu kỳ nhanh',1,500],['emaSlow','EMA chậm'],['slowLength','Chu kỳ chậm',1,500],
    ['vwap','VWAP từ đầu phiên'],['bbands','Bollinger Bands'],['bbPeriod','Chu kỳ Bollinger',2,250],['bbMult','Số độ lệch chuẩn',0.1,6,0.1],
    ['rsi','RSI'],['rsiPeriod','Chu kỳ RSI',2,200],['macd','MACD'],['macdFast','EMA nhanh MACD',1,150],['macdSlow','EMA chậm MACD',2,250],['macdSignal','Đường tín hiệu MACD',1,90]
  ]],
  ['Phiên & mức giá',[
    ['session','Giờ mở phiên','time'],['zone','Múi giờ',Array.from({length:27},(_,i)=>i-12)],
    ['basis','Khung tính phiên và KTR',['5m','15m','30m','1h','4h','1d']],
    ['op','Giá mở cửa · OP'],['opColor','Màu OP'],['opWidth','Độ dày OP',1,5],
    ['mlp','Giá trung bình · MLP'],['mlpColor','Màu MLP'],['mlpWidth','Độ dày MLP',1,5],
    ['pivot','Pivot 1 và 2 ước tính'],['pivotColor','Màu Pivot'],['pivotWidth','Độ dày Pivot',1,5],
    ['limitPivot','Ẩn Pivot quá xa OP'],['pivotMax','Khoảng cách tối đa (KTR)',1,30],
    ['ktr','Các mức KTR'],['atrPeriod','Số phiên tính ATR',1,100],['multiple','Hệ số KTR',0.01,5,0.01],
    ['steps','Số mức mỗi phía',1,10],['k1','KTR ±1'],['k2','KTR ±2'],['k3','KTR ±3 trở đi'],['wma','WMA 30 và 200 ngày đã đóng'],
    ['kcl','KCL · Đổi màu D1 cùng chiều KSI'],['kcb','KCB · Hai mục tiêu D1 ước tính'],
  ]],
  ['Nến & đảo chiều',[
    ['colored','Tô màu theo Hyper Wave'],['waveLength','Độ dài Hyper Wave',2,200],['smooth','Độ mượt',2,80],
    ['average','Kiểu đường tín hiệu',['SMA','EMA']],['bull','Nến tăng (Hyper Wave)'],['bear','Nến giảm (Hyper Wave)'],['stdBull','Nến tăng thường'],['stdBear','Nến giảm thường'],['changes','Đánh dấu CCRY / CCYR'],
    ['major','Kim cương Major'],['majorSize','Cỡ kim cương',4,32],['majorUp','Major Buy'],['majorDown','Major Sell'],
    ['minor','Chấm Minor'],['minorSize','Cỡ chấm',3,24],['minorUp','Minor Buy'],['minorDown','Minor Sell'],
    ['reversal','Reversal Factor',1,7],['confirmed','Chỉ báo khi nến đã đóng'],['diamond','Hiện Diamond Line'],['lineCount','Số đường giữ lại',1,20]
  ]],
  ['KSI & KCX',[
    ['flowLength','Độ dài Money Flow',2,250],['flowSmooth','Độ mượt Money Flow',1,100],
    ['ksi','Hiện KSI'],['ksiScale','Hệ số KSI',0.01,2,0.01],['cap','Giới hạn KSI ở 4'],['ksiGreen','Mua'],['ksiRed','Bán'],
    ['ksiWidth','Độ dày cột KSI',1,12],['ksiStatus','Trạng thái KSI'],
    ['kcx','Hiện KCX'],['kcxScale','Hệ số quy đổi KCX',0.1,100,0.1],['extreme','Ngưỡng Xtreme',2,400],['bearish','Ngưỡng Bearishness',1,399],
    ['kcxBlue','Cột KCX'],['kcxGreen','Cột Xtreme'],['kcxWidth','Độ dày cột KCX',1,12],['kcxStatus','Trạng thái và nhãn mức KCX']
  ]],
  ['Hiển thị & TUN V2',[
    ['grid','Lưới biểu đồ'],['labels','Nhãn đường giá'],['prices','Giá trong nhãn'],['extend','Khoảng trống bên phải (nến)',0,50],
    ['supertrend','TUN Supertrend V2 · BUY / SELL'],['trades','Entry, SL, TP1–3'],['stFactor','Hệ số Supertrend',0.01,50,0.01],['stLength','Chu kỳ ATR',1,200]
  ]]
];

function field([key,label,type,max,step=1],cfg) {
  const val=cfg[key];
  let html;
  if (Array.isArray(type)) html=`<select name="${key}">${type.map(v=>`<option value="${v}" ${v===val?'selected':''}>${key==='zone'?tzLabel(v):v}</option>`).join('')}</select>`;
  else if (typeof val==='boolean') html=`<input name="${key}" type="checkbox" role="switch" ${val?'checked':''}>`;
  else if (typeof val==='number') html=`<input name="${key}" type="number" min="${type}" max="${max}" step="${step}" required value="${val}">`;
  else html=`<input name="${key}" type="${type||'color'}" value="${val}" required>`;
  return `<label class="field">${label}${html}</label>`;
}

export function settings(cfg) {
  return `<form id="settings"><div class="sections">${groups.map(([name,fields],i)=>`
    <details ${i===0?'open':''}><summary>${name}</summary><div class="fields">${fields.map(f=>field(f,cfg)).join('')}</div></details>`).join('')}
    </div><div class="actions"><button type="button" data-action="defaults">Mặc định</button><div class="spacer"></div>
    <button type="button" data-action="close">Hủy</button><button class="primary">Áp dụng</button></div></form>`;
}

export function values(form) {
  const cfg={};
  for (const [key,v] of Object.entries(defaults)) {
    const input=form.elements.namedItem(key);
    cfg[key]=typeof v==='boolean'?input.checked:typeof v==='number'?Number(input.value):input.value;
  }
  if (cfg.extreme<=cfg.bearish) throw new Error('Ngưỡng Xtreme phải lớn hơn ngưỡng Bearishness.');
  if (cfg.gth && cfg.gthPreset==='Tự chọn' && cfg.gthStart===cfg.gthEnd) throw new Error('Chọn hai mốc giờ khác nhau cho GTH.');
  if (cfg.macdFast>=cfg.macdSlow) throw new Error('Chu kỳ nhanh của MACD cần nhỏ hơn chu kỳ chậm.');
  return cfg;
}

export const guide=`<article>
  <video class="lesson-video" controls playsinline preload="metadata" poster="TunAnh.jpg" aria-label="Hướng dẫn cách dùng Crazii với vàng XAUUSD khung 5 phút">
    <track kind="captions" src="TunAnh.vtt" srclang="vi" label="Tiếng Việt">
  </video>
  <div class="guide-actions"><button data-action="practice" class="primary">Thực hành trên biểu đồ</button>
    <button data-action="loadPractice" class="outline">Nạp ~7.700 nến M5 luyện tập</button>
    <a href="TunAnh.mp4" download>Tải video MP4</a>
    <a href="huong-dan-vao-lenh.html" target="_blank" rel="noopener">Hướng dẫn vào lệnh</a>
    <a href="huong-dan.html" target="_blank" rel="noopener">Mở bản có hình</a>
    <a href="Huong-dan-TUN-LAB.pdf" download>Tải PDF</a></div>
  <p>Video hướng dẫn cách đọc và áp dụng hệ thống <b>Crazii</b> chuẩn (OP, MLP, màu nến vàng/đỏ, KSI, KCX, Diamond Line, Tam Điểm, Nhấn chìm, KTR và kỷ luật vào lệnh). TunAnh tính chỉ báo ước lượng từ dữ liệu giá nên có thể khác phần mềm Crazii gốc.</p>
  <h3>Quy trình 4 bước dùng Crazii hiệu quả</h3>
  <ol><li><b>Định hướng theo OP &amp; MLP:</b> Mở <b>1h</b> hoặc <b>15m</b> xem xu hướng lớn, sau đó đọc trên <b>5m</b>. Giá đóng trên <b>OP</b> chỉ ưu tiên tìm Mua (Buy), dưới OP chỉ ưu tiên tìm Bán (Sell). Nếu giá kẹt giữa OP và MLP, thị trường chưa đồng thuận hoàn toàn.</li>
    <li><b>Đọc màu nến (CCRY / CCYR) &amp; Diamond Line:</b> Nến <b>Vàng</b> thể hiện động lượng tăng, nến <b>Đỏ</b> thể hiện động lượng giảm. Chờ nến đóng mới xác nhận đổi màu (CCRY = Đỏ → Vàng, CCYR = Vàng → Đỏ) và kiểm tra giá giữ trên/dưới <b>Diamond Line</b>.</li>
    <li><b>Kiểm tra dòng tiền KSI &amp; tâm lý KCX:</b> <b>KSI</b> xanh ủng hộ phe mua, đỏ ủng hộ phe bán. <b>KCX</b> đo tâm lý nhỏ lẻ: chiều tăng cần KCX trống (Bullishness), chiều giảm cần KCX xanh dương (Bearishness) và chưa chạm ngưỡng <b>Xtreme (−300)</b> để tránh bán đáy.</li>
    <li><b>Quản trị mục tiêu &amp; luyện tập phát lại:</b> Dùng các mốc <b>KTR (±1, ±2, ±3)</b>, <b>KCB</b>, <b>KCL</b> và <b>Pivot</b> làm vùng chốt lời / cản chú ý. Bấm <b>Phát lại</b> để chọn đoạn dài (150–1000+ nến hoặc nạp 6.000 nến M5 MT5), đổi màu nến ngay trên thanh phát lại và tập vào lệnh thử.</li></ol>
  <details><summary>Cách vẽ và sửa đường</summary>
    <p>Nhấn <kbd>D</kbd> mở bộ công cụ. Đường ngang, tia ngang và đường dọc cần một điểm. Đường xu hướng, Fibonacci và vùng giá cần hai điểm. Kênh song song cần hai điểm cùng biên và một điểm trên biên đối diện. Với vị thế mua hoặc bán, chọn lần lượt giá vào, SL và TP.</p>
    <p>Nhấn <kbd>M</kbd> để hút vào giá OHLC gần nhất. Chọn hình rồi kéo thân hoặc các nút tròn. Nhấp đúp để nhập giá, đổi màu, nhãn, kiểu nét và khung hiển thị. Nhấn <kbd>Delete</kbd> để xóa, <kbd>Ctrl+Z</kbd> để hoàn tác, <kbd>Ctrl+Y</kbd> để làm lại. Nhấn <kbd>Esc</kbd> để hủy thao tác.</p>
    <p>Bật <b>Vẽ liên tục</b> trong menu <kbd>D</kbd> để giữ công cụ sau mỗi hình. Chọn Con trỏ hoặc nhấn <kbd>Esc</kbd> để dừng vẽ. Bút tự do đi theo nét kéo, kể cả khi bật hút giá.</p>
    <p>Hình lưu trong trình duyệt theo mã và nguồn. Nút lớp mở danh sách hình, cho phép ẩn hoặc hiện từng hình. Chọn một đường ngang rồi nhấn chuông để đặt cảnh báo giá Biquote.</p>
  </details>
  <h3>Đọc biểu đồ</h3>
  <p><b>OP</b> là giá mở nến đầu tiên trong phiên, mặc định từ 05:00 giờ Việt Nam. Giá trên OP thiên về mua, dưới OP thiên về bán. <b>MLP</b> là trung bình giá mở và đóng phiên trước.</p>
  <p><b>Nến vàng</b> khi Hyper Wave trên đường tín hiệu, <b>đỏ</b> khi ở dưới. CCRY là chuyển đỏ sang vàng, CCYR là chuyển vàng sang đỏ. Bảng phân tích dùng nến đã đóng theo mặc định.</p>
  <p><b>Kim cương</b> xanh lam hoặc cam đánh dấu đảo chiều mạnh ước tính. Đường DL lấy giá đóng nến đó. Chấm xanh hoặc đỏ là đảo chiều nhỏ. So sánh giá với OP, DL, màu nến và KSI để xem các điều kiện có đồng thuận hay không.</p>
  <p><b>KSI</b> ở phía trên vạch 0. Xanh biểu thị lực mua và đỏ biểu thị lực bán ước tính. <b>KCX</b> nằm bên dưới. Màu xanh lá đánh dấu phần vượt ngưỡng Xtreme. Các giá trị này không đo trực tiếp giao dịch của tổ chức hay nhà đầu tư cá nhân.</p>
  <details><summary>Bảng kiểm Crazii và các chỉ báo kỹ thuật</summary>
    <p>Mở <b>Crazii</b> để xem từng điều kiện. Nhãn <b>TĐ</b> đánh dấu lần đầu có đủ 3 hoặc 4 nến cùng màu đóng đúng phía OP, với 3 cột KSI và KCX cuối cùng đồng thuận. Chiều tăng cần KCX bằng 0. Chiều giảm cần KCX âm, chưa chạm Xtreme.</p>
    <p><b>NC</b> đánh dấu nến nhấn chìm trên khung 5m. Sau 2–3 nến trái màu, nến mới đổi màu đúng phía OP, có thân lớn hơn và bao trọn thân trước. <b>DL✓</b> xác nhận nến ngay sau kim cương xanh có đáy không thấp hơn DL và đóng trên DL. Cả hai mẫu đều yêu cầu mỗi râu ngắn hơn thân. Các mẫu chỉ được ghi nhận khi nến đóng.</p>
    <p>Trong <b>Chỉ báo → Bật / tắt</b>, bật EMA nhanh và chậm, Bollinger Bands hoặc VWAP để vẽ trên giá. RSI và MACD có ô riêng bên dưới. <b>Soi nến</b> hiển thị các giá trị tại nến được chọn. Nút con mắt trên thanh công cụ ẩn hoặc hiện lại tất cả.</p>
    <p>Vào <b>Chỉ báo → Viết chỉ báo</b> để mở tệp .pine, dán mã Pine v5/v6 hoặc sửa một mẫu. Chọn <b>Kiểm tra</b>, sau đó <b>Lưu và bật</b>. Mở <b>Chỉ báo của tôi</b> để ẩn, sửa, nhân bản, tải xuống hay xóa từng chỉ báo. Mã được lưu theo trình duyệt và địa chỉ trang.</p>
    <p>EMA bắt đầu từ giá đóng đầu tiên. Bollinger dùng trung bình đơn và độ lệch chuẩn tổng thể. VWAP dùng giá điển hình nhân khối lượng hoặc số tick, tính lại theo phiên từ các nến có sẵn. Nếu thiếu khối lượng, VWAP hiển thị dấu gạch ngang. RSI dùng cách làm mượt Wilder. MACD lấy hiệu hai EMA và dùng EMA làm đường tín hiệu.</p>
  </details>
  <details><summary>Công thức và giới hạn dữ liệu</summary>
    <p>Hyper Wave ước tính bằng vị trí giá đóng trong biên cao/thấp 7 nến, quy về −50…50 và làm mượt EMA 3. Đường tín hiệu SMA 3. Money Flow lấy chênh lệch dòng tiền tăng và giảm chia tổng 35 nến, nhân 50 rồi làm mượt EMA 6. Trọng số là giá điển hình nhân khối lượng hoặc số tick, thiếu khối lượng dùng 1.</p>
    <p>KSI = |Money Flow| × 0,2 và giới hạn ở 4. KCX = Hyper Wave × 7,5, giới hạn từ −400 đến 0. TunAnh chọn Major khi đổi màu sau sóng đủ sâu, có xét Money Flow và khoảng cách tín hiệu. Reversal Factor càng lớn thì lọc càng chặt.</p>
    <p>KTR = trung bình biên độ thực của 14 phiên đã đóng × 0,25. Các mức bằng OP ± bội số KTR. Khi thiếu nến khung tính phiên, TunAnh bổ sung ngày D1 đã đóng, ranh giới ngày có thể lệch. Dấu ≈ trong Mức giá báo nguồn bổ sung hoặc giờ phiên không khớp biên nến. Mức thiếu lịch sử hiển thị dấu gạch ngang.</p>
    <p>Pivot ước tính theo công thức cổ điển. P = (cao + thấp + đóng) / 3 của phiên trước. Pivot 1 = 2P − thấp và Pivot 2 = 2P − cao. WMA ngày chỉ dùng nến D1 đã hoàn thành.</p>
    <p>KCL lấy giá đóng của nến ngày đổi màu cùng chiều KSI gần nhất trước phiên. KCB ước tính chọn hai đỉnh hoặc đáy D1 gần nhất chưa bị các nến ngày tiếp theo vượt qua, theo hướng của giá so với OP. Cả hai đều dùng dữ liệu ngày trước phiên. GTH đánh dấu thời gian bạn chọn trên khung trong ngày, xanh khi bắt đầu và đỏ khi kết thúc.</p>
    <p>TUN Supertrend V2 tùy chọn dùng ATR, EMA 9 và tái vào sau TP3. Bảng TP1 xét các nến đã đóng, bỏ qua lệnh bị thay thế trước khi phân thắng thua và ưu tiên SL nếu chạm cả hai. Các mục tiêu là 0,75R, 1,5R và 2,1R. Thống kê chưa tính chi phí.</p>
  </details>
  <h3>Thao tác</h3>
  <p>Kéo để xem lịch sử, cuộn chuột hoặc dùng hai ngón tay để thu phóng. Kéo trục giá để chỉnh tỷ lệ dọc. Nhấp đúp vào vùng trống để khôi phục.</p>
  <p>Nhấn <kbd>/</kbd> để tìm mã, <kbd>F</kbd> để mở rộng, <kbd>Home</kbd> để về cuối. Khi phát lại, dùng <kbd>←</kbd> <kbd>→</kbd> và phím cách. Nhấp vào một dòng trong Tín hiệu để phát lại tới nến đó.</p>
  <p>Nguồn tham khảo gồm <a href="https://crazii.com/vi" target="_blank" rel="noopener">quy tắc Crazii</a>, <a href="https://www.youtube.com/watch?v=AOJcsHo75m0" target="_blank" rel="noopener">cách tính MLP</a> và <a href="https://biquote.io/docs" target="_blank" rel="noopener">dữ liệu Biquote</a>. Giá giữa Bid/Ask của Biquote có thể khác TVC:GOLD và sàn của bạn.</p>
</article>`;
