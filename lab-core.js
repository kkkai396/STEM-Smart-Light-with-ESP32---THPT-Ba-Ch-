// Lõi dữ liệu, trạng thái, vật lí, chẩn đoán mạch, chấm điểm nhiệm vụ & lưu trữ (DOM-free ES Module)

export const STORAGE_KEY = 'stem-smart-light-esp32-v1';

export const PINS = {
  'ldr-vcc': { side: 'part', label: 'LDR VCC' },
  'ldr-gnd': { side: 'part', label: 'LDR GND' },
  'ldr-ao':  { side: 'part', label: 'LDR AO' },
  'led-pos': { side: 'part', label: 'LED Anode (+)' },
  'led-neg': { side: 'part', label: 'LED Cathode (−)' },
  'esp-3v3': { side: 'esp',  label: 'ESP32 3V3',     short: '3V3',     spec: 'Nguồn 3.3V',       kind: 'pwr', gpio: null },
  'esp-gnd': { side: 'esp',  label: 'ESP32 GND',     short: 'GND',     spec: 'Nối đất',          kind: 'pwr', gpio: null },
  'esp-34':  { side: 'esp',  label: 'ESP32 GPIO 34', short: 'GPIO 34', spec: 'ADC1 - Input Only', kind: 'adc', gpio: 34 },
  'esp-35':  { side: 'esp',  label: 'ESP32 GPIO 35', short: 'GPIO 35', spec: 'ADC1 - Input Only', kind: 'adc', gpio: 35 },
  'esp-2':   { side: 'esp',  label: 'ESP32 GPIO 2',  short: 'GPIO 2',  spec: 'GPIO / Output',    kind: 'out', gpio: 2 },
  'esp-4':   { side: 'esp',  label: 'ESP32 GPIO 4',  short: 'GPIO 4',  spec: 'GPIO / Output',    kind: 'out', gpio: 4 }
};

export const VALID_RULES = {
  'ldr-vcc': { allowed: ['esp-3v3'],          color: '#ef4444', colorName: 'Đỏ',      text: 'LDR VCC → 3V3' },
  'ldr-gnd': { allowed: ['esp-gnd'],          color: '#334155', colorName: 'Đen',     text: 'LDR GND → GND' },
  'ldr-ao':  { allowed: ['esp-34', 'esp-35'], color: '#facc15', colorName: 'Vàng',    text: 'LDR AO → GPIO 34 hoặc 35' },
  'led-pos': { allowed: ['esp-2', 'esp-4'],   color: '#22c55e', colorName: 'Xanh lá', text: 'LED+ → GPIO 2 hoặc 4' },
  'led-neg': { allowed: ['esp-gnd'],          color: '#334155', colorName: 'Đen',     text: 'LED− → GND' }
};

export const RESISTOR_META = {
  none: { label: 'Không dùng trở', tag: '0 Ω (Nguy hiểm)', bands: null },
  '220': { label: '220 Ω (Chuẩn)', tag: '220 Ω', bands: ['#dc2626', '#dc2626', '#92400e'] },
  '10k': { label: '10 kΩ (Sáng yếu ~20% minh họa)', tag: '10 kΩ', bands: ['#92400e', '#0f172a', '#ea580c'] }
};

export const TERMS = [
  { id: 'esp32',     en: 'ESP32',     vi: 'Vi điều khiển trung tâm đọc cảm biến và điều khiển LED' },
  { id: 'pinout',    en: 'Pinout',    vi: 'Sơ đồ bố trí chức năng các chân cắm trên bo mạch' },
  { id: 'gnd',       en: 'GND',       vi: 'Chân nối đất (cực âm 0 V) khép kín mạch điện' },
  { id: 'vcc',       en: 'VCC',       vi: 'Chân cấp nguồn dương (3,3 V) cho cảm biến hoạt động' },
  { id: 'sensor',    en: 'Sensor',    vi: 'Cảm biến quang trở đo cường độ ánh sáng môi trường' },
  { id: 'threshold', en: 'Threshold', vi: 'Giá trị ngưỡng so sánh để quyết định bật hoặc tắt đèn' },
  { id: 'led',       en: 'LED',       vi: 'Điốt phát quang tạo ánh sáng vàng ấm cho chao đèn' }
];

