import * as THREE from 'three';
import { OrbitControls } from 'three/addons/OrbitControls.js';
import { PINS, VALID_RULES, RESISTOR_META } from './lab-core.js';

// Tọa độ 3D chuẩn hóa trên mặt Breadboard cho 11 chân cắm
const PIN_POS_3D = {
  'ldr-vcc': new THREE.Vector3(-3.65, 0.56, -0.95),
  'ldr-gnd': new THREE.Vector3(-2.75, 0.56, -0.95),
  'ldr-ao':  new THREE.Vector3(-1.85, 0.56, -0.95),
  'led-pos': new THREE.Vector3(2.15,  0.56, -0.95),
  'led-neg': new THREE.Vector3(3.25,  0.56, -0.95),
  'esp-3v3': new THREE.Vector3(-3.25, 0.62,  0.98),
  'esp-gnd': new THREE.Vector3(-1.95, 0.62,  0.98),
  'esp-34':  new THREE.Vector3(-0.65, 0.62,  0.98),
  'esp-35':  new THREE.Vector3(0.65,  0.62,  0.98),
  'esp-2':   new THREE.Vector3(1.95,  0.62,  0.98),
  'esp-4':   new THREE.Vector3(3.25,  0.62,  0.98)
};

const DEFAULT_CAM_POS = new THREE.Vector3(0.3, 8.2, 7.6);
const DEFAULT_CAM_TARGET = new THREE.Vector3(0, 0.25, 0.1);

function makeCanvasTexture(w, h, drawFn) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  drawFn(ctx, w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function makeLabelPlane(text, subText, fg = '#f8fafc', bg = '#0f172a', w = 1.15, h = 0.44) {
  const tex = makeCanvasTexture(256, 100, (ctx, cw, ch) => {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, cw, ch);
    ctx.strokeStyle = 'rgba(148,163,184,0.45)';
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, cw - 4, ch - 4);
    ctx.fillStyle = fg;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = subText ? 'bold 34px ui-monospace, Consolas, monospace' : 'bold 40px ui-monospace, Consolas, monospace';
    ctx.fillText(text, cw / 2, subText ? 36 : ch / 2);
    if (subText) {
      ctx.fillStyle = '#94a3b8';
      ctx.font = '600 22px ui-monospace, Consolas, monospace';
      ctx.fillText(subText, cw / 2, 74);
    }
  });
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(w, h),
    new THREE.MeshBasicMaterial({ map: tex, transparent: false })
  );
  mesh.rotation.x = -Math.PI / 2;
  return mesh;
}

function buildBreadboardTexture() {
  return makeCanvasTexture(1024, 640, (ctx, w, h) => {
    ctx.fillStyle = '#e7edf4';
    ctx.fillRect(0, 0, w, h);

    // Thanh nguồn trên & dưới
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(28, 36); ctx.lineTo(w - 28, 36); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(28, h - 54); ctx.lineTo(w - 28, h - 54); ctx.stroke();

    ctx.strokeStyle = '#2563eb';
    ctx.beginPath(); ctx.moveTo(28, 62); ctx.lineTo(w - 28, 62); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(28, h - 28); ctx.lineTo(w - 28, h - 28); ctx.stroke();

    // Rãnh trung tâm Breadboard
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(28, h / 2 - 14, w - 56, 28);

    // Hàng lỗ cắm tiêu chuẩn
    ctx.fillStyle = '#334155';
    for (let x = 50; x <= w - 50; x += 26) {
      for (let row = 0; row < 5; row++) {
        ctx.fillRect(x - 4, 108 + row * 36, 8, 8);
        ctx.fillRect(x - 4, h / 2 + 42 + row * 36, 8, 8);
      }
    }
  });
}

function buildLdrFaceTexture() {
  return makeCanvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#fef3c7';
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, 120, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#c2410c';
    ctx.lineWidth = 14;
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const y = 52 + i * 30;
      ctx.moveTo(52, y);
      ctx.lineTo(w - 52, y);
      if (i < 5) {
        ctx.lineTo(i % 2 === 0 ? w - 52 : 52, y + 30);
      }
    }
    ctx.stroke();
  });
}

