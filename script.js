import {
  PINS,
  VALID_RULES,
  RESISTOR_META,
  TERMS,
  MISSIONS,
  DEBUG_CASES,
  MILESTONES,
  state,
  getResistorLabel,
  getEffectiveResistor,
  getWireTableRows,
  fmtVi,
  calcPhysics,
  thresholdToLightPct,
  lightText,
  sanitizeFilename,
  escapeHtml,
  evaluateCircuit,
  evaluateMissionState,
  saveProgress,
  loadProgress,
  clearProgress
} from './lab-core.js';
import { createWiringScene } from './scene-wiring-3d.js';
import { createRoomScene } from './scene-room-3d.js';

const $ = (sel, root = document) => root.querySelector(sel);
const SVG_NS = 'http://www.w3.org/2000/svg';
let wiring3d = null;
let room3d = null;

  // --- Web Audio API Synthesizer (offline) ---
  let audioCtx = null;
  function getAudio() {
    if (!state.soundOn) return null;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    if (!audioCtx) audioCtx = new Ctx();
    if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
    return audioCtx;
  }

  const sound = {
    click() {
      const ctx = getAudio();
      if (!ctx) return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(760, now);
      osc.frequency.exponentialRampToValueAtTime(280, now + 0.04);
      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.05);
    },
    buzz() {
      const ctx = getAudio();
      if (!ctx) return;
      const now = ctx.currentTime;
      [0, 0.14].forEach((offset) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(165, now + offset);
        osc.frequency.linearRampToValueAtTime(125, now + offset + 0.11);
        gain.gain.setValueAtTime(0.09, now + offset);
        gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.12);
        osc.connect(gain).connect(ctx.destination);
        osc.start(now + offset);
        osc.stop(now + offset + 0.13);
      });
    },
    ting() {
      const ctx = getAudio();
      if (!ctx) return;
      const now = ctx.currentTime;
      [1046.5, 1318.5].forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const start = now + i * 0.085;
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.085, start);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.24);
        osc.connect(gain).connect(ctx.destination);
        osc.start(start);
        osc.stop(start + 0.26);
      });
    }
  };

  // --- UI Helpers ---
  function mixRgb(a, b, t) {
    const c = a.map((v, i) => Math.round(v + (b[i] - v) * t));
    return `rgb(${c[0]}, ${c[1]}, ${c[2]})`;
  }

  function skyGradient(p) {
    if (p < 0.4) {
      const t = p / 0.4;
      return `linear-gradient(180deg, ${mixRgb([11, 22, 48], [45, 76, 124], t)} 0%, ${mixRgb([29, 53, 87], [217, 130, 62], t)} 100%)`;
    }
    const t = (p - 0.4) / 0.6;
    return `linear-gradient(180deg, ${mixRgb([45, 76, 124], [2, 132, 199], t)} 0%, ${mixRgb([217, 130, 62], [125, 211, 252], t)} 100%)`;
  }

  let toastTimer = 0;
  function showToast(msg) {
    const el = $('#toast');
    el.textContent = msg;
    el.classList.add('is-open');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('is-open'), 2600);
  }

  // --- Thông báo hoàn thành mốc (xếp hàng, không lặp sau khi tải lại) ---
  const milestoneQueue = [];

  function nextStepSuggestion() {
    if (!state.celebrated.has('circuit_sync')) return 'Tiếp theo: hoàn thiện nối 5 dây và đồng bộ chân GPIO trong Code.';
    if (state.samples.length < 3) return 'Tiếp theo: kéo thanh ánh sáng và bấm "Ghi mẫu đo" ít nhất 3 mốc ở Cột 1.';
    if (!state.completedMissions.has('m1')) return 'Tiếp theo: mở Nhiệm vụ 1 (Đèn ngủ) ở Cột 3.';
    if (!state.completedMissions.has('m2')) return 'Tiếp theo: mở Nhiệm vụ 2 (Đèn học chống cận) ở Cột 3.';
    if (!state.completedMissions.has('m3')) return 'Tiếp theo: mở Nhiệm vụ 3 (Cảm biến vật cản) ở Cột 3.';
    if (!state.celebrated.has('debug')) return 'Tiếp theo: thử bấm "Tạo mạch lỗi ngẫu nhiên" ở Cột 2 để luyện Debug.';
    if (!state.celebrated.has('vocab')) return 'Tiếp theo: hoàn thành mini-game ghép 7 thuật ngữ Tiếng Anh ở Cột 3.';
    return 'Tiếp theo: xuống cuối trang để tải file .ino, phiếu báo cáo, bản rập, ảnh mạch, CSV hoặc Poster!';
  }

  function showNextMilestone() {
    const card = $('#milestoneCard');
    if (!milestoneQueue.length) {
      card.hidden = true;
      document.body.classList.remove('has-milestone');
      return;
    }
    const id = milestoneQueue[0];
    const info = MILESTONES[id];
    const totalDone = Object.keys(MILESTONES).filter((k) => state.celebrated.has(k)).length;
    const waiting = milestoneQueue.length - 1;
    $('#msTitle').textContent = info.title;
    $('#msProgress').textContent = `Tiến độ mốc chính: ${totalDone}/6${waiting > 0 ? ` (+${waiting} thông báo chờ)` : ''}`;
    $('#msLearned').textContent = `Điều vừa học: ${info.learned}`;
    $('#msNext').textContent = nextStepSuggestion();
    card.hidden = false;
    document.body.classList.add('has-milestone');
    sound.ting();
  }

  function queueMilestone(id) {
    if (!MILESTONES[id] || state.celebrated.has(id)) return;
    state.celebrated.add(id);
    saveProgress();
    milestoneQueue.push(id);
    if ($('#milestoneCard').hidden) showNextMilestone();
    else {
      const totalDone = Object.keys(MILESTONES).filter((k) => state.celebrated.has(k)).length;
      const waiting = milestoneQueue.length - 1;
      $('#msProgress').textContent = `Tiến độ mốc chính: ${totalDone}/6${waiting > 0 ? ` (+${waiting} thông báo chờ)` : ''}`;
    }
  }

  // --- Hướng dẫn 10 bước (thu gọn được, không khóa bước sau, không lộ đáp án) ---
  function renderGuide(circuit) {
    const gName = $('#groupName').value.trim();
    const cName = $('#className').value.trim();
    const steps = [
      { title: 'Nhập tên nhóm & lớp', hint: 'Điền tên nhóm và lớp ở thanh trên để tự động ghi vào code và phiếu báo cáo.', target: '#groupName', done: Boolean(gName && cName) },
      { title: 'Chọn điện trở hạn dòng', hint: 'Chọn mức điện trở phù hợp nối tiếp với LED để bảo vệ linh kiện và đạt độ sáng chuẩn.', target: '#resistorBar', done: state.resistorChosen && state.resistor === '220' && !state.ledBurned },
      { title: 'Nối 5 dây trên Breadboard', hint: 'Tra bảng thông số kỹ thuật ESP32 và nối đủ 5 dây cho cảm biến cùng đèn LED.', target: '#wiringBox', done: circuit.wiredComplete },
      { title: 'Chọn chân trong Code', hint: 'Chỉnh 2 ô LDR_PIN và LED_PIN ở Cột 3 khớp đúng các chân bạn vừa cắm.', target: '#pinConfig', done: circuit.codeSynced },
      { title: 'Chạy thử hệ thống', hint: 'Bấm "Chạy thử hệ thống" để đối chiếu phần cứng – phần mềm và quan sát đèn hoạt động.', target: '#btnRunSystem', done: state.runTested && circuit.codeSynced && Boolean(state.resistor) && state.resistor !== 'none' && !state.ledBurned },
      { title: 'Đo ít nhất 3 mẫu', hint: 'Kéo thanh ánh sáng qua các mức khác nhau rồi bấm "Ghi mẫu đo" tối thiểu 3 lần.', target: '#expSection', done: state.samples.length >= 3 },
      { title: 'Làm 3 nhiệm vụ', hint: 'Chuyển sang chế độ Học sinh thực hành và hoàn thành lần lượt Nhiệm vụ 1, 2, 3.', target: '#missionBox', done: state.completedMissions.size === 3 },
      { title: 'Thử thách Debug', hint: 'Bấm "Tạo mạch lỗi ngẫu nhiên", quan sát sơ đồ, Serial Plotter và Code để sửa lỗi.', target: '#btnDebug', done: state.debugSolvedCount > 0 },
      { title: 'Ghép 7 thuật ngữ', hint: 'Hoàn thành mini-game ghép đủ 7 thuật ngữ phần cứng Anh – Việt ở cuối Cột 3.', target: '#match', done: state.matched.size === TERMS.length },
      { title: 'Xuất sản phẩm nhóm', hint: 'Tải file .ino, xuất phiếu báo cáo A4, bản rập carton, ảnh mạch, CSV hoặc Poster.', target: '#exportFooter', done: state.exportedAny }
    ];

    const doneCount = steps.filter((s) => s.done).length;
    const currentIdx = steps.findIndex((s) => !s.done);

    const sec = $('#guideSection');
    sec.classList.toggle('is-open', state.guideOpen);
    $('#btnToggleGuide').setAttribute('aria-expanded', String(state.guideOpen));
    $('#guideBody').hidden = !state.guideOpen;

    const sum = $('#guideSummary');
    sum.textContent = `${doneCount}/${steps.length} bước xong`;
    sum.classList.toggle('chip--ok', doneCount === steps.length);

    const list = $('#guideList');
    list.innerHTML = steps.map((s, idx) => `
      <li class="gstep ${s.done ? 'is-done' : idx === currentIdx ? 'is-current' : ''}">
        <div class="gstep__top">
          <span class="gstep__num">${s.done ? `✓ Bước ${idx + 1}` : `Bước ${idx + 1}`}</span>
          ${idx === currentIdx ? '<span class="chip chip--live">Hiện tại</span>' : ''}
        </div>
        <span class="gstep__title">${s.title}</span>
        <span class="gstep__hint">${s.hint}</span>
        <button type="button" class="gstep__go" data-go="${s.target}">Đi tới</button>
      </li>
    `).join('');
  }

  // --- Mission UI rendering (logic chấm điểm nằm trong lab-core.js) ---
  function evaluateMission(systemReady, lampLit) {
    const res = evaluateMissionState(systemReady, lampLit);
    const m = res.missionId;

    if (res.newlyCompleted) {
      queueMilestone(m);
    }

    $('#missionTitle').textContent = MISSIONS[m].title;
    $('#missionDesc').textContent = MISSIONS[m].desc;
    $('#missionStatus').textContent = res.statusText;
    $('#missionBadge').hidden = !res.cleared;
    $('#missionCard').classList.toggle('is-pass', res.cleared);
    $('#missionActions').hidden = m !== 'm3';

    document.querySelectorAll('.mpill').forEach((btn) => {
      const id = btn.dataset.mission;
      btn.setAttribute('aria-pressed', String(id === m));
      btn.classList.toggle('is-cleared', state.completedMissions.has(id));
    });

    const mChip = $('#missionCountChip');
    mChip.textContent = `${res.count}/3 đạt`;
    mChip.classList.toggle('chip--ok', res.count === 3);

    const progM = $('#progMissions');
    progM.classList.toggle('is-done', res.count === 3);
    $('strong', progM).textContent = `${res.count}/3 đạt`;
  }

  // --- Arduino code builder (đồng bộ LDR_PIN, LED_PIN, threshold) ---
  function buildArduinoCode(withHeader = false) {
    const group = $('#groupName').value.trim() || 'Nhóm STEM';
    const cls = $('#className').value.trim() || 'Chưa nhập';
    const dateStr = new Date().toLocaleDateString('vi-VN');
    const resLabel = getResistorLabel();
    const header = withHeader
      ? `/*\n * CHUYÊN ĐỀ 3: STEM SMART LIGHT VỚI ESP32\n * Nhóm thực hành  : ${group}\n * Lớp             : ${cls}\n * Ngày thực hành  : ${dateStr}\n * Sơ đồ chân GPIO : LDR -> GPIO ${state.codeLdrPin} | LED -> GPIO ${state.codeLedPin}\n * Điện trở LED    : ${resLabel}\n * Ngưỡng chốt     : ${state.threshold}\n */\n\n`
      : '';

    return `${header}// Khai báo chân kết nối trên ESP32 (phải khớp mạch thật!)
const int LDR_PIN = ${state.codeLdrPin};      // Chân ADC1 đọc cảm biến ánh sáng (AO)
const int LED_PIN = ${state.codeLedPin};       // Chân Output điều khiển đèn LED (Anode +)
int threshold = ${state.threshold};       // Ngưỡng bật đèn (0 - 4095)

void setup() {
  Serial.begin(115200);      // Bật Serial Plotter ở tốc độ 115200 baud
  pinMode(LED_PIN, OUTPUT);  // Cấu hình chân LED là ngõ ra
}

void loop() {
  int lightValue = analogRead(LDR_PIN); // Mô phỏng: trời càng tối -> giá trị càng nhỏ
  Serial.println(lightValue);

  // Lưu ý module LM393 thực tế: đo bằng Serial Monitor lúc sáng và tối.
  // Nếu trời tối mà số đo tăng (ngược mô phỏng), đổi '<' thành '>' rồi chỉnh threshold theo số đo thật.
  if (lightValue < threshold) {
    digitalWrite(LED_PIN, HIGH);        // Đúng điều kiện -> Bật đèn
  } else {
    digitalWrite(LED_PIN, LOW);         // Sai điều kiện -> Tắt đèn
  }

  delay(200);                           // Đợi 0,2 giây trước lần đo tiếp
}
`;
  }

  // --- Live Arduino Serial Plotter (chỉ vẽ lại khi dữ liệu đổi, không chạy vòng 60fps) ---
  const PLOT_POINTS = 85;
  const plotHistory = Array.from({ length: PLOT_POINTS }, () => calcPhysics(state.light).adc);
  let liveLdrSignalOk = false;
  let livePlotterNoise = false;

  function samplePlotterTick() {
    if (document.hidden || (!liveLdrSignalOk && !livePlotterNoise)) return;
    if (liveLdrSignalOk) {
      const { adc } = calcPhysics(state.light);
      const jitter = Math.round((Math.random() - 0.5) * 6);
      plotHistory.push(Math.max(0, Math.min(4095, adc + jitter)));
    } else {
      const prev = plotHistory[plotHistory.length - 1] ?? 2000;
      const drift = Math.round((Math.random() - 0.5) * 1400);
      plotHistory.push(Math.max(250, Math.min(3950, Math.round(prev * 0.45 + 2100 * 0.55 + drift))));
    }
    if (plotHistory.length > PLOT_POINTS) plotHistory.shift();
    paintPlotter();
  }

  function paintPlotter() {
    const canvas = $('#plotter');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(240, Math.round(canvas.clientWidth));
    const h = Math.max(130, Math.round(canvas.clientHeight));
    if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
      canvas.width = w * dpr;
      canvas.height = h * dpr;
    }

    ctx.save();
    ctx.scale(dpr, dpr);

    ctx.fillStyle = '#060b16';
    ctx.fillRect(0, 0, w, h);

    const padL = 36;
    const padR = 10;
    const padT = 12;
    const padB = 14;
    const plotW = w - padL - padR;
    const plotH = h - padT - padB;
    const toX = (i) => padL + (i / (PLOT_POINTS - 1)) * plotW;
    const toY = (val) => padT + (1 - val / 4095) * plotH;

    ctx.font = '10px ui-monospace, Consolas, monospace';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    [0, 1024, 2048, 3072, 4095].forEach((tick) => {
      const y = toY(tick);
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(padL, y);
      ctx.lineTo(w - padR, y);
      ctx.stroke();

      ctx.fillStyle = '#64748b';
      ctx.fillText(String(tick), padL - 5, y);
    });

    const yThr = toY(state.threshold);

    if (liveLdrSignalOk || livePlotterNoise) {
      // Tô vùng sáng khi đường tín hiệu nằm dưới Threshold
      ctx.save();
      ctx.beginPath();
      ctx.rect(padL, yThr, plotW, padT + plotH - yThr);
      ctx.clip();

      ctx.beginPath();
      ctx.moveTo(toX(0), yThr);
      for (let i = 0; i < plotHistory.length; i++) {
        ctx.lineTo(toX(i), toY(plotHistory[i]));
      }
      ctx.lineTo(toX(plotHistory.length - 1), yThr);
      ctx.closePath();

      const grad = ctx.createLinearGradient(0, yThr, 0, padT + plotH);
      grad.addColorStop(0, liveLdrSignalOk ? 'rgba(245, 158, 11, 0.46)' : 'rgba(239, 68, 68, 0.28)');
      grad.addColorStop(1, 'rgba(245, 158, 11, 0.08)');
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.restore();
    }

    // Đường nét đứt Threshold
    ctx.save();
    ctx.setLineDash([6, 4]);
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(padL, yThr);
    ctx.lineTo(w - padR, yThr);
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = '#fbbf24';
    ctx.textAlign = 'left';
    ctx.fillText(`THR ${state.threshold}`, padL + 6, Math.max(padT + 8, yThr - 8));

    if (!liveLdrSignalOk && !livePlotterNoise) {
      ctx.textAlign = 'center';
      ctx.fillStyle = '#94a3b8';
      ctx.font = '600 12px system-ui, Segoe UI, sans-serif';
      ctx.fillText('Chưa nối cảm biến — hãy lắp mạch ở Cột 2', padL + plotW / 2, padT + plotH / 2);
      ctx.restore();
      return;
    }

    // Nhãn chân đang đọc ở góc phải trên biểu đồ
    ctx.textAlign = 'right';
    ctx.fillStyle = liveLdrSignalOk ? '#7dd3fc' : '#f87171';
    ctx.fillText(
      liveLdrSignalOk ? `GPIO ${state.codeLdrPin} OK` : `GPIO ${state.codeLdrPin}: NHIỄU/THẢ NỔI`,
      w - padR - 2,
      padT + 8
    );

    // Đường tín hiệu analogRead
    ctx.strokeStyle = liveLdrSignalOk ? '#38bdf8' : '#f87171';
    ctx.lineWidth = 2.2;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    for (let i = 0; i < plotHistory.length; i++) {
      const x = toX(i);
      const y = toY(plotHistory[i]);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    const lastVal = plotHistory[plotHistory.length - 1];
    const lx = toX(plotHistory.length - 1);
    const ly = toY(lastVal);
    ctx.fillStyle = !liveLdrSignalOk ? '#f87171' : lastVal < state.threshold ? '#fde047' : '#38bdf8';
    ctx.beginPath();
    ctx.arc(lx, ly, 3.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // --- Render all reactive views ---
  function render() {
    const { p, rKohm, vOut, adc } = calcPhysics(state.light);
    const condTrue = adc < state.threshold;
    const circuit = evaluateCircuit();
    const hasAnyLdrWire = Boolean(state.wires['ldr-vcc'] || state.wires['ldr-gnd'] || state.wires['ldr-ao']);
    const hasSignal = circuit.ldrSignalSynced;

    liveLdrSignalOk = hasSignal;
    livePlotterNoise = !hasSignal && (Boolean(state.activeDebugBug) || hasAnyLdrWire);

    const effRes = getEffectiveResistor();
    const systemReady = state.mode === 'teacher' || (circuit.codeSynced && Boolean(effRes));

    // Kiểm tra cháy LED khi không dùng điện trở hạn dòng và có dòng điện đi qua LED
    const ledDrivenNow = (systemReady && condTrue) || circuit.isDirectLed3v3;
    if (ledDrivenNow && effRes === 'none' && !state.ledBurned) {
      state.ledBurned = true;
      sound.buzz();
      showToast('Quá dòng! Không dùng điện trở có thể hỏng LED hoặc chân GPIO (mô phỏng đã đơn giản hóa).');
    }

    // Kiểm tra hoàn thành Thử thách Debug ngay khi học sinh sửa xong lỗi
    if (state.activeDebugBug && circuit.codeSynced && state.resistor === '220' && !state.ledBurned) {
      const fixedName = state.activeDebugBug.name;
      state.activeDebugBug = null;
      state.debugSolvedCount++;
      const banner = $('#debugBanner');
      banner.hidden = false;
      banner.classList.add('is-solved');
      $('strong', banner).textContent = 'Đã vượt qua Thử thách Sửa lỗi mạch (Debug)!';
      $('#debugClue').textContent = `Nhóm đã tìm và khắc phục thành công: ${fixedName}. Bạn có thể bấm "Tạo mạch lỗi ngẫu nhiên" để thử lỗi khác.`;
      queueMilestone('debug');
    }

    // Âm thanh chuyển trạng thái lỗi / hoàn thành mốc mạch đồng bộ
    if (circuit.isShort && !state.wasShort) sound.buzz();
    if (circuit.isInputOnlyErr && !state.wasInputOnly) sound.buzz();
    if (state.mode === 'student' && circuit.codeSynced && state.resistor === '220' && !state.ledBurned) {
      if (!state.celebrated.has('circuit_sync')) queueMilestone('circuit_sync');
      else if (!state.wasSystemReady) sound.ting();
    }
    state.wasShort = circuit.isShort;
    state.wasInputOnly = circuit.isInputOnlyErr;
    state.wasSystemReady = circuit.codeSynced;

    // Tự động xóa thông báo lỗi cũ ở thanh feedback khi học sinh đã khắc phục xong
    if (circuit.codeSynced && Boolean(effRes) && effRes !== 'none' && !state.ledBurned) {
      if ($('#checkResult').classList.contains('is-err')) {
        $('#checkResult').textContent = '';
        $('#checkResult').className = 'feedback';
      }
      if ($('#runFeedback').classList.contains('is-err')) {
        $('#runFeedback').textContent = 'Phần cứng và phần mềm đã đồng bộ — hệ thống đang chạy bình thường.';
        $('#runFeedback').className = 'feedback is-ok';
      }
    }

    const lampLit = systemReady && condTrue && !state.ledBurned && Boolean(effRes) && effRes !== 'none';
    const lampFull = lampLit && effRes === '220';
    const lampDim = lampLit && effRes === '10k';

    // Cột 1: Bầu trời, thông số Vật lí & Đồng bộ tên chân analogRead
    const sky = $('#sky');
    sky.style.setProperty('--light', p.toFixed(3));
    sky.style.background = skyGradient(p);
    sky.classList.toggle('is-lamp-on', lampLit);
    $('#lightLabel').textContent = lightText(state.light);
    $('#lightPct').textContent = `${state.light}%`;
    $('#lightOut').textContent = `${state.light}%`;
    $('#rOut').textContent = fmtVi(rKohm, rKohm >= 10 ? 1 : 2);
    $('#vOut').textContent = fmtVi(vOut, 2);
    $('#adcLabel').textContent = `analogRead(${state.codeLdrPin})`;
    const adcEl = $('#adcOut');
    adcEl.textContent = hasSignal ? String(adc) : 'Chưa có tín hiệu';
    adcEl.classList.toggle('is-nosignal', !hasSignal);
    $('#plotterAdcLegend').textContent = `analogRead(${state.codeLdrPin})`;
    $('#btnLogSample').disabled = !hasSignal;

    const pChip = $('#plotterChip');
    pChip.classList.toggle('chip--danger', livePlotterNoise);
    pChip.textContent = hasSignal
      ? `GPIO ${state.codeLdrPin} · 115200`
      : livePlotterNoise
        ? 'Mất tín hiệu / Nhiễu'
        : 'Chưa nối cảm biến';

    $('#thrOut').textContent = state.threshold;
    $('#cutoffHint').textContent = `Bật khi ánh sáng < ${thresholdToLightPct(state.threshold)}%`;
    const gauge = $('#gauge');
    gauge.classList.toggle('is-true', hasSignal && condTrue);
    $('.gauge__fill', gauge).style.width = hasSignal ? `${(adc / 4095) * 100}%` : '0%';
    $('.gauge__thr', gauge).style.left = `${(state.threshold / 4095) * 100}%`;

    const exX = $('#exX');
    exX.textContent = hasSignal ? String(adc) : 'Chưa có tín hiệu';
    exX.classList.toggle('is-nosignal', !hasSignal);
    $('#exY').textContent = state.threshold;
    $('#expr').classList.toggle('is-true', hasSignal && condTrue);
    $('#verdict').textContent = !hasSignal
      ? (livePlotterNoise ? 'MẤT TÍN HIỆU CẢM BIẾN' : 'CHƯA NỐI CẢM BIẾN')
      : condTrue
        ? 'ĐÚNG (TRUE) → BẬT ĐÈN'
        : 'SAI (FALSE) → TẮT ĐÈN';

    // Cột 2: Điện trở hạn dòng & nút thay bóng LED
    document.querySelectorAll('.resistor-opts .rpill').forEach((btn) => {
      btn.setAttribute('aria-pressed', String(btn.dataset.res === state.resistor));
    });
    $('#btnReplaceLed').hidden = !state.ledBurned;

    // Tự động hiện / ẩn giải thích lỗi nối dây (không lộ đáp án)
    const hasDiag = circuit.diagnostics.length > 0;
    $('#wireDiagAlert').hidden = !hasDiag;
    if (hasDiag) {
      $('#wireDiagList').innerHTML = circuit.diagnostics.map((d) =>
        `<p><strong>${escapeHtml(d.where)}:</strong> ${escapeHtml(d.why)}<span class="alert__hint">Gợi mở: ${escapeHtml(d.hint)}</span></p>`
      ).join('');
    }
    $('#ledBurnAlert').hidden = !state.ledBurned;
    $('#mismatchAlert').hidden = !circuit.pinMismatch;
    if (circuit.pinMismatch) {
      $('#mismatchText').innerHTML = `<strong>Lệch phần cứng – phần mềm:</strong> Mạch điện đã thông nhưng chương trình đang đọc hoặc điều khiển chân GPIO khác (Code đang đặt LDR_PIN=${state.codeLdrPin}, LED_PIN=${state.codeLedPin}). Gợi mở: đối chiếu với 2 dây tín hiệu bạn vừa cắm trên Breadboard.`;
    }

    $('#teacherNote').hidden = state.mode !== 'teacher';

    // Chip trạng thái mạch
    const chip = $('#circuitChip');
    chip.classList.remove('chip--ok', 'chip--danger', 'chip--warm');
    if (circuit.isShort) {
      chip.textContent = 'Nối sai nguồn!';
      chip.classList.add('chip--danger');
    } else if (circuit.diagnostics.length > 0) {
      chip.textContent = `Sai ${circuit.diagnostics.length} dây`;
      chip.classList.add('chip--danger');
    } else if (state.ledBurned) {
      chip.textContent = 'LED bị cháy!';
      chip.classList.add('chip--danger');
    } else if (circuit.pinMismatch) {
      chip.textContent = 'Lệch chân Code';
      chip.classList.add('chip--warm');
    } else if (circuit.codeSynced && state.mode === 'student' && !state.resistor) {
      chip.textContent = 'Chưa chọn trở';
      chip.classList.add('chip--warm');
    } else if (circuit.codeSynced) {
      chip.textContent = 'Đồng bộ 5/5 ✓';
      chip.classList.add('chip--ok');
    } else {
      chip.textContent = `${circuit.correct}/5 dây hợp lệ`;
    }

    // Cập nhật 2 khung mô phỏng 3D Three.js (Breadboard 3D + Phòng học đèn carton 3D)
    wiring3d?.update({
      wires: state.wires,
      selectedPin: state.selectedPin,
      resistor: effRes,
      lampFull,
      lampDim,
      ledBurned: state.ledBurned,
      lampLit,
      isShort: circuit.isShort,
      shortPinId: circuit.shortPinId
    });
    room3d?.update({
      lightPct: state.light,
      lampFull,
      lampDim,
      ledBurned: state.ledBurned
    });

    const lampChip = $('#lampChip');
    lampChip.classList.remove('chip--warm', 'chip--danger');
    if (state.ledBurned) {
      lampChip.textContent = 'LED cháy';
      lampChip.classList.add('chip--danger');
    } else if (lampFull) {
      lampChip.textContent = 'Sáng chuẩn 100%';
      lampChip.classList.add('chip--warm');
    } else if (lampDim) {
      lampChip.textContent = 'Sáng mờ 20%';
      lampChip.classList.add('chip--warm');
    } else {
      lampChip.textContent = 'Đang tắt';
    }

    if (circuit.isShort) {
      $('#lampStatus').textContent = 'Đèn khóa an toàn vì cảm biến đang bị nối sai nguồn (xem giải thích ở trên).';
    } else if (circuit.isInputOnlyErr) {
      $('#lampStatus').textContent = 'LED chưa thể hoạt động vì đang nối vào chân chỉ nhận tín hiệu vào (Input-only).';
    } else if (state.ledBurned) {
      $('#lampStatus').textContent = 'Bóng LED đã cháy do quá dòng! Hãy chọn điện trở hạn dòng phù hợp rồi bấm "Thay bóng LED mới".';
    } else if (circuit.pinMismatch && state.mode !== 'teacher') {
      $('#lampStatus').textContent = 'Mạch điện đã thông nhưng chương trình đang đọc hoặc điều khiển chân GPIO khác — hãy kiểm tra 2 ô chân ở Cột 3.';
    } else if (state.mode === 'student' && !state.resistor && circuit.codeSynced) {
      $('#lampStatus').textContent = 'Mạch và Code đã khớp, nhưng bạn chưa chọn điện trở hạn dòng cho LED ở Cột 2.';
    } else if (!systemReady) {
      $('#lampStatus').textContent = 'Chọn điện trở hạn dòng, nối 5 dây hợp lệ và đồng bộ chân GPIO trong Code (hoặc bật chế độ Giáo viên) để chạy hệ thống.';
    } else if (lampFull) {
      $('#lampStatus').textContent = `Ánh sáng yếu (${adc} < ${state.threshold}) + Trở 220 Ω: LED sáng chuẩn, tỏa vàng ấm xuyên qua khe bìa carton.`;
    } else if (lampDim) {
      $('#lampStatus').textContent = `Điện trở 10 kΩ quá lớn nên dòng qua LED nhỏ: đèn chỉ sáng lờ mờ (mức 20% minh họa). Hãy đổi sang mức trở nhỏ hơn để sáng chuẩn.`;
    } else {
      $('#lampStatus').textContent = `Môi trường đủ sáng (${adc} ≥ ${state.threshold}): ESP32 giữ chân GPIO ${state.codeLedPin} ở mức LOW (tắt).`;
    }

    // Cột 3: Nhiệm vụ, Khối lệnh & Code C++ (đồng bộ số chân LDR_PIN & LED_PIN)
    evaluateMission(systemReady && !state.ledBurned && effRes === '220', lampFull);

    $('#codeLdrPin').value = String(state.codeLdrPin);
    $('#codeLedPin').value = String(state.codeLedPin);
    $('#bkLdrPin').textContent = state.codeLdrPin;
    $('#bkLedPin1').textContent = state.codeLedPin;
    $('#bkLedPin2').textContent = state.codeLedPin;
    $('#bkX').textContent = hasSignal ? String(adc) : 'chưa có tín hiệu';
    $('#bkY').textContent = state.threshold;
    $('#brThen').classList.toggle('is-active', hasSignal && condTrue);
    $('#brElse').classList.toggle('is-active', hasSignal && !condTrue);
    $('#codeView').textContent = buildArduinoCode(false);

    // Thanh tiến độ đầu trang
    const progCircuit = $('#progCircuit');
    const circuitOk = (circuit.codeSynced && !state.ledBurned && state.resistor === '220') || state.mode === 'teacher';
    progCircuit.classList.toggle('is-done', circuitOk);
    $('strong', progCircuit).textContent = state.mode === 'teacher'
      ? 'Mở khóa (GV)'
      : circuit.codeSynced
        ? (state.ledBurned ? 'LED cháy' : !state.resistor ? 'Chưa chọn trở' : state.resistor === '220' ? 'Đồng bộ ✓' : 'Sai điện trở')
        : circuit.pinMismatch
          ? 'Lệch chân Code'
          : `${circuit.correct}/5 dây`;

    const practiceScore = Math.max(0, 10 - state.hintCount);
    const progScore = $('#progScore');
    progScore.classList.toggle('is-done', practiceScore === 10 && circuit.codeSynced);
    $('strong', progScore).textContent = `${practiceScore}/10`;

    const progDebug = $('#progDebug');
    progDebug.classList.toggle('is-done', state.debugSolvedCount > 0);
    $('strong', progDebug).textContent = state.debugSolvedCount > 0
      ? `Đạt (${state.debugSolvedCount})`
      : state.activeDebugBug
        ? 'Đang sửa...'
        : 'Chưa thử';

    const progEng = $('#progEnglish');
    progEng.classList.toggle('is-done', state.matched.size === TERMS.length);
    $('strong', progEng).textContent = `${state.matched.size}/${TERMS.length}`;

    renderWires();
    updatePinButtons();
    renderSamples();
    renderGuide(circuit);
    paintPlotter();
    saveProgress();
  }

  // --- 11 nút chọn chân (tạo một lần, render() chỉ cập nhật trạng thái để giữ focus) ---
  const PART_PIN_IDS = ['ldr-vcc', 'ldr-gnd', 'ldr-ao', 'led-pos', 'led-neg'];
  const ESP_PIN_IDS = ['esp-3v3', 'esp-gnd', 'esp-34', 'esp-35', 'esp-2', 'esp-4'];
  const pinBtnMap = new Map();

  function initPinButtons() {
    const partWrap = $('#partPinBtns');
    const espWrap = $('#espPinBtns');
    if (!partWrap || !espWrap) return;

    const createBtn = (id) => {
      const pin = PINS[id];
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'pin-btn' + (pin.kind === 'adc' ? ' pin-btn--adc' : pin.kind === 'out' ? ' pin-btn--out' : '');
      btn.dataset.pin = id;
      btn.setAttribute('aria-pressed', 'false');

      const nameEl = document.createElement('span');
      nameEl.className = 'pin-btn__name';
      nameEl.textContent = pin.short || pin.label;
      btn.appendChild(nameEl);

      if (pin.spec) {
        const specEl = document.createElement('span');
        specEl.className = 'pin-btn__spec';
        specEl.textContent = pin.spec;
        btn.appendChild(specEl);
      }

      const connEl = document.createElement('span');
      connEl.className = 'pin-btn__conn';
      connEl.hidden = true;
      btn.appendChild(connEl);

      btn.addEventListener('click', () => onPinClick(id));
      pinBtnMap.set(id, { btn, connEl });
      return btn;
    };

    PART_PIN_IDS.forEach((id) => partWrap.appendChild(createBtn(id)));
    ESP_PIN_IDS.forEach((id) => espWrap.appendChild(createBtn(id)));
  }

  function updatePinButtons() {
    const espConnections = {};
    for (const [partId, espId] of Object.entries(state.wires)) {
      if (!espConnections[espId]) espConnections[espId] = [];
      espConnections[espId].push(partId);
    }

    for (const [id, { btn, connEl }] of pinBtnMap.entries()) {
      const pin = PINS[id];
      btn.setAttribute('aria-pressed', String(state.selectedPin === id));

      if (pin.side === 'part') {
        const espId = state.wires[id];
        if (espId && PINS[espId]) {
          const isRight = VALID_RULES[id]?.allowed.includes(espId);
          btn.classList.add('is-connected');
          connEl.hidden = false;
          connEl.classList.toggle('is-wrong', !isRight);
          connEl.textContent = `→ ${PINS[espId].short || PINS[espId].label}`;
        } else {
          btn.classList.remove('is-connected');
          connEl.hidden = true;
          connEl.classList.remove('is-wrong');
          connEl.textContent = '';
        }
      } else {
        const linked = espConnections[id] || [];
        if (linked.length === 1) {
          const partId = linked[0];
          const isRight = VALID_RULES[partId]?.allowed.includes(id);
          btn.classList.add('is-connected');
          connEl.hidden = false;
          connEl.classList.toggle('is-wrong', !isRight);
          connEl.textContent = `→ ${PINS[partId].label}`;
        } else if (linked.length > 1) {
          const anyWrong = linked.some((partId) => !VALID_RULES[partId]?.allowed.includes(id));
          btn.classList.add('is-connected');
          connEl.hidden = false;
          connEl.classList.toggle('is-wrong', anyWrong);
          connEl.textContent = `→ ${linked.length} dây`;
        } else {
          btn.classList.remove('is-connected');
          connEl.hidden = true;
          connEl.classList.remove('is-wrong');
          connEl.textContent = '';
        }
      }
    }
  }

  // --- Tương tác nối/gỡ dây trên Breadboard 3D + danh sách dây gỡ bằng bàn phím ---
  function init3dScenes() {
    const wiringEl = $('#wiring3d');
    const roomEl = $('#room3d');
    try {
      wiring3d = createWiringScene(wiringEl, {
        onPinSelect: onPinClick,
        onWireRemove: removeWireByPart,
        onHoverText: (txt) => {
          $('#wiringHoverLabel').textContent = txt || 'Kéo để xoay 360° · Bấm 2 chân để nối dây';
        }
      });
    } catch {
      wiringEl.textContent = 'Trình duyệt chưa hỗ trợ WebGL 3D. Hãy nối dây bằng các nút bên dưới.';
    }

    try {
      room3d = createRoomScene(roomEl);
    } catch {
      roomEl.textContent = 'Trình duyệt chưa hỗ trợ WebGL 3D cho mô hình phòng học.';
    }
  }

  function removeWireByPart(partId) {
    if (!state.wires[partId]) return;
    const focusWasChip = Boolean(document.activeElement?.closest('#wireChips'));
    sound.click();
    const label = PINS[partId]?.label || partId;
    delete state.wires[partId];
    $('#wireHint').textContent = `Đã gỡ dây từ ${label}.`;
    render();
    if (focusWasChip) pinBtnMap.get(partId)?.btn.focus();
  }

  function onPinClick(pinId) {
    const clicked = PINS[pinId];
    if (!clicked) return;
    sound.click();

    if (!state.selectedPin) {
      state.selectedPin = pinId;
      $('#wireHint').textContent = `Đang chọn ${clicked.label}. Bấm chân đích ở phía đối diện để nối dây.`;
      render();
      return;
    }

    if (state.selectedPin === pinId) {
      state.selectedPin = null;
      $('#wireHint').textContent = 'Đã hủy chọn chân. Tự phân tích thông số ESP32 rồi bấm 2 chân để nối dây.';
      render();
      return;
    }

    const prev = PINS[state.selectedPin];
    if (prev.side === clicked.side) {
      state.selectedPin = pinId;
      $('#wireHint').textContent = `Đã chuyển sang ${clicked.label}. Hãy chọn một chân ở phía còn lại.`;
      render();
      return;
    }

    const partId = prev.side === 'part' ? state.selectedPin : pinId;
    const espId = prev.side === 'esp' ? state.selectedPin : pinId;
    state.wires[partId] = espId;
    state.selectedPin = null;
    $('#checkResult').textContent = '';
    $('#checkResult').className = 'feedback';
    $('#wireHint').textContent = `Đã nối ${PINS[partId].label} → ${PINS[espId].label}. Bấm vào dây 3D hoặc chip bên dưới để gỡ.`;
    render();
  }

  function renderWires() {
    const chips = $('#wireChips');
    chips.textContent = '';
    for (const [partId, espId] of Object.entries(state.wires)) {
      const rule = VALID_RULES[partId];
      const isRight = rule && rule.allowed.includes(espId);
      const color = isRight ? rule.color : '#ef4444';
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = isRight ? 'wchip' : 'wchip wchip--wrong';
      btn.style.setProperty('--wc', color);
      btn.setAttribute('aria-label', `Gỡ dây ${PINS[partId].label} đến ${PINS[espId].label}`);
      btn.innerHTML = `<i></i>${escapeHtml(PINS[partId].label)} → ${escapeHtml(PINS[espId].label)} ×`;
      btn.addEventListener('click', () => removeWireByPart(partId));
      btn.addEventListener('keydown', (e) => {
        if (e.key === 'Delete' || e.key === 'Backspace') {
          e.preventDefault();
          removeWireByPart(partId);
        }
      });
      chips.appendChild(btn);
    }
  }

  // --- English matching mini-game ---
  function shuffle(arr) {
    const copy = arr.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  function initEnglish() {
    state.selectedEn = null;
    state.matched.clear();
    state.viOrder = shuffle(TERMS);
    $('#engMsg').textContent = '';
    renderEnglish();
    render();
  }

  function renderEnglish() {
    const enList = $('#enList');
    const viList = $('#viList');
    enList.textContent = '';
    viList.textContent = '';

    for (const t of TERMS) {
      const li = document.createElement('li');
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'term-btn term-btn--en';
      btn.textContent = t.en;
      const done = state.matched.has(t.id);
      if (done) {
        btn.classList.add('is-matched');
        btn.disabled = true;
      } else if (state.selectedEn === t.id) {
        btn.classList.add('is-selected');
      }
      btn.addEventListener('click', () => {
        sound.click();
        state.selectedEn = state.selectedEn === t.id ? null : t.id;
        $('#engMsg').textContent = state.selectedEn
          ? `Chọn nghĩa tiếng Việt cho "${t.en}".`
          : '';
        renderEnglish();
      });
      li.appendChild(btn);
      enList.appendChild(li);
    }

    for (const t of state.viOrder) {
      const li = document.createElement('li');
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'term-btn';
      btn.textContent = t.vi;
      const done = state.matched.has(t.id);
      if (done) {
        btn.classList.add('is-matched');
        btn.disabled = true;
      }
      btn.addEventListener('click', () => onViClick(t, btn));
      li.appendChild(btn);
      viList.appendChild(li);
    }

    const scoreChip = $('#engScore');
    scoreChip.textContent = `${state.matched.size}/${TERMS.length}`;
    scoreChip.classList.toggle('chip--ok', state.matched.size === TERMS.length);
  }

  function onViClick(term, btn) {
    if (!state.selectedEn) {
      $('#engMsg').textContent = 'Hãy bấm chọn một từ tiếng Anh ở cột trái trước.';
      return;
    }
    if (state.selectedEn === term.id) {
      state.matched.add(term.id);
      state.selectedEn = null;
      if (state.matched.size === TERMS.length) {
        $('#engMsg').textContent = 'Xuất sắc! Nhóm đã ghép đúng 7/7 thuật ngữ.';
        queueMilestone('vocab');
      } else {
        sound.ting();
        $('#engMsg').textContent = `Chính xác: ${term.en}!`;
      }
      renderEnglish();
      render();
    } else {
      sound.buzz();
      btn.classList.add('is-wrong');
      $('#engMsg').textContent = 'Chưa khớp, hãy thử lại với nghĩa khác.';
      setTimeout(() => btn.classList.remove('is-wrong'), 450);
    }
  }

  // --- Tabs ---
  function initTabs() {
    const tabs = [...document.querySelectorAll('.tabs [role="tab"]')];
    const activate = (tab) => {
      tabs.forEach((t) => {
        const active = t === tab;
        t.setAttribute('aria-selected', String(active));
        t.tabIndex = active ? 0 : -1;
        $(`#${t.getAttribute('aria-controls')}`).hidden = !active;
      });
    };
    tabs.forEach((tab, i) => {
      tab.addEventListener('click', () => {
        sound.click();
        activate(tab);
      });
      tab.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
          e.preventDefault();
          const next = tabs[(i + (e.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length];
          next.focus();
          activate(next);
        }
      });
    });
  }

  // --- Debug Challenge generator ---
  function startDebugChallenge() {
    sound.click();
    const pool = DEBUG_CASES.filter((c) => c.id !== state.lastDebugId);
    const chosen = pool[Math.floor(Math.random() * pool.length)];
    state.lastDebugId = chosen.id;
    state.activeDebugBug = chosen;

    // Ép về chế độ học sinh thực hành để học sinh tự sửa lỗi thật
    state.mode = 'student';
    document.querySelectorAll('.mode__btn').forEach((b) => {
      b.setAttribute('aria-pressed', String(b.dataset.mode === 'student'));
    });

    state.wires = { ...chosen.wires };
    state.codeLdrPin = chosen.codeLdrPin;
    state.codeLedPin = chosen.codeLedPin;
    state.resistor = chosen.resistor;
    state.ledBurned = false;
    state.selectedPin = null;

    // Đặt ánh sáng tối vừa phải (25%) để khi sửa đúng lỗi thì đèn sáng lên rõ rệt ngay
    state.light = 25;
    $('#light').value = '25';
    state.threshold = 2000;
    $('#threshold').value = '2000';

    const banner = $('#debugBanner');
    banner.hidden = false;
    banner.classList.remove('is-solved');
    $('strong', banner).textContent = 'Thử thách Sửa lỗi mạch (Debug) đang chạy';
    $('#debugClue').textContent = 'Hệ thống vừa tạo 1 mạch mắc lỗi kinh điển. Hãy quan sát Breadboard, Serial Plotter và 2 ô chân Code để tìm & sửa đúng lỗi!';

    $('#checkResult').textContent = '';
    $('#runFeedback').textContent = '';
    showToast('Đã tạo mạch lỗi ngẫu nhiên! Hãy bắt đầu Debug.');
    render();
  }

  // --- Run System Verification (Hardware <-> Software sync check) ---
  function runSystemCheck() {
    const c = evaluateCircuit();
    const fb = $('#runFeedback');

    if (state.mode === 'teacher') {
      sound.ting();
      fb.className = 'feedback is-ok';
      fb.textContent = `Chế độ Giáo viên: hệ thống trình chiếu với LDR_PIN = ${state.codeLdrPin}, LED_PIN = ${state.codeLedPin}.`;
      render();
      return;
    }

    if (c.diagnostics.length > 0) {
      sound.buzz();
      const first = c.diagnostics[0];
      fb.className = 'feedback is-err';
      fb.textContent = `${first.where}: ${first.why} Gợi mở: ${first.hint}`;
    } else if (state.ledBurned) {
      sound.buzz();
      fb.className = 'feedback is-err';
      fb.textContent = 'Đèn LED đã cháy do quá dòng! Hãy chọn điện trở hạn dòng phù hợp rồi bấm "Thay bóng LED mới".';
    } else if (!state.resistor) {
      sound.buzz();
      fb.className = 'feedback is-err';
      fb.textContent = !c.wiredComplete
        ? 'Bạn chưa chọn điện trở hạn dòng cho LED và mạch còn thiếu dây. Hãy chọn điện trở ở Cột 2 và hoàn thiện 5 dây.'
        : 'Bạn chưa chọn điện trở hạn dòng cho LED! Hãy chọn một mức điện trở ở Cột 2 rồi chạy thử lại.';
    } else if (!c.wiredComplete) {
      sound.buzz();
      fb.className = 'feedback is-err';
      fb.textContent = `Mạch đang hở (còn thiếu ${c.missing.length} dây: ${c.missing.join(', ')}). Gợi mở: hoàn thiện các chân linh kiện chưa nối theo bảng thông số ESP32.`;
    } else if (c.pinMismatch) {
      sound.buzz();
      fb.className = 'feedback is-err';
      fb.textContent = 'Mạch điện đã thông nhưng chương trình đang đọc hoặc điều khiển chân GPIO khác! Gợi mở: kiểm tra lại 2 ô LDR_PIN và LED_PIN cho khớp với dây đã cắm.';
    } else if (state.resistor === 'none') {
      render();
      fb.className = 'feedback is-err';
      fb.textContent = 'Cảnh báo: không dùng điện trở có thể hỏng LED hoặc chân GPIO (mô phỏng đã đơn giản hóa).';
      sound.buzz();
      return;
    } else if (state.resistor === '10k') {
      state.runTested = true;
      sound.ting();
      fb.className = 'feedback is-ok';
      fb.textContent = 'Đồng bộ chân thành công! Lưu ý: trở 10 kΩ khiến LED sáng lờ mờ (mức 20% minh họa), nên chọn mức trở phù hợp hơn.';
    } else {
      state.runTested = true;
      sound.ting();
      fb.className = 'feedback is-ok';
      fb.textContent = `Chạy thử thành công! Mạch và Code khớp hoàn toàn (LDR → GPIO ${state.codeLdrPin}, LED → GPIO ${state.codeLedPin}).`;
    }
    render();
  }

  function markExported() {
    if (!state.exportedAny) {
      state.exportedAny = true;
      render();
    }
  }

  // --- Export & Report ---
  function downloadIno() {
    sound.ting();
    markExported();
    const rawGroup = $('#groupName').value.trim();
    const fileName = `SmartLight_${sanitizeFilename(rawGroup)}.ino`;
    const blob = new Blob([buildArduinoCode(true)], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast(`Đã tải ${fileName}`);
  }

  function openReport() {
    sound.click();
    markExported();
    const group = $('#groupName').value.trim() || 'Nhóm STEM (chưa đặt tên)';
    const cls = $('#className').value.trim() || 'Chưa nhập';
    const dateStr = new Date().toLocaleDateString('vi-VN');
    const { rKohm, vOut, adc } = calcPhysics(state.light);
    const condTrue = adc < state.threshold;
    const circuit = evaluateCircuit();
    const practiceScore = Math.max(0, 10 - state.hintCount);

    const pinDesignText = circuit.wiredComplete
      ? `LDR (AO) → GPIO ${circuit.wiredLdrPin} · LED (+) → GPIO ${circuit.wiredLedPin} (${circuit.codeSynced ? 'Khớp Code ✓' : `Lệch Code: LDR=${state.codeLdrPin}, LED=${state.codeLedPin}`})`
      : state.mode === 'teacher'
        ? `Chế độ Giáo viên (Code: LDR → GPIO ${state.codeLdrPin} · LED → GPIO ${state.codeLedPin})`
        : `Chưa hoàn chỉnh (${circuit.correct}/5 dây hợp lệ · Code: LDR=${state.codeLdrPin}, LED=${state.codeLedPin})`;

    const resReport = `${getResistorLabel()}${state.ledBurned ? ' — Bóng LED đang bị cháy do quá dòng' : ''}`;
    const debugReport = state.debugSolvedCount > 0
      ? `Đã hoàn thành (${state.debugSolvedCount} lần sửa lỗi thành công)`
      : state.activeDebugBug
        ? 'Đang thực hiện (chưa sửa xong lỗi)'
        : 'Chưa tham gia thử thách';
    const doneList = [...state.completedMissions].map((id) => MISSIONS[id].title).join('; ');
    const wireRowsHtml = getWireTableRows().map((r) => `
      <tr>
        <td>${escapeHtml(r.partLabel)}</td>
        <td>${escapeHtml(r.espLabel)}</td>
        <td>${r.colorHex ? `<span class="sheet__dot" style="background:${r.colorHex}"></span>` : ''}${escapeHtml(r.colorName)}</td>
      </tr>
    `).join('');

    $('#sheet').innerHTML = `
      <div class="sheet__head">
        <div>
          <h2 id="rp-title">Phiếu báo cáo thực hành STEM</h2>
          <p>Chuyên đề 3: STEM Smart Light với ESP32</p>
        </div>
        <p>Ngày: ${escapeHtml(dateStr)}</p>
      </div>
      <div class="sheet__meta">
        <div><strong>Tên nhóm</strong>${escapeHtml(group)}</div>
        <div><strong>Lớp</strong>${escapeHtml(cls)}</div>
        <div><strong>Điểm thực hành (tự thiết kế)</strong>${practiceScore}/10 (Dùng gợi ý: ${state.hintCount} lần)</div>
      </div>
      <table class="sheet__table">
        <tbody>
          <tr>
            <th>1. Sơ đồ chân GPIO nhóm tự thiết kế</th>
            <td>${escapeHtml(pinDesignText)}</td>
          </tr>
          <tr>
            <th>2. Điện trở hạn dòng đã chọn</th>
            <td>${escapeHtml(resReport)}</td>
          </tr>
          <tr>
            <th>3. Số lần dùng gợi ý sơ đồ chân</th>
            <td><strong>${state.hintCount} lần</strong> ${state.hintCount === 0 ? '(Tự phân tích hoàn toàn — không bị trừ điểm)' : `(Trừ ${state.hintCount} điểm thực hành)`}</td>
          </tr>
          <tr>
            <th>4. Thử thách Sửa lỗi mạch (Debug)</th>
            <td><strong>${escapeHtml(debugReport)}</strong></td>
          </tr>
          <tr>
            <th>5. Thông số cảm biến (${state.light}%) &amp; Ngưỡng</th>
            <td>R<sub>LDR</sub> ≈ ${fmtVi(rKohm, rKohm >= 10 ? 1 : 2)} kΩ · V<sub>AO</sub> ≈ ${fmtVi(vOut, 2)} V · <code>analogRead(${state.codeLdrPin}) = ${adc}</code> · <code>threshold = ${state.threshold}</code> · Mẫu đo: <strong>${state.samples.length}</strong></td>
          </tr>
          <tr>
            <th>6. Phép so sánh Toán học minh họa</th>
            <td><code>${adc} &lt; ${state.threshold}</code> → <strong>${condTrue ? 'ĐÚNG (TRUE) → BẬT ĐÈN' : 'SAI (FALSE) → TẮT ĐÈN'}</strong></td>
          </tr>
          <tr>
            <th>7. Nhiệm vụ thực hành &amp; Tiếng Anh</th>
            <td>Nhiệm vụ: <strong>${state.completedMissions.size}/3</strong>${doneList ? ` (${escapeHtml(doneList)})` : ''} · Thuật ngữ: <strong>${state.matched.size}/${TERMS.length}</strong></td>
          </tr>
        </tbody>
      </table>
      <h3 class="sheet__section-title">8. Bảng 5 dây nối của nhóm</h3>
      <table class="sheet__subtable">
        <thead>
          <tr>
            <th>Chân linh kiện</th>
            <th>Chân ESP32</th>
            <th>Màu dây</th>
          </tr>
        </thead>
        <tbody>
          ${wireRowsHtml}
        </tbody>
      </table>
      <div class="sheet__sign">
        <div><strong>Đại diện nhóm</strong><p>(Ký và ghi rõ họ tên)</p></div>
        <div><strong>Nhận xét của giáo viên</strong><p>(Điểm / Xếp loại)</p></div>
      </div>
    `;

    const dlg = $('#report');
    if (typeof dlg.showModal === 'function') dlg.showModal();
    else dlg.setAttribute('open', '');
  }

  // --- Wire up events ---
  function bindEvents() {
    $('#groupName').addEventListener('input', (e) => {
      state.groupName = e.target.value;
      render();
    });
    $('#className').addEventListener('input', (e) => {
      state.className = e.target.value;
      render();
    });

    // Hướng dẫn thu gọn & nhảy tới khu vực
    $('#btnToggleGuide').addEventListener('click', () => {
      sound.click();
      state.guideOpen = !state.guideOpen;
      render();
    });

    $('#guideList').addEventListener('click', (e) => {
      const btn = e.target.closest('.gstep__go');
      if (!btn) return;
      sound.click();
      const target = $(btn.dataset.go);
      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'center' });
        if (typeof target.focus === 'function' && (target.matches('input,select,button') || target.tabIndex >= 0)) {
          target.focus({ preventScroll: true });
        }
      }
    });

    // Bắt đầu lại toàn bộ bài thực hành (hộp xác nhận mặc định Hủy)
    const rstDlg = $('#resetDialog');
    $('#btnResetAll').addEventListener('click', () => {
      sound.click();
      if (typeof rstDlg.showModal === 'function') rstDlg.showModal();
      else rstDlg.setAttribute('open', '');
      $('#btnCancelReset').focus();
    });
    $('#btnCancelReset').addEventListener('click', () => rstDlg.close());
    rstDlg.addEventListener('click', (e) => {
      if (e.target === rstDlg) rstDlg.close();
    });
    $('#btnConfirmReset').addEventListener('click', () => {
      clearProgress();
      location.reload();
    });

    // Đóng thông báo mốc hoàn thành -> hiển thị mốc tiếp theo trong hàng đợi (nếu có)
    $('#btnCloseMilestone').addEventListener('click', () => {
      sound.click();
      milestoneQueue.shift();
      showNextMilestone();
    });

    $('#light').addEventListener('input', (e) => {
      state.light = Number(e.target.value);
      render();
    });

    $('#threshold').addEventListener('input', (e) => {
      state.threshold = Number(e.target.value);
      render();
    });

    document.querySelectorAll('.mode__btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        sound.click();
        state.mode = btn.dataset.mode;
        document.querySelectorAll('.mode__btn').forEach((b) => {
          b.setAttribute('aria-pressed', String(b === btn));
        });
        render();
      });
    });

    $('#btnSound').addEventListener('click', () => {
      state.soundOn = !state.soundOn;
      const btn = $('#btnSound');
      btn.setAttribute('aria-pressed', String(state.soundOn));
      $('#soundIcon').setAttribute('href', state.soundOn ? '#i-sound-on' : '#i-sound-off');
      if (state.soundOn) sound.click();
      showToast(state.soundOn ? 'Đã bật âm thanh phòng lab' : 'Đã tắt âm thanh');
    });

    // Phím Escape hủy chân đang chọn khi nối dây
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && state.selectedPin && !document.querySelector('dialog[open]')) {
        state.selectedPin = null;
        $('#wireHint').textContent = 'Đã hủy chọn chân.';
        render();
      }
    });

    // Chọn điện trở hạn dòng (chỉ bật resistorChosen khi người dùng tự chọn ở chế độ Học sinh)
    document.querySelectorAll('.resistor-opts .rpill').forEach((btn) => {
      btn.addEventListener('click', () => {
        sound.click();
        state.resistor = btn.dataset.res;
        if (state.mode === 'student') state.resistorChosen = true;
        render();
      });
    });

    // Thay bóng LED mới sau khi cháy
    $('#btnReplaceLed').addEventListener('click', () => {
      if (!state.resistor || state.resistor === 'none') {
        sound.buzz();
        showToast('Hãy chọn điện trở hạn dòng phù hợp trước khi thay bóng LED mới để tránh cháy tiếp!');
        return;
      }
      state.ledBurned = false;
      sound.ting();
      showToast('Đã thay bóng LED mới thành công!');
      render();
    });

    // Nút Gợi ý sơ đồ chân (ẩn mặc định, bấm mở bị trừ điểm thực hành)
    $('#btnHint').addEventListener('click', () => {
      sound.click();
      state.hintOpen = !state.hintOpen;
      $('#pinoutGuide').hidden = !state.hintOpen;
      $('#btnHint').innerHTML = state.hintOpen
        ? '<svg class="icon"><use href="#i-help"/></svg>Ẩn gợi ý sơ đồ chân'
        : '<svg class="icon"><use href="#i-help"/></svg>Gợi ý sơ đồ chân';
      if (state.hintOpen) {
        state.hintCount++;
        showToast(`Đã mở gợi ý sơ đồ chân (-1 điểm thực hành, còn ${Math.max(0, 10 - state.hintCount)}/10)`);
      }
      render();
    });

    // Chọn chân LDR_PIN & LED_PIN ở Cột 3 -> đồng bộ tức thì Khối lệnh, Code, Plotter, .ino
    $('#codeLdrPin').addEventListener('change', (e) => {
      sound.click();
      state.codeLdrPin = Number(e.target.value);
      render();
    });

    $('#codeLedPin').addEventListener('change', (e) => {
      sound.click();
      state.codeLedPin = Number(e.target.value);
      render();
    });

    $('#btnRunSystem').addEventListener('click', runSystemCheck);
    $('#btnDebug').addEventListener('click', startDebugChallenge);
    $('#btnResetWiringCam').addEventListener('click', () => {
      sound.click();
      wiring3d?.resetView();
    });
    $('#btnResetRoomCam').addEventListener('click', () => {
      sound.click();
      room3d?.resetView();
    });

    document.querySelectorAll('.mpill').forEach((btn) => {
      btn.addEventListener('click', () => {
        sound.click();
        state.mission = btn.dataset.mission;
        if (state.mission === 'm3') {
          state.m3Covered = false;
          state.light = 80;
          $('#light').value = '80';
        }
        render();
      });
    });

    $('#btnCoverHand').addEventListener('click', () => {
      sound.click();
      state.light = 15;
      $('#light').value = '15';
      render();
    });

    $('#btnRoom80').addEventListener('click', () => {
      sound.click();
      state.light = 80;
      $('#light').value = '80';
      render();
    });

    $('#btnCheck').addEventListener('click', () => {
      const c = evaluateCircuit();
      const fb = $('#checkResult');
      if (c.diagnostics.length > 0) {
        sound.buzz();
        const d = c.diagnostics[0];
        fb.className = 'feedback is-err';
        fb.textContent = `${d.where}: ${d.why} Gợi mở: ${d.hint}`;
      } else if (state.ledBurned) {
        sound.buzz();
        fb.className = 'feedback is-err';
        fb.textContent = 'Đèn LED đã cháy do quá dòng! Chọn điện trở hạn dòng phù hợp rồi bấm "Thay bóng LED mới".';
      } else if (c.pinMismatch) {
        sound.buzz();
        fb.className = 'feedback is-err';
        fb.textContent = 'Mạch điện đã thông nhưng chương trình đang đọc hoặc điều khiển chân GPIO khác! Gợi mở: đối chiếu với 2 ô LDR_PIN và LED_PIN ở Cột 3.';
      } else if (c.codeSynced) {
        if (!state.resistor) {
          sound.buzz();
          fb.className = 'feedback is-err';
          fb.textContent = 'Mạch và Code đã đồng bộ chân, nhưng bạn chưa chọn điện trở hạn dòng cho LED ở Cột 2.';
        } else {
          sound.ting();
          fb.className = 'feedback is-ok';
          fb.textContent = state.resistor === '220'
            ? `Mạch và Code khớp hoàn toàn (LDR→GPIO ${c.wiredLdrPin}, LED→GPIO ${c.wiredLedPin}, Trở 220 Ω)!`
            : 'Mạch đã đồng bộ chân, nhưng hãy chọn mức điện trở hạn dòng phù hợp để đèn sáng chuẩn.';
        }
      } else {
        sound.buzz();
        fb.className = 'feedback is-err';
        fb.textContent = `Mạch đang hở (còn thiếu ${c.missing.length} dây: ${c.missing.join(', ')}). Gợi mở: kiểm tra các chân linh kiện chưa nối và đối chiếu bảng thông số ESP32.`;
      }
    });

    $('#btnClear').addEventListener('click', () => {
      sound.click();
      state.wires = {};
      state.selectedPin = null;
      $('#checkResult').textContent = '';
      $('#checkResult').className = 'feedback';
      $('#runFeedback').textContent = '';
      $('#wireHint').textContent = 'Đã xóa toàn bộ dây. Tự phân tích chân ESP32 rồi bấm nối lại.';
      render();
    });

    $('#btnCopy').addEventListener('click', async () => {
      sound.click();
      const code = buildArduinoCode(false);
      try {
        await navigator.clipboard.writeText(code);
        showToast('Đã sao chép code Arduino C++');
      } catch {
        const ta = document.createElement('textarea');
        ta.value = code;
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        ta.remove();
        showToast('Đã sao chép code Arduino C++');
      }
    });

    $('#btnEngReset').addEventListener('click', () => {
      sound.click();
      initEnglish();
    });

    $('#btnIno').addEventListener('click', downloadIno);
    $('#btnReport').addEventListener('click', openReport);
    $('#btnTemplate').addEventListener('click', openTemplateModal);
    $('#btnExportPng').addEventListener('click', exportCircuitPng);
    $('#btnExportCsv').addEventListener('click', exportCsv);
    $('#btnPoster').addEventListener('click', openPosterModal);

    $('#btnLogSample').addEventListener('click', logSample);
    $('#btnClearLog').addEventListener('click', () => {
      sound.click();
      if (state.mode === 'teacher') {
        state.teacherSamples = [];
        renderSamples();
        showToast('Đã xóa bảng mẫu đo (chế độ Giáo viên)');
      } else {
        state.samples = [];
        render();
        showToast('Đã xóa bảng dữ liệu thực nghiệm');
      }
    });

    const dlg = $('#report');
    $('#btnCloseReport').addEventListener('click', () => dlg.close());
    $('#btnPrint').addEventListener('click', () => {
      document.body.classList.remove('print-template', 'print-poster');
      window.print();
    });
    dlg.addEventListener('click', (e) => {
      if (e.target === dlg) dlg.close();
    });

    const tplDlg = $('#templateDialog');
    $('#btnCloseTemplate').addEventListener('click', () => tplDlg.close());
    $('#btnPrintTemplate').addEventListener('click', () => {
      document.body.classList.remove('print-poster');
      document.body.classList.add('print-template');
      window.print();
    });
    tplDlg.addEventListener('click', (e) => {
      if (e.target === tplDlg) tplDlg.close();
    });
    document.querySelectorAll('.tpl-choices .rpill').forEach((btn) => {
      btn.addEventListener('click', () => {
        sound.click();
        state.templateType = btn.dataset.tpl;
        renderTemplateModal();
      });
    });

    const pstDlg = $('#posterDialog');
    $('#btnClosePoster').addEventListener('click', () => pstDlg.close());
    $('#btnDownloadPoster').addEventListener('click', downloadPosterPng);
    $('#btnPrintPoster').addEventListener('click', () => {
      document.body.classList.remove('print-template');
      document.body.classList.add('print-poster');
      window.print();
    });
    pstDlg.addEventListener('click', (e) => {
      if (e.target === pstDlg) pstDlg.close();
    });
    ['#posterProduct', '#posterMembers', '#posterSlogan'].forEach((sel) => {
      $(sel).addEventListener('input', drawPosterCanvas);
    });
    document.querySelectorAll('.pst-chip').forEach((chip) => {
      chip.addEventListener('click', () => {
        sound.click();
        const targetId = chip.parentElement.dataset.target;
        const input = $(`#${targetId}`);
        if (input) {
          input.value = chip.dataset.val;
          drawPosterCanvas();
        }
      });
    });

    window.addEventListener('afterprint', () => {
      document.body.classList.remove('print-template', 'print-poster');
    });
  }

  // --- 1. Bảng dữ liệu thực nghiệm & Xuất CSV (UTF-8 BOM cho Excel) ---
  function activeSamples() {
    return state.mode === 'teacher' ? state.teacherSamples : state.samples;
  }

  function currentSampleRow() {
    const { rKohm, vOut, adc } = calcPhysics(state.light);
    const circuit = evaluateCircuit();
    const effRes = getEffectiveResistor();
    const systemReady = state.mode === 'teacher' || (circuit.codeSynced && Boolean(effRes));
    const ledOn = systemReady && adc < state.threshold && !state.ledBurned && Boolean(effRes) && effRes !== 'none';
    return {
      light: state.light,
      rKohm: Number(rKohm.toFixed(rKohm >= 10 ? 1 : 2)),
      vOut: Number(vOut.toFixed(2)),
      adc,
      threshold: state.threshold,
      led: state.ledBurned ? 'CHÁY' : ledOn ? (effRes === '10k' ? 'BẬT (20%)' : 'BẬT') : 'TẮT'
    };
  }

  function logSample() {
    if (!evaluateCircuit().ldrSignalSynced) {
      sound.buzz();
      showToast('Chưa có tín hiệu cảm biến ổn định để ghi mẫu đo.');
      return;
    }
    sound.click();
    const list = activeSamples();
    list.push(currentSampleRow());
    if (state.mode === 'student') {
      render();
    } else {
      renderSamples();
    }
    const wrap = $('.exp-wrap');
    if (wrap) wrap.scrollTop = wrap.scrollHeight;
    showToast(`Đã ghi mẫu đo #${list.length} (${state.light}%)${state.mode === 'teacher' ? ' — tạm (GV)' : ''}`);
  }

  function renderSamples() {
    const rows = activeSamples();
    const isTeacher = state.mode === 'teacher';
    const body = $('#expBody');
    const chip = $('#sampleCountChip');
    chip.textContent = isTeacher ? `${rows.length} mẫu (GV)` : `${rows.length} mẫu`;
    chip.classList.toggle('chip--ok', !isTeacher && rows.length >= 3);

    if (!rows.length) {
      body.innerHTML = isTeacher
        ? '<tr class="exp-empty"><td colspan="6">Mẫu ghi ở chế độ <strong>Giáo viên</strong> chỉ hiển thị tạm, không lưu và không tính vào bài Học sinh.</td></tr>'
        : '<tr class="exp-empty"><td colspan="6">Kéo thanh ánh sáng rồi bấm <strong>Ghi mẫu đo</strong> để thu thập dữ liệu.</td></tr>';
      return;
    }

    body.innerHTML = rows.map((s, i) => `
      <tr>
        <td>${i + 1}</td>
        <td>${s.light}%</td>
        <td>${fmtVi(s.rKohm, s.rKohm >= 10 ? 1 : 2)} kΩ</td>
        <td>${fmtVi(s.vOut, 2)} V</td>
        <td>${s.adc}</td>
        <td class="${s.led.startsWith('BẬT') ? 'exp-led-on' : 'exp-led-off'}">${s.led}</td>
      </tr>
    `).join('');
  }

  function exportCsv() {
    const rows = state.samples.length ? state.samples : [currentSampleRow()];
    const rawGroup = $('#groupName').value.trim();
    const fileName = `DuLieuThucNghiem_${sanitizeFilename(rawGroup)}.csv`;
    const header = [
      'STT',
      'Cường độ ánh sáng (%)',
      'Điện trở LDR (kΩ)',
      'Điện áp AO (V)',
      `Giá trị analogRead(GPIO ${state.codeLdrPin})`,
      'Ngưỡng Threshold',
      'Trạng thái LED'
    ];
    const csvLines = [
      header.map((c) => `"${c}"`).join(','),
      ...rows.map((r, i) => [
        i + 1,
        r.light,
        r.rKohm,
        r.vOut,
        r.adc,
        r.threshold,
        `"${r.led}"`
      ].join(','))
    ];
    // Thêm UTF-8 BOM (\uFEFF) để Microsoft Excel hiển thị chuẩn tiếng Việt
    const blob = new Blob(['\uFEFF' + csvLines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    sound.ting();
    markExported();
    showToast(state.samples.length
      ? `Đã xuất ${rows.length} mẫu đo ra ${fileName}`
      : `Chưa ghi mẫu trước — đã xuất mốc hiện tại ra ${fileName}`);
  }

  // --- 2. Xuất ảnh Sơ đồ mạch 2D nền trắng để nộp bài (Canvas 2D, không phụ thuộc WebGL) ---
  function exportCircuitPng() {
    const circuit = evaluateCircuit();
    const wireRows = getWireTableRows();

    const cw = 1240;
    const ch = 1220;
    const canvas = document.createElement('canvas');
    canvas.width = cw;
    canvas.height = ch;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const group = $('#groupName').value.trim() || 'Chưa nhập nhóm';
    const cls = $('#className').value.trim() || 'Chưa nhập lớp';
    const dateStr = new Date().toLocaleDateString('vi-VN');
    const resLabel = getResistorLabel();

    // Nền trắng sạch để nộp bài / in A4
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, cw, ch);
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 2;
    ctx.strokeRect(20, 20, cw - 40, ch - 40);

    // 1. Tiêu đề & huy hiệu trạng thái hiện tại
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#0f172a';
    ctx.font = '800 26px system-ui, Segoe UI, Roboto, sans-serif';
    ctx.fillText('SƠ ĐỒ MẠCH 2D — STEM SMART LIGHT VỚI ESP32', 48, 62);

    const statusBadge = circuit.diagnostics.length > 0
      ? { text: `Sai ${circuit.diagnostics.length} dây`, bg: '#fee2e2', fg: '#b91c1c', bd: '#fca5a5' }
      : circuit.wiredComplete
        ? { text: circuit.codeSynced ? 'Đồng bộ 5/5' : 'Đủ 5 dây · Lệch Code', bg: circuit.codeSynced ? '#dcfce7' : '#fef3c7', fg: circuit.codeSynced ? '#15803d' : '#b45309', bd: circuit.codeSynced ? '#86efac' : '#fcd34d' }
        : { text: `Đã nối ${Object.keys(state.wires).length}/5 dây`, bg: '#f1f5f9', fg: '#334155', bd: '#cbd5e1' };

    ctx.font = '700 16px system-ui, Segoe UI, Roboto, sans-serif';
    const badgeW = Math.max(150, ctx.measureText(statusBadge.text).width + 32);
    rrect(ctx, cw - 48 - badgeW, 44, badgeW, 36, 18);
    ctx.fillStyle = statusBadge.bg;
    ctx.fill();
    ctx.strokeStyle = statusBadge.bd;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = statusBadge.fg;
    ctx.textAlign = 'center';
    ctx.fillText(statusBadge.text, cw - 48 - badgeW / 2, 62);
    ctx.textAlign = 'left';

    // 2. Hộp thông tin nhóm, lớp, ngày, điện trở, chân Code, threshold
    rrect(ctx, 48, 92, cw - 96, 78, 12);
    ctx.fillStyle = '#f8fafc';
    ctx.fill();
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = '#0f172a';
    ctx.font = '600 16px system-ui, Segoe UI, Roboto, sans-serif';
    ctx.fillText(`Nhóm: ${group}    |    Lớp: ${cls}    |    Ngày: ${dateStr}`, 68, 118, cw - 136);
    ctx.fillStyle = '#1e293b';
    ctx.font = '600 15.5px ui-monospace, Consolas, monospace';
    ctx.fillText(
      `Điện trở: ${resLabel}  |  LDR_PIN: GPIO ${state.codeLdrPin}  |  LED_PIN: GPIO ${state.codeLedPin}  |  Threshold: ${state.threshold}`,
      68,
      148,
      cw - 136
    );

    // 3. Khung sơ đồ mạch 2D (Linh kiện bên trái, ESP32 bên phải, hành lang dây sạch ở giữa)
    const schX = 48;
    const schY = 190;
    const schW = cw - 96;
    const schH = 592;
    rrect(ctx, schX, schY, schW, schH, 14);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Thanh tiêu đề khung sơ đồ
    ctx.save();
    rrect(ctx, schX, schY, schW, schH, 14);
    ctx.clip();
    ctx.fillStyle = '#f1f5f9';
    ctx.fillRect(schX, schY, schW, 38);
    ctx.restore();
    ctx.beginPath();
    ctx.moveTo(schX, schY + 38);
    ctx.lineTo(schX + schW, schY + 38);
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = '#334155';
    ctx.font = '700 14.5px system-ui, Segoe UI, Roboto, sans-serif';
    ctx.fillText('SƠ ĐỒ NỐI DÂY THỰC TẾ (LINH KIỆN ↔ ESP32)', schX + 18, schY + 19);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#475569';
    ctx.font = '500 13.5px system-ui, Segoe UI, Roboto, sans-serif';
    ctx.fillText('Nét liền: hợp lệ   ·   Nét đứt đỏ: nối sai', schX + schW - 18, schY + 19);
    ctx.textAlign = 'left';

    // Tọa độ chân linh kiện (mép phải x=392) và ESP32 (mép trái x=836)
    const partEdgeX = 392;
    const espEdgeX = 836;
    const partPinY = {
      'ldr-vcc': 332,
      'ldr-gnd': 390,
      'ldr-ao': 448,
      'led-pos': 628,
      'led-neg': 698
    };
    const espPinY = {
      'esp-3v3': 350,
      'esp-gnd': 418,
      'esp-34': 486,
      'esp-35': 554,
      'esp-2': 622,
      'esp-4': 690
    };
    const laneX = {
      'ldr-vcc': 462,
      'ldr-gnd': 532,
      'ldr-ao': 602,
      'led-pos': 672,
      'led-neg': 742
    };

    // Khối 1 bên trái: Module LDR
    rrect(ctx, 84, 250, 308, 232, 14);
    ctx.fillStyle = '#f0f9ff';
    ctx.fill();
    ctx.strokeStyle = '#0284c7';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#0369a1';
    ctx.font = '800 16px system-ui, Segoe UI, Roboto, sans-serif';
    ctx.fillText('CẢM BIẾN QUANG TRỞ (LDR)', 104, 278);
    ctx.fillStyle = '#475569';
    ctx.font = '500 13.5px system-ui, Segoe UI, Roboto, sans-serif';
    ctx.fillText('Module chia áp 3 chân', 104, 300);

    // Biểu tượng LDR gọn bên trái (x=112..172) cách xa nhãn chân bên phải
    ctx.beginPath();
    ctx.arc(146, 392, 28, 0, Math.PI * 2);
    ctx.fillStyle = '#e0f2fe';
    ctx.fill();
    ctx.strokeStyle = '#0369a1';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(128, 386);
    ctx.lineTo(138, 378);
    ctx.lineTo(148, 398);
    ctx.lineTo(158, 382);
    ctx.lineTo(164, 392);
    ctx.strokeStyle = '#b45309';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    // Khối 2 bên trái: Đèn LED 5mm & Điện trở
    rrect(ctx, 84, 514, 308, 236, 14);
    ctx.fillStyle = '#fffbeb';
    ctx.fill();
    ctx.strokeStyle = '#d97706';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#b45309';
    ctx.font = '800 16px system-ui, Segoe UI, Roboto, sans-serif';
    ctx.fillText('ĐÈN LED 5MM & ĐIỆN TRỞ', 104, 542);
    ctx.fillStyle = '#475569';
    ctx.font = '600 13.5px system-ui, Segoe UI, Roboto, sans-serif';
    const resShortTag = state.resistor && RESISTOR_META[state.resistor] ? RESISTOR_META[state.resistor].tag : 'Chưa chọn';
    ctx.fillText(`Trở nối tiếp: ${resShortTag}`, 104, 566, 272);

    // Biểu tượng LED gọn bên trái (x=116..170)
    ctx.beginPath();
    ctx.arc(146, 658, 24, 0, Math.PI * 2);
    ctx.fillStyle = state.ledBurned ? '#cbd5e1' : '#fef08a';
    ctx.fill();
    ctx.strokeStyle = state.ledBurned ? '#475569' : '#ca8a04';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#0f172a';
    ctx.font = '700 13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(state.ledBurned ? 'CHÁY' : 'LED', 146, 658);
    ctx.textAlign = 'left';

    // Khối bên phải: ESP32-WROOM-32
    rrect(ctx, espEdgeX, 250, 320, 500, 14);
    ctx.fillStyle = '#f8fafc';
    ctx.fill();
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.save();
    rrect(ctx, espEdgeX, 250, 320, 500, 14);
    ctx.clip();
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(espEdgeX, 250, 320, 56);
    ctx.restore();
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 16.5px system-ui, Segoe UI, Roboto, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('BO MẠCH ESP32-WROOM-32', espEdgeX + 160, 278);
    ctx.textAlign = 'left';

    // Vẽ dây nối TRƯỚC chấm chân để dây đi gọn trong hành lang x=392..836, không đè chữ
    const espIncomingCount = {};
    const espIncomingIndex = {};
    wireRows.forEach((r) => {
      if (r.connected) espIncomingCount[r.espId] = (espIncomingCount[r.espId] || 0) + 1;
    });

    const connectedRows = wireRows.filter((r) => r.connected);
    if (!connectedRows.length) {
      ctx.fillStyle = '#64748b';
      ctx.font = '600 18px system-ui, Segoe UI, Roboto, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('Chưa có dây nào được nối', (partEdgeX + espEdgeX) / 2, 495);
      ctx.textAlign = 'left';
    } else {
      connectedRows.forEach((row) => {
        const y1 = partPinY[row.partId];
        const totalOnEsp = espIncomingCount[row.espId] || 1;
        const idxOnEsp = espIncomingIndex[row.espId] || 0;
        espIncomingIndex[row.espId] = idxOnEsp + 1;
        const offset = totalOnEsp > 1 ? (idxOnEsp - (totalOnEsp - 1) / 2) * 10 : 0;
        const y2 = espPinY[row.espId] + offset;
        const mx = laneX[row.partId];

        const strokeWire = (color, width, dashed) => {
          ctx.save();
          ctx.beginPath();
          ctx.moveTo(partEdgeX, y1);
          ctx.lineTo(mx, y1);
          ctx.lineTo(mx, y2);
          ctx.lineTo(espEdgeX, y2);
          ctx.strokeStyle = color;
          ctx.lineWidth = width;
          ctx.lineJoin = 'round';
          ctx.lineCap = 'round';
          if (dashed) ctx.setLineDash([10, 6]);
          ctx.stroke();
          ctx.restore();
        };

        if (!row.valid) {
          strokeWire('#dc2626', 3.5, true);
        } else if (row.colorHex === '#facc15') {
          // Dây vàng có viền đậm nhẹ để nổi rõ trên nền giấy trắng
          strokeWire('#854d0e', 5.5, false);
          strokeWire('#facc15', 3.2, false);
        } else {
          strokeWire(row.colorHex, 3.8, false);
        }
      });
    }

    // Vẽ nhãn và chấm chân Linh kiện (nằm hoàn toàn trong khung trái)
    PART_PIN_IDS.forEach((id) => {
      const y = partPinY[id];
      const connected = Boolean(state.wires[id]);
      ctx.fillStyle = '#0f172a';
      ctx.font = '700 15px ui-monospace, Consolas, monospace';
      ctx.textAlign = 'right';
      ctx.fillText(PINS[id].label, partEdgeX - 16, y);
      ctx.beginPath();
      ctx.arc(partEdgeX, y, 6.5, 0, Math.PI * 2);
      ctx.fillStyle = connected ? '#0f172a' : '#ffffff';
      ctx.fill();
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 2;
      ctx.stroke();
    });
    ctx.textAlign = 'left';

    // Vẽ nhãn và chấm chân ESP32 (nằm hoàn toàn trong khung phải)
    ESP_PIN_IDS.forEach((id) => {
      const pin = PINS[id];
      const y = espPinY[id];
      const linked = Object.values(state.wires).includes(id);
      ctx.beginPath();
      ctx.arc(espEdgeX, y, 6.5, 0, Math.PI * 2);
      ctx.fillStyle = linked ? '#0f172a' : '#ffffff';
      ctx.fill();
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = pin.kind === 'adc' ? '#0369a1' : pin.kind === 'out' ? '#15803d' : '#0f172a';
      ctx.font = '800 15.5px ui-monospace, Consolas, monospace';
      ctx.fillText(pin.short, espEdgeX + 18, y);

      ctx.fillStyle = '#475569';
      ctx.font = '500 13.5px system-ui, Segoe UI, Roboto, sans-serif';
      ctx.fillText(pin.spec, espEdgeX + 118, y);
    });

    // 4. Bảng 5 dòng bên dưới sơ đồ (dùng chung nguồn getWireTableRows)
    const tblX = 48;
    const tblY = 824;
    const tblW = cw - 96;
    const colW1 = 380;
    const colW2 = 400;
    const rowH = 48;
    const headH = 42;

    ctx.fillStyle = '#0f172a';
    ctx.font = '800 17px system-ui, Segoe UI, Roboto, sans-serif';
    ctx.fillText('BẢNG CHI TIẾT 5 DÂY NỐI', tblX, tblY - 16);

    const totalTblH = headH + wireRows.length * rowH;
    ctx.fillStyle = '#f1f5f9';
    ctx.fillRect(tblX, tblY, tblW, headH);

    // Tô nền xen kẽ các hàng dữ liệu trước khi kẻ đường viền cột
    wireRows.forEach((_, idx) => {
      if (idx % 2 === 1) {
        const ry = tblY + headH + idx * rowH;
        ctx.fillStyle = '#f8fafc';
        ctx.fillRect(tblX, ry, tblW, rowH);
      }
    });

    // Tiêu đề cột
    ctx.fillStyle = '#0f172a';
    ctx.font = '700 15.5px system-ui, Segoe UI, Roboto, sans-serif';
    ctx.fillText('Chân linh kiện', tblX + 16, tblY + headH / 2);
    ctx.fillText('Chân ESP32', tblX + colW1 + 16, tblY + headH / 2);
    ctx.fillText('Màu dây', tblX + colW1 + colW2 + 16, tblY + headH / 2);

    // 5 dòng dữ liệu
    wireRows.forEach((row, idx) => {
      const ry = tblY + headH + idx * rowH;
      ctx.beginPath();
      ctx.moveTo(tblX, ry);
      ctx.lineTo(tblX + tblW, ry);
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1;
      ctx.stroke();

      const cy = ry + rowH / 2;
      ctx.fillStyle = '#0f172a';
      ctx.font = '600 15.5px ui-monospace, Consolas, monospace';
      ctx.fillText(row.partLabel, tblX + 16, cy);

      ctx.fillStyle = !row.connected ? '#64748b' : row.valid ? '#0f172a' : '#b91c1c';
      ctx.font = row.connected ? '600 15.5px ui-monospace, Consolas, monospace' : '500 15.5px system-ui, Segoe UI, Roboto, sans-serif';
      ctx.fillText(row.espLabel, tblX + colW1 + 16, cy);

      const c3x = tblX + colW1 + colW2 + 16;
      if (row.colorHex) {
        ctx.beginPath();
        ctx.arc(c3x + 7, cy, 6.5, 0, Math.PI * 2);
        ctx.fillStyle = row.colorHex;
        ctx.fill();
        ctx.strokeStyle = '#334155';
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.fillStyle = row.valid ? '#0f172a' : '#b91c1c';
        ctx.font = '600 15.5px system-ui, Segoe UI, Roboto, sans-serif';
        ctx.fillText(row.colorName, c3x + 22, cy);
      } else {
        ctx.fillStyle = '#64748b';
        ctx.font = '500 15.5px system-ui, Segoe UI, Roboto, sans-serif';
        ctx.fillText(row.colorName, c3x, cy);
      }
    });

    // Đường kẻ khung & phân tách cột nằm trên cùng cho sắc nét
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(tblX, tblY, tblW, totalTblH);
    ctx.beginPath();
    ctx.moveTo(tblX + colW1, tblY);
    ctx.lineTo(tblX + colW1, tblY + totalTblH);
    ctx.moveTo(tblX + colW1 + colW2, tblY);
    ctx.lineTo(tblX + colW1 + colW2, tblY + totalTblH);
    ctx.stroke();

    // Chân trang gọn
    ctx.fillStyle = '#64748b';
    ctx.font = '500 14px system-ui, Segoe UI, Roboto, sans-serif';
    ctx.fillText('Chuyên đề 3: STEM Smart Light với ESP32 · Sơ đồ 2D xuất trực tiếp từ trạng thái mạch của nhóm', 48, 1170);

    const fileName = `SoDoMach_${sanitizeFilename($('#groupName').value.trim())}.png`;
    const a = document.createElement('a');
    a.href = canvas.toDataURL('image/png');
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    sound.ting();
    markExported();
    showToast(`Đã tải sơ đồ mạch 2D ${fileName}`);
  }

  // --- 3. Bản rập cắt chao đèn Carton tỉ lệ 1:1 A4 (297 × 210 mm) ---
  function buildCartonTemplateSvg(type) {
    const group = escapeHtml($('#groupName').value.trim() || 'Nhóm STEM');
    const cls = escapeHtml($('#className').value.trim() || '...');
    const dateStr = escapeHtml(new Date().toLocaleDateString('vi-VN'));
    const isRect = type === 'rect';
    const title = isRect ? 'MẪU 1: ĐÈN HỘP CHỮ NHẬT (4 MẶT · 60 × 110 mm)' : 'MẪU 2: ĐÈN LỒNG LỤC GIÁC (6 MẶT · 40 × 110 mm)';

    let netSvg = '';
    if (isRect) {
      // 4 mặt (60×110 mm) từ x=20..260, y=32..142 + tai dán 15 mm (x=260..275) + nắp đáy (x=80..140, y=142..182)
      const faces = [20, 80, 140, 200];
      const slits = faces.map((fx) => `
        <rect x="${fx + 14}" y="50" width="6" height="44" rx="3" fill="none" stroke="#0f172a" stroke-width="0.6"/>
        <rect x="${fx + 27}" y="50" width="6" height="44" rx="3" fill="none" stroke="#0f172a" stroke-width="0.6"/>
        <rect x="${fx + 40}" y="50" width="6" height="44" rx="3" fill="none" stroke="#0f172a" stroke-width="0.6"/>
        <circle cx="${fx + 30}" cy="108" r="4" fill="none" stroke="#0f172a" stroke-width="0.6"/>
      `).join('');

      netSvg = `
        <!-- Đường cắt bao ngoài (nét liền đậm) -->
        <path d="M20 32 H260 L275 40 V134 L260 142 H140 L135 182 H85 L80 142 H20 Z" fill="#fafafa" stroke="#0f172a" stroke-width="0.75"/>
        <!-- Tai gấp nhỏ trên đỉnh để tạo khung cứng -->
        <path d="M20 32 L25 22 H75 L80 32 M140 32 L145 22 H195 L200 32" fill="#fafafa" stroke="#0f172a" stroke-width="0.65"/>
        <!-- Đường gấp nếp (nét đứt xanh) -->
        <g stroke="#0369a1" stroke-width="0.55" stroke-dasharray="3 2">
          <line x1="80" y1="32" x2="80" y2="142"/>
          <line x1="140" y1="32" x2="140" y2="142"/>
          <line x1="200" y1="32" x2="200" y2="142"/>
          <line x1="260" y1="32" x2="260" y2="142"/>
          <line x1="80" y1="142" x2="140" y2="142"/>
          <line x1="20" y1="32" x2="80" y2="32"/>
          <line x1="140" y1="32" x2="200" y2="32"/>
        </g>
        <!-- Khe thoát ánh sáng vàng ấm trên 4 mặt -->
        ${slits}
        <!-- Lỗ khoét đặt cảm biến LDR (Ø12 mm) trên Mặt 1 -->
        <circle cx="50" cy="128" r="6" fill="#fef3c7" stroke="#dc2626" stroke-width="0.7"/>
        <line x1="46" y1="128" x2="54" y2="128" stroke="#dc2626" stroke-width="0.35"/>
        <line x1="50" y1="124" x2="50" y2="132" stroke="#dc2626" stroke-width="0.35"/>
        <text x="50" y="139" text-anchor="middle" font-size="3.1" font-weight="700" fill="#dc2626">LỖ CẢM BIẾN LDR (Ø12mm)</text>
        <!-- Nhãn mặt & kích thước -->
        <g font-size="3.2" fill="#334155" text-anchor="middle" font-family="ui-monospace, Consolas, monospace">
          <text x="50" y="42">MẶT 1 (60mm)</text>
          <text x="110" y="42">MẶT 2 (60mm)</text>
          <text x="170" y="42">MẶT 3 (60mm)</text>
          <text x="230" y="42">MẶT 4 (60mm)</text>
          <text x="110" y="164">ĐÁY ĐỠ LED (60×40mm)</text>
          <text x="267.5" y="88" transform="rotate(-90 267.5 88)">TAI DÁN KEO (15mm)</text>
          <text x="14" y="88" transform="rotate(-90 14 88)">CHIỀU CAO 110 mm</text>
        </g>
      `;
    } else {
      // 6 mặt lục giác (40×110 mm) từ x=20..260, y=32..142 + tai dán 14 mm (260..274) + 3 tai đáy gấp vào
      const faces = [20, 60, 100, 140, 180, 220];
      const slits = faces.map((fx, idx) => `
        <polygon points="${fx + 20},46 ${fx + 28},68 ${fx + 20},90 ${fx + 12},68" fill="none" stroke="#0f172a" stroke-width="0.6"/>
        <rect x="${fx + 17.5}" y="96" width="5" height="16" rx="2.5" fill="none" stroke="#0f172a" stroke-width="0.6"/>
        <text x="${fx + 20}" y="40" text-anchor="middle" font-size="2.9" fill="#334155" font-family="ui-monospace, Consolas, monospace">M${idx + 1} (40mm)</text>
      `).join('');

      netSvg = `
        <!-- Đường cắt bao ngoài lục giác + 3 tai đáy -->
        <path d="M20 32 H260 L274 40 V134 L260 142 H220 L215 162 H185 L180 142 H140 L135 162 H105 L100 142 H60 L55 162 H25 L20 142 Z" fill="#fafafa" stroke="#0f172a" stroke-width="0.75"/>
        <!-- Đường gấp nếp (nét đứt xanh) -->
        <g stroke="#0369a1" stroke-width="0.55" stroke-dasharray="3 2">
          <line x1="60" y1="32" x2="60" y2="142"/>
          <line x1="100" y1="32" x2="100" y2="142"/>
          <line x1="140" y1="32" x2="140" y2="142"/>
          <line x1="180" y1="32" x2="180" y2="142"/>
          <line x1="220" y1="32" x2="220" y2="142"/>
          <line x1="260" y1="32" x2="260" y2="142"/>
          <line x1="20" y1="142" x2="60" y2="142"/>
          <line x1="100" y1="142" x2="140" y2="142"/>
          <line x1="180" y1="142" x2="220" y2="142"/>
        </g>
        <!-- Hoa văn cắt hình thoi + khe sáng trên 6 mặt -->
        ${slits}
        <!-- Lỗ khoét đặt cảm biến LDR (Ø12 mm) trên Mặt 1 -->
        <circle cx="40" cy="128" r="6" fill="#fef3c7" stroke="#dc2626" stroke-width="0.7"/>
        <line x1="36" y1="128" x2="44" y2="128" stroke="#dc2626" stroke-width="0.35"/>
        <line x1="40" y1="124" x2="40" y2="132" stroke="#dc2626" stroke-width="0.35"/>
        <text x="40" y="139" text-anchor="middle" font-size="2.9" font-weight="700" fill="#dc2626">LỖ LDR (Ø12mm)</text>
        <g font-size="3" fill="#334155" text-anchor="middle" font-family="ui-monospace, Consolas, monospace">
          <text x="120" y="155">TAI GẤP ĐÁY</text>
          <text x="200" y="155">TAI GẤP ĐÁY</text>
          <text x="267" y="88" transform="rotate(-90 267 88)">TAI DÁN KEO (14mm)</text>
          <text x="14" y="88" transform="rotate(-90 14 88)">CHIỀU CAO 110 mm</text>
        </g>
      `;
    }

    return `
      <svg class="tpl-svg" viewBox="0 0 297 210" xmlns="${SVG_NS}" role="img" aria-label="${title}">
        <rect x="6" y="6" width="285" height="198" fill="#ffffff" stroke="#cbd5e1" stroke-width="0.5"/>
        <!-- Khung tiêu đề kỹ thuật -->
        <text x="12" y="14.5" font-size="4.6" font-weight="800" fill="#0f172a" font-family="system-ui, sans-serif">BẢN RẬP CẮT CHAO ĐÈN CARTON — ${title}</text>
        <text x="285" y="14.5" text-anchor="end" font-size="3.4" fill="#475569" font-family="system-ui, sans-serif">Nhóm: ${group} · Lớp: ${cls} · Ngày: ${dateStr}</text>
        <line x1="12" y1="17.5" x2="285" y2="17.5" stroke="#0f172a" stroke-width="0.4"/>

        ${netSvg}

        <!-- Chú giải kỹ thuật & Thước kiểm tra tỉ lệ 1:1 (50 mm) -->
        <line x1="12" y1="188" x2="285" y2="188" stroke="#cbd5e1" stroke-width="0.4"/>
        <g font-size="3.3" fill="#0f172a" font-family="system-ui, sans-serif">
          <line x1="14" y1="195" x2="28" y2="195" stroke="#0f172a" stroke-width="0.8"/>
          <text x="31" y="196.2">Đường cắt (nét liền)</text>

          <line x1="74" y1="195" x2="88" y2="195" stroke="#0369a1" stroke-width="0.7" stroke-dasharray="3 2"/>
          <text x="91" y="196.2">Đường gấp nếp (nét đứt)</text>

          <circle cx="144" cy="195" r="2.8" fill="#fef3c7" stroke="#dc2626" stroke-width="0.6"/>
          <text x="150" y="196.2" fill="#dc2626">Lỗ khoét cảm biến LDR (Ø12 mm)</text>
        </g>

        <!-- Thước 50 mm để kiểm tra máy in có đúng tỉ lệ 100% không -->
        <g font-family="ui-monospace, Consolas, monospace" font-size="3" fill="#334155">
          <line x1="230" y1="196" x2="280" y2="196" stroke="#0f172a" stroke-width="0.6"/>
          <line x1="230" y1="193.5" x2="230" y2="198.5" stroke="#0f172a" stroke-width="0.6"/>
          <line x1="255" y1="194.5" x2="255" y2="197.5" stroke="#0f172a" stroke-width="0.5"/>
          <line x1="280" y1="193.5" x2="280" y2="198.5" stroke="#0f172a" stroke-width="0.6"/>
          <text x="255" y="192.5" text-anchor="middle">Thước chuẩn: 50 mm (Tỉ lệ A4 1:1)</text>
        </g>
      </svg>
    `;
  }

  function renderTemplateModal() {
    document.querySelectorAll('.tpl-choices .rpill').forEach((btn) => {
      btn.setAttribute('aria-pressed', String(btn.dataset.tpl === state.templateType));
    });
    $('#templateSheet').innerHTML = buildCartonTemplateSvg(state.templateType);
  }

  function openTemplateModal() {
    sound.click();
    markExported();
    renderTemplateModal();
    const dlg = $('#templateDialog');
    if (typeof dlg.showModal === 'function') dlg.showModal();
    else dlg.setAttribute('open', '');
  }

  // --- 4. Poster Trưng Bày Sản Phẩm Song Ngữ (Anh - Việt) trên HTML5 Canvas A4 ---
  function rrect(ctx, x, y, w, h, r) {
    const rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
  }

  function wrapLines(ctx, text, maxW, maxLines = 2) {
    const words = String(text || '').trim().split(/\s+/).filter(Boolean);
    if (!words.length) return [''];
    const lines = [];
    let line = words[0];
    for (let i = 1; i < words.length; i++) {
      const test = `${line} ${words[i]}`;
      if (ctx.measureText(test).width <= maxW) {
        line = test;
      } else {
        lines.push(line);
        line = words[i];
        if (lines.length === maxLines - 1) {
          const rest = [line, ...words.slice(i + 1)].join(' ');
          let trimmed = rest;
          while (trimmed.length > 3 && ctx.measureText(`${trimmed}…`).width > maxW) {
            trimmed = trimmed.slice(0, -1);
          }
          lines.push(trimmed === rest ? rest : `${trimmed}…`);
          return lines;
        }
      }
    }
    lines.push(line);
    return lines;
  }

  function drawSectionCard(ctx, x, y, w, h, headerBg, headerTitle, rightPill = '') {
    rrect(ctx, x, y, w, h, 20);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#cbd5e1';
    ctx.stroke();

    // Thanh tiêu đề khối
    ctx.save();
    rrect(ctx, x, y, w, h, 20);
    ctx.clip();
    ctx.fillStyle = headerBg;
    ctx.fillRect(x, y, w, 54);
    ctx.restore();

    ctx.fillStyle = '#ffffff';
    ctx.font = '700 21px system-ui, Segoe UI, Roboto, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(headerTitle, x + 26, y + 27);

    if (rightPill) {
      ctx.font = '700 18px ui-monospace, Consolas, monospace';
      const pw = ctx.measureText(rightPill).width + 30;
      rrect(ctx, x + w - pw - 20, y + 11, pw, 32, 16);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.fillText(rightPill, x + w - pw / 2 - 20, y + 27);
      ctx.textAlign = 'left';
    }
  }

  function drawPosterCanvas() {
    const canvas = $('#posterCanvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const W = 1240;
    const H = 1754;
    const M = 56;
    const CW = W - M * 2;

    const group = $('#groupName').value.trim() || 'Nhóm STEM';
    const cls = $('#className').value.trim() || 'Chưa nhập lớp';
    const dateStr = new Date().toLocaleDateString('vi-VN');
    const product = $('#posterProduct').value.trim() || 'Eco-Guard Night Light • Đèn ngủ tái chế thông minh';
    const members = $('#posterMembers').value.trim() || 'Chưa nhập danh sách thành viên nhóm';
    const slogan = $('#posterSlogan').value.trim() || 'Save Energy, Light Up Green • Tái chế thông minh, tiết kiệm năng lượng';

    const circuit = evaluateCircuit();
    const ldrPin = circuit.wiredComplete ? circuit.wiredLdrPin : state.codeLdrPin;
    const ledPin = circuit.wiredComplete ? circuit.wiredLedPin : state.codeLedPin;
    const cutoff = thresholdToLightPct(state.threshold);
    const practiceScore = Math.max(0, 10 - state.hintCount);

    // 1. Nền A4 sáng hiện đại dễ in màu
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 0, W, H);
    rrect(ctx, 22, 22, W - 44, H - 44, 26);
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#cbd5e1';
    ctx.stroke();

    // 2. HEADER POSTER
    const hy = 50;
    const hh = 282;
    ctx.save();
    rrect(ctx, M, hy, CW, hh, 24);
    const hGrad = ctx.createLinearGradient(M, hy, M + CW, hy + hh);
    hGrad.addColorStop(0, '#0f172a');
    hGrad.addColorStop(0.65, '#134e4a');
    hGrad.addColorStop(1, '#0f766e');
    ctx.fillStyle = hGrad;
    ctx.fill();
    ctx.clip();

    // Họa tiết ánh sáng tròn trang trí góc phải header
    const glow = ctx.createRadialGradient(M + CW - 90, hy + 85, 10, M + CW - 90, hy + 85, 210);
    glow.addColorStop(0, 'rgba(253, 224, 71, 0.38)');
    glow.addColorStop(1, 'rgba(253, 224, 71, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(M + CW - 320, hy - 40, 360, 320);
    ctx.restore();

    // Huy hiệu STEM EXHIBITION SHOWCASE
    rrect(ctx, M + 32, hy + 28, 565, 36, 18);
    ctx.fillStyle = '#f59e0b';
    ctx.fill();
    ctx.fillStyle = '#0f172a';
    ctx.font = '800 17px system-ui, Segoe UI, Roboto, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('STEM EXHIBITION SHOWCASE  •  ESP32 SMART LIGHT', M + 52, hy + 46);

    // Tên sản phẩm nổi bật
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 40px system-ui, Segoe UI, Roboto, sans-serif';
    const prodLines = wrapLines(ctx, product, CW - 76, 2);
    prodLines.forEach((ln, idx) => {
      ctx.fillText(ln, M + 32, hy + 106 + idx * 48);
    });

    // Khẩu hiệu / Ý tưởng thiết kế
    const sloganY = hy + (prodLines.length > 1 ? 202 : 168);
    ctx.fillStyle = '#bae6fd';
    ctx.font = 'italic 21px system-ui, Segoe UI, Roboto, sans-serif';
    const slogLines = wrapLines(ctx, `“${slogan}”`, CW - 76, 2);
    slogLines.forEach((ln, idx) => {
      ctx.fillText(ln, M + 32, sloganY + idx * 28);
    });

    // Thanh thông tin nhóm & lớp ở đáy Header
    ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
    rrect(ctx, M + 32, hy + hh - 48, CW - 64, 34, 10);
    ctx.fill();
    ctx.fillStyle = '#f8fafc';
    ctx.font = '600 18px system-ui, Segoe UI, Roboto, sans-serif';
    ctx.fillText(`Group / Nhóm: ${group}    |    Class / Lớp: ${cls}    |    Date: ${dateStr}`, M + 48, hy + hh - 31);

    // 3. KHỐI 1 — NGUYÊN LÝ & THUẬT TOÁN (PRINCIPLE & LOGIC)
    const b1y = 358;
    const b1h = 336;
    drawSectionCard(ctx, M, b1y, CW, b1h, '#0f766e', '01   PRINCIPLE & LOGIC  •  NGUYÊN LÝ & THUẬT TOÁN');

    const subW = (CW - 72) / 2;
    const subY = b1y + 74;
    const subH = 240;

    // Thẻ trái: Vật lí (Mạch chia áp 3.3V)
    rrect(ctx, M + 24, subY, subW, subH, 16);
    ctx.fillStyle = '#f0fdfa';
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = '#99f6e4';
    ctx.stroke();

    ctx.fillStyle = '#0f766e';
    ctx.font = '800 19px system-ui, Segoe UI, Roboto, sans-serif';
    ctx.fillText('Physics · Voltage Divider (Mạch chia áp 3,3V)', M + 44, subY + 32);

    rrect(ctx, M + 44, subY + 58, subW - 40, 56, 12);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.strokeStyle = '#5eead4';
    ctx.stroke();
    ctx.fillStyle = '#0f172a';
    ctx.font = '700 20px ui-monospace, Consolas, monospace';
    ctx.fillText('V_AO = 3.3V × 10kΩ ÷ (10kΩ + R_LDR)', M + 60, subY + 86);

    ctx.fillStyle = '#1e293b';
    ctx.font = '600 17px system-ui, Segoe UI, Roboto, sans-serif';
    ctx.fillText('• EN: Darker room → Higher R_LDR → Lower ADC', M + 44, subY + 146);
    ctx.fillText('• VI: Trời càng tối → R_LDR tăng (tới 100 kΩ)', M + 44, subY + 178);
    ctx.fillStyle = '#475569';
    ctx.font = '500 16px system-ui, Segoe UI, Roboto, sans-serif';
    ctx.fillText('       → Điện áp AO & analogRead càng giảm.', M + 44, subY + 206);

    // Thẻ phải: Thuật toán & Toán học
    const rx = M + 48 + subW;
    rrect(ctx, rx, subY, subW, subH, 16);
    ctx.fillStyle = '#fffbeb';
    ctx.fill();
    ctx.strokeStyle = '#fde68a';
    ctx.stroke();

    ctx.fillStyle = '#b45309';
    ctx.font = '800 19px system-ui, Segoe UI, Roboto, sans-serif';
    ctx.fillText('Logic · Decision Rule (Điều kiện bật đèn)', rx + 20, subY + 32);

    rrect(ctx, rx + 20, subY + 58, subW - 40, 56, 12);
    ctx.fillStyle = '#0f172a';
    ctx.fill();
    ctx.fillStyle = '#fde047';
    ctx.font = '700 20px ui-monospace, Consolas, monospace';
    ctx.fillText(`If analogRead(GPIO ${ldrPin}) < ${state.threshold} → LED ON`, rx + 34, subY + 86);

    ctx.fillStyle = '#1e293b';
    ctx.font = '600 17px system-ui, Segoe UI, Roboto, sans-serif';
    ctx.fillText(`• EN: Auto turns LED ON when light < ${cutoff}%`, rx + 20, subY + 146);
    ctx.fillText(`• VI: Đèn tự động BẬT khi ánh sáng < ${cutoff}%`, rx + 20, subY + 178);
    ctx.fillStyle = '#475569';
    ctx.font = '500 16px system-ui, Segoe UI, Roboto, sans-serif';
    ctx.fillText(`       (Threshold = ${state.threshold} trên thang 0 – 4095).`, rx + 20, subY + 206);

    // 4. KHỐI 2 — SƠ ĐỒ CHÂN PHẦN CỨNG (HARDWARE PINOUT)
    const b2y = 720;
    const b2h = 316;
    drawSectionCard(ctx, M, b2y, CW, b2h, '#0369a1', '02   HARDWARE PINOUT  •  SƠ ĐỒ CHÂN PHẦN CỨNG');

    const resShort = state.resistor === '220'
      ? '220 Ω'
      : state.resistor === '10k'
        ? '10 kΩ'
        : state.resistor === 'none'
          ? '0 Ω (None)'
          : 'Chưa chọn';
    const resSub = state.resistor === '220'
      ? 'Standard • Chuẩn'
      : state.resistor === '10k'
        ? 'Dim 20% • Sáng mờ'
        : state.resistor === 'none'
          ? 'Overcurrent Risk'
          : 'Not selected';
    const specs = [
      { k: 'CONTROLLER', v: 'ESP32', s1: 'ESP32-WROOM-32', s2: '3.3V · 12-bit ADC', bg: '#f8fafc', bd: '#cbd5e1', vc: '#0f172a' },
      { k: 'SENSOR PIN (LDR)', v: `GPIO ${ldrPin}`, s1: 'ADC1 Input-Only', s2: 'Reads Analog AO', bg: '#f0f9ff', bd: '#bae6fd', vc: '#0369a1' },
      { k: 'LED PIN (ANODE +)', v: `GPIO ${ledPin}`, s1: 'GPIO / Output', s2: 'Digital HIGH / LOW', bg: '#f0fdf4', bd: '#bbf7d0', vc: '#15803d' },
      { k: 'RESISTOR', v: resShort, s1: resSub, s2: 'Series with LED', bg: '#fffbeb', bd: '#fde68a', vc: '#b45309' }
    ];

    const tileGap = 18;
    const tileW = (CW - 48 - tileGap * 3) / 4;
    const tileY = b2y + 74;
    specs.forEach((sp, i) => {
      const tx = M + 24 + i * (tileW + tileGap);
      rrect(ctx, tx, tileY, tileW, 158, 14);
      ctx.fillStyle = sp.bg;
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = sp.bd;
      ctx.stroke();

      ctx.fillStyle = '#475569';
      ctx.font = '700 14px system-ui, Segoe UI, Roboto, sans-serif';
      ctx.fillText(sp.k, tx + 18, tileY + 28);

      ctx.fillStyle = sp.vc;
      ctx.font = '800 32px ui-monospace, Consolas, monospace';
      ctx.fillText(sp.v, tx + 18, tileY + 76);

      ctx.fillStyle = '#1e293b';
      ctx.font = '600 15px system-ui, Segoe UI, Roboto, sans-serif';
      ctx.fillText(sp.s1, tx + 18, tileY + 114);
      ctx.fillStyle = '#64748b';
      ctx.font = '500 14px system-ui, Segoe UI, Roboto, sans-serif';
      ctx.fillText(sp.s2, tx + 18, tileY + 138);
    });

    // Dòng tổng kết phần cứng & đồng bộ Code
    rrect(ctx, M + 24, b2y + 248, CW - 48, 48, 12);
    ctx.fillStyle = '#f1f5f9';
    ctx.fill();
    const syncText = circuit.codeSynced
      ? 'Verified & Synced (Mạch & Code khớp 5/5)'
      : state.mode === 'teacher'
        ? 'Demo Mode (Chế độ trình chiếu)'
        : `Breadboard: ${circuit.correct}/5 wires`;
    ctx.fillStyle = '#0f172a';
    ctx.font = '600 17px system-ui, Segoe UI, Roboto, sans-serif';
    ctx.fillText(`Hardware Status: ${syncText}`, M + 42, b2y + 272);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#0f766e';
    ctx.font = '700 17px ui-monospace, Consolas, monospace';
    ctx.fillText(`Practice: ${practiceScore}/10  •  Debug: ${state.debugSolvedCount > 0 ? 'PASSED' : 'PENDING'}`, M + CW - 42, b2y + 272);
    ctx.textAlign = 'left';

    // 5. KHỐI 3 — THUẬT NGỮ CHUYÊN NGÀNH (STEM VOCABULARY)
    const b3y = 1062;
    const b3h = 468;
    drawSectionCard(
      ctx,
      M,
      b3y,
      CW,
      b3h,
      '#15803d',
      '03   STEM VOCABULARY  •  THUẬT NGỮ CHUYÊN NGÀNH',
      `SCORE: ${state.matched.size}/${TERMS.length}`
    );

    const vColW = (CW - 72) / 2;
    const vRowH = 84;
    const vGapY = 12;
    const vStartY = b3y + 72;

    TERMS.forEach((t, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const vx = M + 24 + col * (vColW + 24);
      const vy = vStartY + row * (vRowH + vGapY);
      const mastered = state.matched.has(t.id);

      rrect(ctx, vx, vy, vColW, vRowH, 12);
      ctx.fillStyle = mastered ? '#f0fdf4' : '#f8fafc';
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = mastered ? '#86efac' : '#e2e8f0';
      ctx.stroke();

      ctx.fillStyle = '#0f172a';
      ctx.font = '800 20px ui-monospace, Consolas, monospace';
      ctx.fillText(t.en, vx + 18, vy + 26);

      if (mastered) {
        ctx.fillStyle = '#15803d';
        ctx.font = '700 15px system-ui, Segoe UI, Roboto, sans-serif';
        ctx.textAlign = 'right';
        ctx.fillText('✓ Mastered', vx + vColW - 16, vy + 26);
        ctx.textAlign = 'left';
      }

      ctx.fillStyle = '#334155';
      ctx.font = '500 15px system-ui, Segoe UI, Roboto, sans-serif';
      const vLines = wrapLines(ctx, t.vi, vColW - 36, 2);
      vLines.forEach((ln, li) => {
        ctx.fillText(ln, vx + 18, vy + 52 + li * 20);
      });
    });

    // Ô thứ 8: Tổng kết thành tích STEM của nhóm
    const ax = M + 48 + vColW;
    const ay = vStartY + 3 * (vRowH + vGapY);
    rrect(ctx, ax, ay, vColW, vRowH, 12);
    ctx.fillStyle = '#0f172a';
    ctx.fill();
    ctx.fillStyle = '#fde047';
    ctx.font = '700 16px system-ui, Segoe UI, Roboto, sans-serif';
    ctx.fillText('LAB ACHIEVEMENTS • THÀNH TÍCH THỰC HÀNH', ax + 18, ay + 28);
    ctx.fillStyle = '#e2e8f0';
    ctx.font = '600 16px ui-monospace, Consolas, monospace';
    ctx.fillText(
      `Missions: ${state.completedMissions.size}/3  ·  Data: ${state.samples.length} rows  ·  Vocab: ${state.matched.size}/7`,
      ax + 18,
      ay + 58
    );

    // 6. FOOTER POSTER
    const fy = 1554;
    const fh = 148;
    rrect(ctx, M, fy, CW, fh, 18);
    ctx.fillStyle = '#f1f5f9';
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = '#cbd5e1';
    ctx.stroke();

    ctx.fillStyle = '#0f766e';
    ctx.font = '800 16px system-ui, Segoe UI, Roboto, sans-serif';
    ctx.fillText('TEAM MEMBERS  •  THÀNH VIÊN NHÓM', M + 26, fy + 30);

    ctx.fillStyle = '#0f172a';
    ctx.font = '700 22px system-ui, Segoe UI, Roboto, sans-serif';
    const memLines = wrapLines(ctx, members, CW - 52, 2);
    memLines.forEach((ln, idx) => {
      ctx.fillText(ln, M + 26, fy + 64 + idx * 30);
    });

    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(M + 26, fy + fh - 38);
    ctx.lineTo(M + CW - 26, fy + fh - 38);
    ctx.stroke();

    ctx.fillStyle = '#475569';
    ctx.font = '600 16px system-ui, Segoe UI, Roboto, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Designed with Virtual IoT Lab  •  Chuyên đề 3 STEM', W / 2, fy + fh - 18);
    ctx.textAlign = 'left';
  }

  function openPosterModal() {
    sound.click();
    markExported();
    drawPosterCanvas();
    const dlg = $('#posterDialog');
    if (typeof dlg.showModal === 'function') dlg.showModal();
    else dlg.setAttribute('open', '');
  }

  function downloadPosterPng() {
    drawPosterCanvas();
    const canvas = $('#posterCanvas');
    const fileName = `Poster_STEM_${sanitizeFilename($('#groupName').value.trim())}.png`;
    const a = document.createElement('a');
    a.href = canvas.toDataURL('image/png');
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    sound.ting();
    showToast(`Đã tải Poster trưng bày ${fileName}`);
  }

  function hydrateLoadedUi() {
    $('#groupName').value = state.groupName;
    $('#className').value = state.className;
    $('#light').value = String(state.light);
    $('#threshold').value = String(state.threshold);
    if (state.activeDebugBug) {
      const banner = $('#debugBanner');
      banner.hidden = false;
      banner.classList.remove('is-solved');
    }
  }

  loadProgress();
  hydrateLoadedUi();
  initPinButtons();
  init3dScenes();
  initTabs();
  bindEvents();
  state.viOrder = shuffle(TERMS);
  renderEnglish();
  renderSamples();
  render();
  setInterval(samplePlotterTick, 180);
  window.addEventListener('resize', () => {
    paintPlotter();
    wiring3d?.resize();
    room3d?.resize();
  });