export const MISSIONS = {
  free: {
    title: 'Tự do khám phá',
    desc: 'Tự đọc thông số chân ESP32, chọn điện trở hạn dòng, lắp mạch Breadboard và đồng bộ chân GPIO trong Code.'
  },
  m1: {
    title: 'Nhiệm vụ 1: Đèn ngủ ban đêm',
    desc: 'Cài ngưỡng sao cho đèn chỉ bật khi phòng tối hẳn (ngưỡng 820 – 1060, tương ứng khoảng 20% – 27% ánh sáng) và hệ thống đã đồng bộ.'
  },
  m2: {
    title: 'Nhiệm vụ 2: Đèn học chống cận',
    desc: 'Cài ngưỡng sao cho đèn bật ngay khi trời bắt đầu chạng vạng (ngưỡng 2050 – 2450, tương ứng khoảng 50% – 59% ánh sáng) và hệ thống đã đồng bộ.'
  },
  m3: {
    title: 'Nhiệm vụ 3: Cảm biến vật cản',
    desc: 'Giữ ánh sáng phòng 80%, chọn ngưỡng hợp lý (giữa 750 – 3150) rồi bấm "Thử che tay (15%)" để kiểm chứng đèn báo sáng.'
  }
};

export const DEBUG_CASES = [
  {
    id: 'missing_gnd',
    name: 'Quên nối dây GND chung cho cảm biến',
    wires: { 'ldr-vcc': 'esp-3v3', 'ldr-ao': 'esp-34', 'led-pos': 'esp-2', 'led-neg': 'esp-gnd' },
    codeLdrPin: 34,
    codeLedPin: 2,
    resistor: '220'
  },
  {
    id: 'input_only',
    name: 'Cắm nhầm LED+ vào chân Input-only (GPIO 35)',
    wires: { 'ldr-vcc': 'esp-3v3', 'ldr-gnd': 'esp-gnd', 'ldr-ao': 'esp-34', 'led-pos': 'esp-35', 'led-neg': 'esp-gnd' },
    codeLdrPin: 34,
    codeLedPin: 35,
    resistor: '220'
  },
  {
    id: 'pin_mismatch',
    name: 'Lệch số chân GPIO giữa mạch thật và phần mềm',
    wires: { 'ldr-vcc': 'esp-3v3', 'ldr-gnd': 'esp-gnd', 'ldr-ao': 'esp-35', 'led-pos': 'esp-4', 'led-neg': 'esp-gnd' },
    codeLdrPin: 34,
    codeLedPin: 2,
    resistor: '220'
  }
];

export const MILESTONES = {
  circuit_sync: {
    title: 'Hoàn thành mạch & đồng bộ Code (5/5)',
    learned: 'Bạn vừa kết hợp đúng nguồn 3,3 V, đất chung, ADC1, ngõ ra Output và khai báo khớp chân trong chương trình.'
  },
  m1: {
    title: 'Đạt Nhiệm vụ 1: Đèn ngủ ban đêm',
    learned: 'Bạn đã biết chọn ngưỡng threshold thấp để đèn chỉ bật khi phòng thực sự tối hẳn.'
  },
  m2: {
    title: 'Đạt Nhiệm vụ 2: Đèn học chống cận',
    learned: 'Bạn đã hiệu chỉnh ngưỡng cao hơn để đèn tự bật sớm ngay khi trời bắt đầu chạng vạng.'
  },
  m3: {
    title: 'Đạt Nhiệm vụ 3: Cảm biến vật cản',
    learned: 'Bạn đã chọn ngưỡng nằm giữa trạng thái sáng (80%) và bị che (15%) để phát hiện vật cản.'
  },
  debug: {
    title: 'Vượt qua Thử thách Sửa lỗi mạch (Debug)',
    learned: 'Bạn đã kết hợp quan sát sơ đồ Breadboard, đồ thị Serial Plotter và Code để khoanh vùng và sửa lỗi.'
  },
  vocab: {
    title: 'Làm chủ 7/7 thuật ngữ phần cứng Tiếng Anh',
    learned: 'Bạn đã nắm vững các từ khóa cốt lõi của mạch ESP32: ESP32, Pinout, GND, VCC, Sensor, Threshold, LED.'
  }
};