function buildEspShieldTexture() {
  return makeCanvasTexture(512, 256, (ctx, w, h) => {
    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, '#e2e8f0');
    grad.addColorStop(0.5, '#94a3b8');
    grad.addColorStop(1, '#cbd5e1');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 6;
    ctx.strokeRect(4, 4, w - 8, h - 8);
    ctx.fillStyle = '#0f172a';
    ctx.textAlign = 'center';
    ctx.font = 'bold 36px ui-monospace, Consolas, monospace';
    ctx.fillText('ESP32-WROOM-32', w / 2, 112);
    ctx.fillStyle = '#334155';
    ctx.font = '600 22px ui-monospace, Consolas, monospace';
    ctx.fillText('Wi-Fi · BLE · 12-bit ADC', w / 2, 162);
  });
}

export function createWiringScene(container, callbacks = {}) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#090e1a');

  const w0 = Math.max(300, container.clientWidth || 440);
  const h0 = Math.max(260, container.clientHeight || 330);

  const camera = new THREE.PerspectiveCamera(38, w0 / h0, 0.1, 60);
  camera.position.copy(DEFAULT_CAM_POS);

  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha: false,
    preserveDrawingBuffer: true
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(w0, h0);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  container.textContent = '';
  container.appendChild(renderer.domElement);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.copy(DEFAULT_CAM_TARGET);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.maxPolarAngle = Math.PI * 0.47;
  controls.minDistance = 4.6;
  controls.maxDistance = 17;
  controls.update();

  // Ánh sáng phòng thí nghiệm
  scene.add(new THREE.HemisphereLight(0xdbeafe, 0x1e293b, 1.05));
  const keyLight = new THREE.DirectionalLight(0xffffff, 1.25);
  keyLight.position.set(5, 11, 7);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.camera.near = 2;
  keyLight.shadow.camera.far = 26;
  keyLight.shadow.camera.left = -7;
  keyLight.shadow.camera.right = 7;
  keyLight.shadow.camera.top = 6;
  keyLight.shadow.camera.bottom = -6;
  scene.add(keyLight);

  const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.35);
  rimLight.position.set(-6, 5, -6);
  scene.add(rimLight);

  // Mặt bàn lab tối
  const desk = new THREE.Mesh(
    new THREE.PlaneGeometry(34, 24),
    new THREE.MeshStandardMaterial({ color: 0x0b1222, roughness: 0.9, metalness: 0.05 })
  );
  desk.rotation.x = -Math.PI / 2;
  desk.position.y = -0.01;
  desk.receiveShadow = true;
  scene.add(desk);

  // --- 1. BREADBOARD 3D ---
  const bbTex = buildBreadboardTexture();
  const bbSideMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.65 });
  const bbTopMat = new THREE.MeshStandardMaterial({ map: bbTex, roughness: 0.55 });
  const breadboard = new THREE.Mesh(
    new THREE.BoxGeometry(11.4, 0.42, 7.2),
    [bbSideMat, bbSideMat, bbTopMat, bbSideMat, bbSideMat, bbSideMat]
  );
  breadboard.position.y = 0.21;
  breadboard.receiveShadow = true;
  breadboard.castShadow = true;
  scene.add(breadboard);

  // --- 2. MODULE CẢM BIẾN LDR 3D ---
  const ldrGroup = new THREE.Group();
  ldrGroup.position.set(-2.75, 0.42, -2.0);
  scene.add(ldrGroup);

  const ldrPcb = new THREE.Mesh(
    new THREE.BoxGeometry(3.3, 0.16, 1.95),
    new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.45, metalness: 0.1 })
  );
  ldrPcb.position.y = 0.08;
  ldrPcb.castShadow = true;
  ldrPcb.receiveShadow = true;
  ldrGroup.add(ldrPcb);

  // Đầu quang trở hình trụ + mặt gợn sóng
  const ldrHead = new THREE.Mesh(
    new THREE.CylinderGeometry(0.46, 0.48, 0.26, 24),
    [
      new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.5 }),
      new THREE.MeshStandardMaterial({ map: buildLdrFaceTexture(), roughness: 0.35 }),
      new THREE.MeshStandardMaterial({ color: 0x92400e })
    ]
  );
  ldrHead.position.set(-0.92, 0.28, -0.15);
  ldrHead.castShadow = true;
  ldrGroup.add(ldrHead);

  // IC LM393
  const ic = new THREE.Mesh(
    new THREE.BoxGeometry(0.55, 0.18, 0.42),
    new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.5 })
  );
  ic.position.set(0.05, 0.24, -0.15);
  ic.castShadow = true;
  ldrGroup.add(ic);

  // Biến trở xanh chỉnh độ nhạy
  const pot = new THREE.Mesh(
    new THREE.BoxGeometry(0.75, 0.48, 0.75),
    new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.4 })
  );
  pot.position.set(0.98, 0.38, -0.15);
  pot.castShadow = true;
  ldrGroup.add(pot);
  const potKnob = new THREE.Mesh(
    new THREE.CylinderGeometry(0.24, 0.24, 0.08, 18),
    new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.4, roughness: 0.35 })
  );
  potKnob.position.set(0.98, 0.64, -0.15);
  ldrGroup.add(potKnob);

  // Nhãn 3 chân LDR
  const ldrLbl = makeLabelPlane('LDR MODULE', 'VCC · GND · AO', '#f8fafc', '#1e3a8a', 2.6, 0.46);
  ldrLbl.position.set(0, 0.18, 0.55);
  ldrGroup.add(ldrLbl);

  // --- 3. ĐÈN LED 5MM + ĐIỆN TRỞ HẠN DÒNG 3D ---
  const ledGroup = new THREE.Group();
  ledGroup.position.set(2.7, 0.42, -1.95);
  scene.add(ledGroup);

  const ledMat = new THREE.MeshStandardMaterial({
    color: 0xfef3c7,
    emissive: 0x000000,
    emissiveIntensity: 0,
    roughness: 0.2,
    metalness: 0.05,
    transparent: true,
    opacity: 0.9
  });
  const ledCyl = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.62, 24), ledMat);
  ledCyl.position.y = 0.78;
  ledCyl.castShadow = true;
  ledGroup.add(ledCyl);

  const ledDome = new THREE.Mesh(new THREE.SphereGeometry(0.42, 24, 16, 0, Math.PI * 2, 0, Math.PI / 2), ledMat);
  ledDome.position.y = 1.09;
  ledGroup.add(ledDome);

  const ledRim = new THREE.Mesh(
    new THREE.CylinderGeometry(0.48, 0.48, 0.12, 24),
    new THREE.MeshStandardMaterial({ color: 0xd4b464, roughness: 0.45 })
  );
  ledRim.position.y = 0.46;
  ledGroup.add(ledRim);

  // 2 chân kim loại (Anode + dài, Cathode - ngắn)
  const legMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.85, roughness: 0.25 });
  const legAnode = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.56, 10), legMat);
  legAnode.position.set(-0.22, 0.22, 0.1);
  ledGroup.add(legAnode);
  const legCathode = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.44, 10), legMat);
  legCathode.position.set(0.22, 0.2, 0.1);
  ledGroup.add(legCathode);

  // Dẫn chân LED tới 2 chân cắm trên breadboard
  const leadA = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.95), legMat);
  leadA.position.set(-0.55, 0.08, 0.52);
  ledGroup.add(leadA);
  const leadK = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.95), legMat);
  leadK.position.set(0.55, 0.08, 0.52);
  ledGroup.add(leadK);

  // Điện trở hạn dòng 3D mắc nối tiếp trên nhánh Anode (+)
  const resGroup = new THREE.Group();
  resGroup.position.set(-0.55, 0.16, 0.42);
  ledGroup.add(resGroup);

  const resBody = new THREE.Mesh(
    new THREE.CylinderGeometry(0.14, 0.14, 0.62, 16),
    new THREE.MeshStandardMaterial({ color: 0xe7cfa0, roughness: 0.6 })
  );
  resBody.rotation.x = Math.PI / 2;
  resBody.castShadow = true;
  resGroup.add(resBody);

  const bandMeshes = [-0.17, 0, 0.17].map((zOff) => {
    const band = new THREE.Mesh(
      new THREE.CylinderGeometry(0.148, 0.148, 0.08, 16),
      new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.5 })
    );
    band.rotation.x = Math.PI / 2;
    band.position.z = zOff;
    resGroup.add(band);
    return band;
  });

  const ledLbl = makeLabelPlane('LED 5mm', 'Anode +  |  Cathode −', '#fde68a', '#1e293b', 2.45, 0.46);
  ledLbl.position.set(0, 0.02, -0.92);
  ledGroup.add(ledLbl);

  // Ánh sáng thật phát ra từ bóng LED 5mm
  const ledPointLight = new THREE.PointLight(0xffcf40, 0, 5.5, 1.8);
  ledPointLight.position.set(2.7, 1.55, -1.95);
  scene.add(ledPointLight);

  // --- 4. BO MẠCH ESP32-WROOM-32 DEVKIT 3D ---
  const espGroup = new THREE.Group();
  espGroup.position.set(0, 0.42, 1.98);
  scene.add(espGroup);

  const espPcb = new THREE.Mesh(
    new THREE.BoxGeometry(8.6, 0.18, 2.35),
    new THREE.MeshStandardMaterial({ color: 0x132033, roughness: 0.5, metalness: 0.15 })
  );
  espPcb.position.y = 0.09;
  espPcb.castShadow = true;
  espPcb.receiveShadow = true;
  espGroup.add(espPcb);

  // Cổng Micro-USB kim loại bên trái
  const usb = new THREE.Mesh(
    new THREE.BoxGeometry(0.55, 0.28, 0.72),
    new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.82, roughness: 0.28 })
  );
  usb.position.set(-4.35, 0.22, 0.05);
  usb.castShadow = true;
  espGroup.add(usb);

  // Nút EN & BOOT
  [-0.45, 0.45].forEach((zOff) => {
    const btnBase = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 0.12, 0.32),
      new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.5 })
    );
    btnBase.position.set(-3.4, 0.22, zOff);
    espGroup.add(btnBase);
    const btnTop = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.08, 0.08, 12),
      new THREE.MeshStandardMaterial({ color: 0x0f172a })
    );
    btnTop.position.set(-3.4, 0.31, zOff);
    espGroup.add(btnTop);
  });

  // Đèn báo nguồn (đỏ) & đèn GPIO onboard (xanh)
  const pwrLed = new THREE.Mesh(
    new THREE.SphereGeometry(0.09, 12, 12),
    new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 0.9 })
  );
  pwrLed.position.set(-2.55, 0.22, 0.78);
  espGroup.add(pwrLed);

  const espOnboardMat = new THREE.MeshStandardMaterial({ color: 0x1e3a8a, emissive: 0x000000, emissiveIntensity: 0 });
  const espOnboardLed = new THREE.Mesh(new THREE.SphereGeometry(0.09, 12, 12), espOnboardMat);
  espOnboardLed.position.set(-2.2, 0.22, 0.78);
  espGroup.add(espOnboardLed);

  // Nắp chip kim loại ESP32-WROOM-32
  const shieldSide = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.78, roughness: 0.3 });
  const shieldTop = new THREE.MeshStandardMaterial({ map: buildEspShieldTexture(), metalness: 0.55, roughness: 0.35 });
  const shield = new THREE.Mesh(
    new THREE.BoxGeometry(3.2, 0.26, 1.45),
    [shieldSide, shieldSide, shieldTop, shieldSide, shieldSide, shieldSide]
  );
  shield.position.set(0.1, 0.3, 0.25);
  shield.castShadow = true;
  espGroup.add(shield);

  // Ăng-ten PCB mạ vàng bên phải
  const antMat = new THREE.MeshStandardMaterial({ color: 0xeab308, metalness: 0.75, roughness: 0.25 });
  for (let i = 0; i < 4; i++) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.04, 0.1), antMat);
    bar.position.set(2.95, 0.2, -0.1 + i * 0.24);
    espGroup.add(bar);
  }

  // Nhãn 6 chân ESP32 trực tiếp dọc thanh header
  const ESP_LABELS = [
    ['esp-3v3', '3V3', '3.3V', '#f8fafc'],
    ['esp-gnd', 'GND', '0V', '#e2e8f0'],
    ['esp-34', 'GPIO 34', 'ADC1', '#38bdf8'],
    ['esp-35', 'GPIO 35', 'ADC1', '#38bdf8'],
    ['esp-2', 'GPIO 2', 'OUT', '#4ade80'],
    ['esp-4', 'GPIO 4', 'OUT', '#4ade80']
  ];
  ESP_LABELS.forEach(([id, title, sub, col]) => {
    const p = PIN_POS_3D[id];
    const lbl = makeLabelPlane(title, sub, col, '#020617', 1.12, 0.44);
    lbl.position.set(p.x, 0.2, -0.68);
    espGroup.add(lbl);
  });

  // --- 5. CHÂN CẮM 3D TƯƠNG TÁC (RAYCASTER) ---
  const pinGroup = new THREE.Group();
  scene.add(pinGroup);
  const pinMeshes = new Map();
  const pickTargets = [];

  for (const [id, info] of Object.entries(PINS)) {
    const pos = PIN_POS_3D[id];
    const g = new THREE.Group();
    g.position.copy(pos);

    const socket = new THREE.Mesh(
      new THREE.CylinderGeometry(0.16, 0.18, 0.24, 16),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.5 })
    );
    const brass = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.08, 0.28, 12),
      new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.85, roughness: 0.25 })
    );
    const ringMat = new THREE.MeshBasicMaterial({ color: 0x94a3b8 });
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.19, 0.27, 24), ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.14;

    // Vùng chạm vô hình rộng giúp bấm dễ cả trên màn hình nhỏ
    const hit = new THREE.Mesh(
      new THREE.SphereGeometry(0.44, 12, 12),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    hit.userData = { kind: 'pin', id, label: info.label };
    pickTargets.push(hit);

    g.add(socket, brass, ring, hit);
    pinGroup.add(g);
    pinMeshes.set(id, { group: g, ring, ringMat, hit });
  }

  // --- 6. NHÓM DÂY NỐI CONG 3D (CatmullRomCurve3 + TubeGeometry) ---
  const wiresGroup = new THREE.Group();
  scene.add(wiresGroup);
  let wirePickables = [];

  function rebuildWires(wires) {
    while (wiresGroup.children.length) {
      const child = wiresGroup.children.pop();
      child.geometry?.dispose?.();
      child.material?.dispose?.();
    }
    wirePickables = [];

    const entries = Object.entries(wires);
    entries.forEach(([partId, espId], idx) => {
      const a = PIN_POS_3D[partId];
      const b = PIN_POS_3D[espId];
      if (!a || !b) return;

      const rule = VALID_RULES[partId];
      const isRight = rule && rule.allowed.includes(espId);
      const colorHex = isRight ? rule.color : '#ef4444';
      const arcH = 1.65 + (idx % 4) * 0.34;
      const midX = (a.x + b.x) / 2;
      const midZ = (a.z + b.z) / 2 + (idx - 2) * 0.16;

      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(a.x, a.y + 0.14, a.z),
        new THREE.Vector3(a.x, a.y + arcH * 0.68, a.z + 0.22),
        new THREE.Vector3(midX, a.y + arcH, midZ),
        new THREE.Vector3(b.x, b.y + arcH * 0.68, b.z - 0.22),
        new THREE.Vector3(b.x, b.y + 0.14, b.z)
      ]);

      const geo = new THREE.TubeGeometry(curve, 32, 0.085, 10, false);
      const mat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(colorHex),
        emissive: isRight ? 0x000000 : 0x7f1d1d,
        emissiveIntensity: isRight ? 0 : 0.45,
        roughness: 0.38,
        metalness: 0.1
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = true;
      mesh.userData = {
        kind: 'wire',
        partId,
        label: `Dây ${PINS[partId].label} → ${PINS[espId].label} (bấm để gỡ)`
      };
      wiresGroup.add(mesh);
      wirePickables.push(mesh);

      // Đầu nhựa cắm 2 đầu dây (Dupont jumper header)
      [a, b].forEach((pt) => {
        const cap = new THREE.Mesh(
          new THREE.BoxGeometry(0.22, 0.32, 0.22),
          new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.5 })
        );
        cap.position.set(pt.x, pt.y + 0.18, pt.z);
        wiresGroup.add(cap);
      });
    });
  }

  // --- 7. HẠT KHÓI & TIA LỬA 3D (cháy LED / nối sai nguồn) ---
  function createSmokeEmitter(count = 14) {
    const group = new THREE.Group();
    group.visible = false;
    const puffs = [];
    const geo = new THREE.SphereGeometry(0.18, 10, 10);
    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0x94a3b8, transparent: true, opacity: 0 });
      const m = new THREE.Mesh(geo, mat);
      group.add(m);
      puffs.push({
        mesh: m,
        phase: i / count,
        vx: (Math.random() - 0.5) * 0.45,
        vz: (Math.random() - 0.5) * 0.45
      });
    }
    scene.add(group);
    return {
      group,
      tick(dt) {
        if (!group.visible) return;
        for (const p of puffs) {
          p.phase = (p.phase + dt * 0.62) % 1;
          p.mesh.position.set(p.vx * p.phase, p.phase * 1.9, p.vz * p.phase);
          const sc = 0.55 + p.phase * 1.65;
          p.mesh.scale.setScalar(sc);
          p.mesh.material.opacity = (1 - p.phase) * 0.52;
        }
      }
    };
  }

  const ledSmokeFx = createSmokeEmitter(12);
  ledSmokeFx.group.position.set(2.7, 1.5, -1.95);

  const powerSmokeFx = createSmokeEmitter(14);
  const sparkGroup = new THREE.Group();
  sparkGroup.visible = false;
  const sparkMat = new THREE.LineBasicMaterial({ color: 0xfde047 });
  for (let i = 0; i < 6; i++) {
    const ang = (i / 6) * Math.PI * 2;
    const pts = [
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(Math.cos(ang) * 0.35, 0.25 + (i % 2) * 0.15, Math.sin(ang) * 0.35),
      new THREE.Vector3(Math.cos(ang + 0.3) * 0.65, 0.42, Math.sin(ang + 0.3) * 0.65)
    ];
    sparkGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), sparkMat));
  }
  const sparkCore = new THREE.Mesh(
    new THREE.SphereGeometry(0.18, 12, 12),
    new THREE.MeshBasicMaterial({ color: 0xfef08a })
  );
  sparkGroup.add(sparkCore);
  const sparkLight = new THREE.PointLight(0xf97316, 0, 4.5);
  sparkGroup.add(sparkLight);
  scene.add(sparkGroup);

  // --- 8. TƯƠNG TÁC RAYCASTER (phân biệt kéo xoay vs bấm chọn) ---
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  let hoveredKey = null;
  let downX = 0;
  let downY = 0;
  let lastView = { wires: {}, selectedPin: null, isShort: false, ledBurned: false };

  function updatePointer(e) {
    const rect = renderer.domElement.getBoundingClientRect();
    pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
  }

  function raycastAll(e) {
    updatePointer(e);
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects([...pickTargets, ...wirePickables], false);
    return hits.length ? hits[0].object : null;
  }

  renderer.domElement.addEventListener('pointerdown', (e) => {
    downX = e.clientX;
    downY = e.clientY;
  });

  renderer.domElement.addEventListener('pointermove', (e) => {
    const hit = raycastAll(e);
    const nextKey = hit ? (hit.userData.kind === 'pin' ? hit.userData.id : `w:${hit.userData.partId}`) : null;
    if (nextKey !== hoveredKey) {
      hoveredKey = nextKey;
      renderer.domElement.style.cursor = hit ? 'pointer' : 'grab';
      callbacks.onHoverText?.(hit ? hit.userData.label : '');
      refreshPinRings();
    }
  });

  renderer.domElement.addEventListener('pointerleave', () => {
    hoveredKey = null;
    renderer.domElement.style.cursor = 'grab';
    callbacks.onHoverText?.('');
    refreshPinRings();
  });

  renderer.domElement.addEventListener('pointerup', (e) => {
    const dist = Math.hypot(e.clientX - downX, e.clientY - downY);
    if (dist > 7) return; // Đang xoay camera bằng OrbitControls
    const hit = raycastAll(e);
    if (!hit) return;
    if (hit.userData.kind === 'pin') {
      callbacks.onPinSelect?.(hit.userData.id);
    } else if (hit.userData.kind === 'wire') {
      callbacks.onWireRemove?.(hit.userData.partId);
    }
  });

  function refreshPinRings() {
    const usedEsp = new Set(Object.values(lastView.wires || {}));
    for (const [id, entry] of pinMeshes.entries()) {
      const isSel = lastView.selectedPin === id;
      const isHov = hoveredKey === id;
      const isConn = Boolean(lastView.wires?.[id]) || usedEsp.has(id);
      if (isSel) {
        entry.ringMat.color.setHex(0x38bdf8);
        entry.ring.scale.setScalar(1.38);
      } else if (isHov) {
        entry.ringMat.color.setHex(0x7dd3fc);
        entry.ring.scale.setScalar(1.24);
      } else if (isConn) {
        entry.ringMat.color.setHex(0x22c55e);
        entry.ring.scale.setScalar(1.06);
      } else {
        entry.ringMat.color.setHex(0x94a3b8);
        entry.ring.scale.setScalar(1.0);
      }
    }
  }

  // --- 9. CẬP NHẬT TRẠNG THÁI TỪ LAB-CORE ---
  let prevWiresJson = '';

  function update(view) {
    lastView = view;

    // Dây nối 3D (chỉ dựng lại khi danh sách dây thực sự đổi)
    const wJson = JSON.stringify(view.wires);
    if (wJson !== prevWiresJson) {
      prevWiresJson = wJson;
      rebuildWires(view.wires);
    }
    refreshPinRings();

    // Điện trở hạn dòng 3D đổi vạch màu
    const rMeta = RESISTOR_META[view.resistor];
    resGroup.visible = Boolean(rMeta?.bands);
    if (rMeta?.bands) {
      rMeta.bands.forEach((hex, idx) => {
        bandMeshes[idx].material.color.set(hex);
      });
    }

    // Trạng thái LED 5mm (sáng chuẩn 100%, sáng mờ 20%, cháy xám, tắt)
    if (view.ledBurned) {
      ledMat.color.setHex(0x334155);
      ledMat.emissive.setHex(0x000000);
      ledMat.emissiveIntensity = 0;
      ledPointLight.intensity = 0;
    } else if (view.lampFull) {
      ledMat.color.setHex(0xfef08a);
      ledMat.emissive.setHex(0xfacc15);
      ledMat.emissiveIntensity = 1.65;
      ledPointLight.intensity = 3.2;
    } else if (view.lampDim) {
      ledMat.color.setHex(0xd4b056);
      ledMat.emissive.setHex(0xca8a04);
      ledMat.emissiveIntensity = 0.38;
      ledPointLight.intensity = 0.65;
    } else {
      ledMat.color.setHex(0xfef3c7);
      ledMat.emissive.setHex(0x000000);
      ledMat.emissiveIntensity = 0;
      ledPointLight.intensity = 0;
    }

    // LED xanh trên bo ESP32
    espOnboardMat.color.setHex(view.lampLit ? 0x38bdf8 : 0x1e3a8a);
    espOnboardMat.emissive.setHex(view.lampLit ? 0x0ea5e9 : 0x000000);
    espOnboardMat.emissiveIntensity = view.lampLit ? 1.2 : 0;

    // Hiệu ứng khói LED cháy & tia lửa nối sai nguồn
    ledSmokeFx.group.visible = Boolean(view.ledBurned);
    const showShort = Boolean(view.isShort && view.shortPinId && PIN_POS_3D[view.shortPinId]);
    sparkGroup.visible = showShort;
    powerSmokeFx.group.visible = showShort;
    if (showShort) {
      const pt = PIN_POS_3D[view.shortPinId];
      sparkGroup.position.set(pt.x, pt.y + 0.35, pt.z);
      powerSmokeFx.group.position.set(pt.x, pt.y + 0.4, pt.z);
    } else {
      sparkLight.intensity = 0;
    }

    renderer.render(scene, camera);
  }

  function resetView() {
    camera.position.copy(DEFAULT_CAM_POS);
    controls.target.copy(DEFAULT_CAM_TARGET);
    controls.update();
    renderer.render(scene, camera);
  }

  function resize() {
    const w = Math.max(240, container.clientWidth);
    const h = Math.max(220, container.clientHeight);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    renderer.render(scene, camera);
  }

  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(resize) : null;
  ro?.observe(container);

  // Vòng lặp hoạt ảnh nhẹ (tự nghỉ khi tab ẩn)
  let lastT = performance.now();
  let rafId = 0;
  function animate(now) {
    rafId = requestAnimationFrame(animate);
    if (document.hidden) {
      lastT = now;
      return;
    }
    const dt = Math.min(0.05, (now - lastT) / 1000);
    lastT = now;

    const moved = controls.update();
    const hasFx = sparkGroup.visible || ledSmokeFx.group.visible || powerSmokeFx.group.visible;

    if (sparkGroup.visible) {
      sparkGroup.rotation.y += dt * 9;
      const pulse = 0.75 + Math.random() * 0.55;
      sparkGroup.scale.setScalar(pulse);
      sparkLight.intensity = 2.2 + Math.random() * 2.4;
    }
    ledSmokeFx.tick(dt);
    powerSmokeFx.tick(dt);

    if (moved || hasFx) {
      renderer.render(scene, camera);
    }
  }
  rafId = requestAnimationFrame(animate);

  return {
    update,
    resetView,
    resize,
    captureCanvas() {
      renderer.render(scene, camera);
      return renderer.domElement;
    },
    dispose() {
      cancelAnimationFrame(rafId);
      ro?.disconnect();
      controls.dispose();
      renderer.dispose();
    }
  };
}

