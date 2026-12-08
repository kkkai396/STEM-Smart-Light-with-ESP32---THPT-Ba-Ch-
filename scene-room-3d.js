import * as THREE from 'three';
import { OrbitControls } from 'three/addons/OrbitControls.js';

const DEFAULT_CAM_POS = new THREE.Vector3(3.1, 3.15, 5.45);
const DEFAULT_CAM_TARGET = new THREE.Vector3(0, 1.05, -0.2);

function makeWoodTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#6b4b32';
  ctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 64; i++) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(52,33,20,0.16)' : 'rgba(130,93,60,0.14)';
    ctx.fillRect(0, i * 8, 512, 4);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeCardboardTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#cfa572';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 42; i++) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(120,82,42,0.12)' : 'rgba(245,219,179,0.1)';
    ctx.fillRect(0, i * 6, 256, 3);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function skyColorFromLight(p) {
  const cNight = new THREE.Color('#0c1834');
  const cDusk = new THREE.Color('#d9823e');
  const cDay = new THREE.Color('#7dd3fc');
  if (p < 0.4) return cNight.clone().lerp(cDusk, p / 0.4);
  return cDusk.clone().lerp(cDay, (p - 0.4) / 0.6);
}

export function createRoomScene(container) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#090e1a');

  const w0 = Math.max(280, container.clientWidth || 420);
  const h0 = Math.max(220, container.clientHeight || 260);

  const camera = new THREE.PerspectiveCamera(40, w0 / h0, 0.1, 45);
  camera.position.copy(DEFAULT_CAM_POS);

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(w0, h0);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;
  container.textContent = '';
  container.appendChild(renderer.domElement);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.copy(DEFAULT_CAM_TARGET);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.maxPolarAngle = Math.PI * 0.49;
  controls.minAzimuthAngle = -Math.PI * 0.42;
  controls.maxAzimuthAngle = Math.PI * 0.42;
  controls.minDistance = 3.2;
  controls.maxDistance = 10.5;
  controls.update();

  // Ánh sáng môi trường căn phòng (thay đổi theo thanh trượt ánh sáng)
  const hemiLight = new THREE.HemisphereLight(0xcbe4ff, 0x1e293b, 0.45);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(0xfff4d6, 0.7);
  sunLight.position.set(-4.5, 5.2, 3.6);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(1024, 1024);
  sunLight.shadow.bias = -0.001;
  scene.add(sunLight);

  // --- 1. TƯỜNG & MẶT BÀN HỌC 3D ---
  const wallMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.92 });
  const backWall = new THREE.Mesh(new THREE.BoxGeometry(8.2, 4.6, 0.18), wallMat);
  backWall.position.set(0, 2.1, -2.25);
  backWall.receiveShadow = true;
  scene.add(backWall);

  const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.18, 4.6, 5.0), wallMat);
  leftWall.position.set(-4.0, 2.1, 0.15);
  leftWall.receiveShadow = true;
  scene.add(leftWall);

  const deskMat = new THREE.MeshStandardMaterial({ map: makeWoodTexture(), roughness: 0.72, metalness: 0.04 });
  const desk = new THREE.Mesh(new THREE.BoxGeometry(7.8, 0.24, 4.4), deskMat);
  desk.position.set(0, -0.12, -0.05);
  desk.receiveShadow = true;
  desk.castShadow = true;
  scene.add(desk);

  // --- 2. CỬA SỔ ĐỔI MÀU BẦU TRỜI ---
  const winGroup = new THREE.Group();
  winGroup.position.set(-1.95, 2.35, -2.14);
  scene.add(winGroup);

  const frameMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.6 });
  const skyMat = new THREE.MeshBasicMaterial({ color: 0x1e3a5f });
  const skyPane = new THREE.Mesh(new THREE.PlaneGeometry(1.75, 1.45), skyMat);
  winGroup.add(skyPane);

  // Khung & song cửa sổ
  [
    [0, 0.75, 1.88, 0.1],
    [0, -0.75, 1.88, 0.1],
    [-0.9, 0, 0.1, 1.56],
    [0.9, 0, 0.1, 1.56],
    [0, 0, 1.76, 0.06],
    [0, 0, 0.06, 1.46]
  ].forEach(([x, y, bw, bh]) => {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, 0.08), frameMat);
    bar.position.set(x, y, 0.03);
    winGroup.add(bar);
  });

  // --- 3. KỆ SÁCH & ĐỒ DÙNG HỌC TẬP ---
  const shelf = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.1, 0.52), deskMat);
  shelf.position.set(2.1, 2.35, -1.9);
  shelf.castShadow = true;
  shelf.receiveShadow = true;
  scene.add(shelf);

  [
    [1.45, 0.56, 0x0ea5e9],
    [1.68, 0.46, 0xf59e0b],
    [1.92, 0.62, 0x10b981],
    [2.16, 0.5, 0x6366f1]
  ].forEach(([bx, bh, col]) => {
    const book = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, bh, 0.36),
      new THREE.MeshStandardMaterial({ color: col, roughness: 0.7 })
    );
    book.position.set(bx, 2.4 + bh / 2, -1.92);
    book.castShadow = true;
    scene.add(book);
  });

  // Sổ ghi chép và cây bút trên bàn học
  const notebook = new THREE.Mesh(
    new THREE.BoxGeometry(1.25, 0.08, 0.92),
    new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.85 })
  );
  notebook.position.set(-1.9, 0.04, 0.75);
  notebook.rotation.y = 0.22;
  notebook.castShadow = true;
  notebook.receiveShadow = true;
  scene.add(notebook);

  const pen = new THREE.Mesh(
    new THREE.CylinderGeometry(0.035, 0.035, 0.95, 10),
    new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.4 })
  );
  pen.rotation.z = Math.PI / 2;
  pen.rotation.y = -0.35;
  pen.position.set(1.7, 0.035, 0.85);
  pen.castShadow = true;
  scene.add(pen);

  // --- 4. ĐÈN NGỦ BÌA CARTON TÁI CHẾ 3D (CÓ KHE THOÁT SÁNG THẬT) ---
  const lampGroup = new THREE.Group();
  lampGroup.position.set(0.15, 0, -0.35);
  scene.add(lampGroup);

  const kraftMat = new THREE.MeshStandardMaterial({
    map: makeCardboardTexture(),
    roughness: 0.88,
    metalness: 0.02
  });
  const kraftDarkMat = new THREE.MeshStandardMaterial({ color: 0x9b7040, roughness: 0.9 });

  // Đế đèn carton + mắt cảm biến LDR
  const base = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.28, 1.5), kraftMat);
  base.position.y = 0.14;
  base.castShadow = true;
  base.receiveShadow = true;
  lampGroup.add(base);

  const ldrEye = new THREE.Mesh(
    new THREE.CylinderGeometry(0.1, 0.1, 0.06, 16),
    new THREE.MeshStandardMaterial({ color: 0x7c2d12, roughness: 0.4 })
  );
  ldrEye.rotation.x = Math.PI / 2;
  ldrEye.position.set(0, 0.15, 0.76);
  lampGroup.add(ldrEye);

  // Trụ đỡ đèn
  const stem = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.05, 0.24), kraftDarkMat);
  stem.position.y = 0.78;
  stem.castShadow = true;
  lampGroup.add(stem);

  // Bóng LED phát sáng bên trong chao đèn
  const bulbMat = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    emissive: 0x000000,
    emissiveIntensity: 0,
    roughness: 0.25
  });
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.24, 20, 16), bulbMat);
  bulb.position.y = 1.46;
  lampGroup.add(bulb);

  // Chao đèn bìa carton với khung trên/dưới + các nan bìa dọc tạo khe thoát ánh sáng thật
  const shadeGroup = new THREE.Group();
  shadeGroup.position.y = 1.65;
  lampGroup.add(shadeGroup);

  const topFrameW = 1.18;
  const botFrameW = 1.52;
  const shadeH = 1.15;

  // 4 mặt nghiêng gồm viền trên/dưới + 4 nan carton dọc (tạo 3 khe sáng mỗi mặt)
  for (let side = 0; side < 4; side++) {
    const face = new THREE.Group();
    face.rotation.y = (side * Math.PI) / 2;

    const panel = new THREE.Group();
    panel.position.z = (topFrameW + botFrameW) / 4;
    panel.rotation.x = -0.14;

    // Viền trên & viền dưới của chao
    const topBar = new THREE.Mesh(new THREE.BoxGeometry(topFrameW + 0.08, 0.14, 0.06), kraftDarkMat);
    topBar.position.y = shadeH / 2 - 0.07;
    topBar.castShadow = true;
    panel.add(topBar);

    const botBar = new THREE.Mesh(new THREE.BoxGeometry(botFrameW + 0.04, 0.16, 0.06), kraftDarkMat);
    botBar.position.y = -shadeH / 2 + 0.08;
    botBar.castShadow = true;
    panel.add(botBar);

    // 4 nan dọc carton (khoảng hở giữa các nan chính là khe thoát ánh sáng!)
    [-0.56, -0.19, 0.19, 0.56].forEach((sx) => {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(0.18, shadeH - 0.24, 0.055), kraftMat);
      slat.position.set(sx, 0, 0);
      slat.castShadow = true;
      slat.receiveShadow = true;
      panel.add(slat);
    });

    face.add(panel);
    shadeGroup.add(face);
  }

  // Nguồn sáng điểm (PointLight) bên trong chao đèn hắt tia sáng qua khe carton lên tường & bàn
  const lampPoint = new THREE.PointLight(0xffc952, 0, 9.5, 1.6);
  lampPoint.position.set(0.15, 1.58, -0.35);
  lampPoint.castShadow = true;
  lampPoint.shadow.mapSize.set(512, 512);
  lampPoint.shadow.bias = -0.002;
  scene.add(lampPoint);

  // Nguồn sáng rọi xuống mặt bàn (SpotLight) tạo vầng sáng vàng ấm trên bàn học
  const lampSpot = new THREE.SpotLight(0xffe082, 0, 7.5, Math.PI * 0.42, 0.65, 1.4);
  lampSpot.position.set(0.15, 1.52, -0.35);
  lampSpot.target.position.set(0.15, 0, -0.35);
  scene.add(lampSpot);
  scene.add(lampSpot.target);

  // --- 5. CẬP NHẬT TRẠNG THÁI ---
  function update({ lightPct, lampFull, lampDim, ledBurned }) {
    const p = Math.max(0, Math.min(1, lightPct / 100));

    // Cửa sổ & độ sáng căn phòng theo thanh trượt ánh sáng môi trường
    const skyCol = skyColorFromLight(p);
    skyMat.color.copy(skyCol);
    scene.background.copy(new THREE.Color('#060b16').lerp(new THREE.Color('#1a283d'), p));

    hemiLight.intensity = 0.08 + p * 0.95;
    sunLight.intensity = 0.04 + p * 1.15;

    // Nguồn sáng bên trong chao đèn carton
    if (ledBurned) {
      bulbMat.color.setHex(0x334155);
      bulbMat.emissive.setHex(0x000000);
      bulbMat.emissiveIntensity = 0;
      lampPoint.intensity = 0;
      lampSpot.intensity = 0;
    } else if (lampFull) {
      bulbMat.color.setHex(0xfef08a);
      bulbMat.emissive.setHex(0xffc940);
      bulbMat.emissiveIntensity = 2.2;
      lampPoint.intensity = 6.2;
      lampSpot.intensity = 5.0;
    } else if (lampDim) {
      bulbMat.color.setHex(0xd4b056);
      bulbMat.emissive.setHex(0xb45309);
      bulbMat.emissiveIntensity = 0.45;
      lampPoint.intensity = 1.25;
      lampSpot.intensity = 1.0;
    } else {
      bulbMat.color.setHex(0x94a3b8);
      bulbMat.emissive.setHex(0x000000);
      bulbMat.emissiveIntensity = 0;
      lampPoint.intensity = 0;
      lampSpot.intensity = 0;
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
    const h = Math.max(200, container.clientHeight);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    renderer.render(scene, camera);
  }

  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(resize) : null;
  ro?.observe(container);

  let rafId = 0;
  function animate() {
    rafId = requestAnimationFrame(animate);
    if (document.hidden) return;
    if (controls.update()) {
      renderer.render(scene, camera);
    }
  }
  rafId = requestAnimationFrame(animate);

  return {
    update,
    resetView,
    resize,
    dispose() {
      cancelAnimationFrame(rafId);
      ro?.disconnect();
      controls.dispose();
      renderer.dispose();
    }
  };
}