export const state = {
  groupName: '',
  className: '',
  mode: 'student',
  soundOn: true,
  light: 60,
  threshold: 2000,
  wires: {},           // partPinId -> espPinId
  resistor: null,      // null | 'none' | '220' | '10k'
  resistorChosen: false,
  ledBurned: false,
  codeLdrPin: 34,
  codeLedPin: 2,
  hintCount: 0,
  hintOpen: false,
  activeDebugBug: null,
  lastDebugId: null,
  debugSolvedCount: 0,
  selectedPin: null,
  selectedEn: null,
  matched: new Set(),
  viOrder: [],
  mission: 'free',
  completedMissions: new Set(),
  m3Covered: false,
  wasSystemReady: false,
  wasShort: false,
  wasInputOnly: false,
  samples: [],         // Mẫu đo của Học sinh (lưu localStorage)
  teacherSamples: [],  // Mẫu đo của Giáo viên (chỉ tạm trong phiên, không lưu)
  templateType: 'rect',
  celebrated: new Set(),
  exportedAny: false,
  runTested: false,
  guideOpen: true
};

export function getResistorLabel(res = state.resistor) {
  return res && RESISTOR_META[res] ? RESISTOR_META[res].label : 'Chưa chọn';
}

export function getEffectiveResistor() {
  if (state.resistor && RESISTOR_META[state.resistor]) return state.resistor;
  return state.mode === 'teacher' ? '220' : null;
}

// Nguồn dữ liệu 5 dòng dây nối dùng chung cho ảnh PNG 2D và Phiếu báo cáo
export function getWireTableRows(wires = state.wires) {
  return Object.entries(VALID_RULES).map(([partId, rule]) => {
    const espId = wires[partId] || null;
    const valid = Boolean(espId && rule.allowed.includes(espId));
    return {
      partId,
      partLabel: PINS[partId].label,
      espId,
      espLabel: espId ? PINS[espId].label : 'Chưa nối',
      colorHex: !espId ? null : (valid ? rule.color : '#ef4444'),
      colorName: !espId ? 'Chưa nối' : (valid ? rule.colorName : 'Đỏ (Nối sai)'),
      connected: Boolean(espId),
      valid
    };
  });
}

// --- Helpers & Physics ---
export const fmtVi = (n, digits = 1) => n.toFixed(digits).replace('.', ',');

export function calcPhysics(lightPct) {
  const p = lightPct / 100;
  const rKohm = 100 * Math.pow(0.01, p); // 100 kΩ (tối) -> 1 kΩ (sáng)
  const vOut = (3.3 * 10) / (10 + rKohm);
  const adc = Math.round((vOut / 3.3) * 4095);
  return { p, rKohm, vOut, adc };
}

export function thresholdToLightPct(thr) {
  if (thr <= 372) return 0;
  if (thr >= 3723) return 100;
  const r = 10 * (4095 / thr - 1);
  const p = (2 - Math.log10(Math.max(0.01, r))) / 2;
  return Math.round(Math.min(1, Math.max(0, p)) * 100);
}

export function lightText(pct) {
  if (pct <= 15) return 'Tối mịt';
  if (pct <= 35) return 'Chập tối';
  if (pct <= 65) return 'Ánh sáng vừa';
  if (pct <= 85) return 'Trời sáng';
  return 'Nắng gắt';
}

export function sanitizeFilename(raw) {
  const clean = String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/gi, 'd')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return clean || 'Nhom_STEM';
}

export function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[ch]));
}

// --- Chẩn đoán nguyên nhân nối sai (không tiết lộ thẳng chân đúng) ---
export function diagnoseWire(partId, espId) {
  if (VALID_RULES[partId]?.allowed.includes(espId)) return null;
  const isGpio = espId === 'esp-34' || espId === 'esp-35' || espId === 'esp-2' || espId === 'esp-4';
  const partName = PINS[partId].label;
  const espName = PINS[espId].label;

  if (partId === 'ldr-vcc' && espId === 'esp-gnd') {
    return {
      where: `Nối sai nguồn (${partName} → ${espName})`,
      why: 'Cảm biến bị cấp nguồn sai mốc điện áp (cực nguồn cắm vào cực đất).',
      hint: 'Hãy xem lại chân cấp nguồn dương trên bảng thông số ESP32.'
    };
  }
  if (partId === 'ldr-gnd' && espId === 'esp-3v3') {
    return {
      where: `Nối sai nguồn (${partName} → ${espName})`,
      why: 'Chân đất của cảm biến đang nhận điện áp dương nên cảm biến bị cấp nguồn ngược.',
      hint: 'Hãy tìm chân nối đất mốc 0 V trên bảng thông số ESP32.'
    };
  }
  if (partId === 'ldr-vcc' && isGpio) {
    return {
      where: `Cắm ${partName} vào chân tín hiệu (${espName})`,
      why: 'Chân tín hiệu GPIO không dùng làm nguồn cấp điện cho cảm biến.',
      hint: 'Cảm biến cần lấy điện từ chân nguồn chuyên dụng nào trên bo mạch?'
    };
  }
  if (partId === 'ldr-gnd' && isGpio) {
    return {
      where: `Cắm ${partName} vào chân tín hiệu (${espName})`,
      why: 'Cảm biến không có mốc 0 V chung với bo mạch nên không thể đo đúng điện áp.',
      hint: 'Chân đất của cảm biến cần nối về mốc tham chiếu 0 V nào trên ESP32?'
    };
  }
  if (partId === 'ldr-ao' && (espId === 'esp-3v3' || espId === 'esp-gnd')) {
    return {
      where: `Cắm ${partName} vào chân nguồn/đất (${espName})`,
      why: 'Đây là chân cấp nguồn hoặc nối đất, không phải chân đọc tín hiệu tương tự.',
      hint: 'Cảm biến xuất điện áp biến thiên — hãy tìm chân đọc tín hiệu analog (ADC) trên bảng thông số.'
    };
  }
  if (partId === 'ldr-ao' && (espId === 'esp-2' || espId === 'esp-4')) {
    return {
      where: `Cắm ${partName} vào ${espName} (nhóm ADC2)`,
      why: 'Chân này thuộc bộ ADC2, không đọc analog được khi bật Wi-Fi; bài này yêu cầu nhóm chân ADC1.',
      hint: 'Hãy tra bảng thông số ESP32 để chọn chân thuộc nhóm ADC1.'
    };
  }
  if (partId === 'led-pos' && (espId === 'esp-34' || espId === 'esp-35')) {
    return {
      where: `Cắm ${partName} vào ${espName} (Input-only)`,
      why: 'Chân này chỉ hỗ trợ nhận tín hiệu vào, không xuất được điện áp để làm sáng LED.',
      hint: 'Hãy tra bảng thông số ESP32 để tìm chân có khả năng xuất tín hiệu ngõ ra (Output).'
    };
  }
  if (partId === 'led-pos' && espId === 'esp-3v3') {
    return {
      where: `Cắm ${partName} trực tiếp vào nguồn (${espName})`,
      why: 'Đèn luôn có điện cố định, chương trình không thể điều khiển bật/tắt theo ánh sáng.',
      hint: 'Để code điều khiển được đèn, cực dương LED cần nối vào loại chân nào trên ESP32?'
    };
  }
  if ((partId === 'led-pos' && espId === 'esp-gnd') || (partId === 'led-neg' && espId === 'esp-3v3')) {
    return {
      where: `Cắm ngược cực LED (${partName} → ${espName})`,
      why: 'Cách nối này không tạo ra chiều dòng điện thuận qua điốt để đèn phát sáng.',
      hint: 'Hãy kiểm tra lại chiều dòng điện: cực dương (+) nhận tín hiệu điều khiển, cực âm (−) đi về mốc 0 V.'
    };
  }
  if (partId === 'led-neg' && isGpio) {
    return {
      where: `Cắm ${partName} vào chân tín hiệu (${espName})`,
      why: 'Mạch LED bị thiếu đường hồi dòng trực tiếp về mốc đất 0 V.',
      hint: 'Cực âm Cathode (−) cần nối về chân mốc 0 V nào trên ESP32?'
    };
  }
  return {
    where: `Nối chưa hợp lệ (${partName} → ${espName})`,
    why: 'Chân đích không đúng chức năng điện học của chân linh kiện này.',
    hint: 'Đối chiếu lại chức năng từng chân trong bảng thông số kỹ thuật ESP32.'
  };
}

// --- Circuit & Hardware-Software Sync Evaluation ---
export function evaluateCircuit() {
  let correct = 0;
  const wrong = [];
  const diagnostics = [];
  const missing = [];

  for (const [partId, rule] of Object.entries(VALID_RULES)) {
    const espId = state.wires[partId];
    if (!espId) missing.push(PINS[partId].label);
    else if (rule.allowed.includes(espId)) correct++;
    else {
      wrong.push(`${PINS[partId].label} → ${PINS[espId].label}`);
      const diag = diagnoseWire(partId, espId);
      if (diag) diagnostics.push(diag);
    }
  }

  const shortVcc = state.wires['ldr-vcc'] === 'esp-gnd';
  const shortGnd = state.wires['ldr-gnd'] === 'esp-3v3';
  const isShort = shortVcc || shortGnd;

  const ledEsp = state.wires['led-pos'];
  const ldrEsp = state.wires['ldr-ao'];
  const isInputOnlyErr = ledEsp === 'esp-34' || ledEsp === 'esp-35';
  const isDirectLed3v3 = ledEsp === 'esp-3v3' && state.wires['led-neg'] === 'esp-gnd';

  const wiredLdrPin = ldrEsp ? PINS[ldrEsp].gpio : null;
  const wiredLedPin = ledEsp ? PINS[ledEsp].gpio : null;

  const wiredComplete = correct === 5 && !isShort && !isInputOnlyErr;
  const ldrPowered = state.wires['ldr-vcc'] === 'esp-3v3' && state.wires['ldr-gnd'] === 'esp-gnd';
  const ldrSignalSynced =
    state.mode === 'teacher' ||
    (ldrPowered && (ldrEsp === 'esp-34' || ldrEsp === 'esp-35') && wiredLdrPin === state.codeLdrPin);

  const codeSynced =
    wiredComplete &&
    wiredLdrPin === state.codeLdrPin &&
    wiredLedPin === state.codeLedPin;

  const pinMismatch = wiredComplete && !codeSynced;

  return {
    correct,
    total: 5,
    wiredComplete,
    codeSynced,
    pinMismatch,
    ldrSignalSynced,
    isShort,
    shortPinId: shortVcc ? 'ldr-vcc' : shortGnd ? 'ldr-gnd' : null,
    isInputOnlyErr,
    isDirectLed3v3,
    wiredLdrPin,
    wiredLedPin,
    wrong,
    diagnostics,
    missing
  };
}

// --- Chấm điểm nhiệm vụ (chế độ Giáo viên không được ghi nhận đạt nhiệm vụ) ---
export function evaluateMissionState(systemReady, lampLit) {
  const m = state.mission;
  const t = state.threshold;
  const cutoff = thresholdToLightPct(t);
  const isStudent = state.mode === 'student';
  let passNow = false;
  let statusText = `Ngưỡng hiện tại: ${t} (bật khi ánh sáng < ${cutoff}%).`;

  if (t < 750 || t > 3150) {
    state.m3Covered = false;
  }

  if (m === 'm1') {
    const thrOk = t >= 820 && t <= 1060;
    passNow = isStudent && thrOk && systemReady;
    statusText = `Ngưỡng tối hẳn (820–1060): ${thrOk ? 'Đạt ✓' : `Đang là ${t}`} · Hệ thống: ${systemReady ? 'Sẵn sàng ✓' : 'Chưa đồng bộ'}`;
  } else if (m === 'm2') {
    const thrOk = t >= 2050 && t <= 2450;
    passNow = isStudent && thrOk && systemReady;
    statusText = `Ngưỡng chạng vạng (2050–2450): ${thrOk ? 'Đạt ✓' : `Đang là ${t}`} · Hệ thống: ${systemReady ? 'Sẵn sàng ✓' : 'Chưa đồng bộ'}`;
  } else if (m === 'm3') {
    const thrOk = t >= 750 && t <= 3150;
    if (!thrOk) {
      state.m3Covered = false;
    } else if (isStudent && systemReady && state.light <= 15 && lampLit) {
      state.m3Covered = true;
    }
    passNow = isStudent && thrOk && systemReady && state.m3Covered;
    statusText = `Ngưỡng (750–3150): ${thrOk ? 'Đạt ✓' : `Đang là ${t}`} · Che tay ≤15%: ${state.m3Covered ? 'Đèn đã bật ✓' : 'Chưa thử'}`;
  }

  if (!isStudent && m !== 'free') {
    statusText += ' · Chế độ Giáo viên chỉ trình chiếu, không tính đạt nhiệm vụ.';
  }

  let newlyCompleted = false;
  if (isStudent && m !== 'free' && passNow && !state.completedMissions.has(m)) {
    state.completedMissions.add(m);
    newlyCompleted = true;
  }

  return {
    missionId: m,
    statusText,
    cleared: m !== 'free' && state.completedMissions.has(m),
    newlyCompleted,
    count: state.completedMissions.size
  };
}

// --- Lưu & Khôi phục tiến độ (localStorage bọc try/catch) ---
export function saveProgress() {
  try {
    const data = {
      groupName: state.groupName,
      className: state.className,
      wires: state.wires,
      resistor: state.resistor,
      resistorChosen: state.resistorChosen,
      ledBurned: state.ledBurned,
      codeLdrPin: state.codeLdrPin,
      codeLedPin: state.codeLedPin,
      light: state.light,
      threshold: state.threshold,
      hintCount: state.hintCount,
      completedMissions: [...state.completedMissions],
      m3Covered: state.m3Covered,
      debugSolvedCount: state.debugSolvedCount,
      activeDebugBugId: state.activeDebugBug ? state.activeDebugBug.id : null,
      lastDebugId: state.lastDebugId,
      matched: [...state.matched],
      samples: state.samples,
      celebrated: [...state.celebrated],
      exportedAny: state.exportedAny,
      runTested: state.runTested,
      guideOpen: state.guideOpen
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Bỏ qua nếu trình duyệt chặn localStorage
  }
}

export function loadProgress() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return false;
    const d = JSON.parse(raw);
    if (!d || typeof d !== 'object') return false;
    if (typeof d.groupName === 'string') state.groupName = d.groupName;
    if (typeof d.className === 'string') state.className = d.className;
    if (d.wires && typeof d.wires === 'object') {
      const clean = {};
      for (const [k, v] of Object.entries(d.wires)) {
        if (PINS[k]?.side === 'part' && PINS[v]?.side === 'esp') clean[k] = v;
      }
      state.wires = clean;
    }
    if (d.resistor === null || (d.resistor && RESISTOR_META[d.resistor])) state.resistor = d.resistor;
    if (typeof d.resistorChosen === 'boolean') state.resistorChosen = d.resistorChosen;
    if (typeof d.ledBurned === 'boolean') state.ledBurned = d.ledBurned;
    if ([34, 35, 2, 4].includes(Number(d.codeLdrPin))) state.codeLdrPin = Number(d.codeLdrPin);
    if ([2, 4, 34, 35].includes(Number(d.codeLedPin))) state.codeLedPin = Number(d.codeLedPin);
    if (Number.isFinite(d.light)) state.light = Math.max(0, Math.min(100, Math.round(d.light)));
    if (Number.isFinite(d.threshold)) state.threshold = Math.max(0, Math.min(4095, Math.round(d.threshold)));
    if (Number.isInteger(d.hintCount) && d.hintCount >= 0) state.hintCount = d.hintCount;
    if (Array.isArray(d.completedMissions)) {
      d.completedMissions.forEach((m) => { if (MISSIONS[m] && m !== 'free') state.completedMissions.add(m); });
    }
    if (typeof d.m3Covered === 'boolean') state.m3Covered = d.m3Covered;
    if (Number.isInteger(d.debugSolvedCount) && d.debugSolvedCount >= 0) state.debugSolvedCount = d.debugSolvedCount;
    if (typeof d.lastDebugId === 'string') state.lastDebugId = d.lastDebugId;
    if (typeof d.activeDebugBugId === 'string') {
      const found = DEBUG_CASES.find((c) => c.id === d.activeDebugBugId);
      if (found) state.activeDebugBug = found;
    }
    if (Array.isArray(d.matched)) {
      const validIds = new Set(TERMS.map((t) => t.id));
      d.matched.forEach((id) => { if (validIds.has(id)) state.matched.add(id); });
    }
    if (Array.isArray(d.samples)) state.samples = d.samples.slice(0, 100);
    if (Array.isArray(d.celebrated)) d.celebrated.forEach((id) => state.celebrated.add(id));
    if (typeof d.exportedAny === 'boolean') state.exportedAny = d.exportedAny;
    if (typeof d.runTested === 'boolean') state.runTested = d.runTested;
    if (typeof d.guideOpen === 'boolean') state.guideOpen = d.guideOpen;

    const initCircuit = evaluateCircuit();
    state.wasSystemReady = initCircuit.codeSynced;
    state.wasShort = initCircuit.isShort;
    state.wasInputOnly = initCircuit.isInputOnlyErr;
    return true;
  } catch {
    return false;
  }
}

export function clearProgress() {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Bỏ qua nếu bị chặn
  }
}

