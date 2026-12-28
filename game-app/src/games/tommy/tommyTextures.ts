import * as THREE from 'three';

export interface TommyTexturePack {
  floorTile: THREE.CanvasTexture;
  wallPanel: THREE.CanvasTexture;
  serverFront: THREE.CanvasTexture;
  chipFace: THREE.CanvasTexture;
  multiplierFace: THREE.CanvasTexture;
  shieldFace: THREE.CanvasTexture;
  slowmoFace: THREE.CanvasTexture;
  hazardStripe: THREE.CanvasTexture;
  jacketBack: THREE.CanvasTexture;
  glowSprite: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  hexShieldBubble: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

function toTexture(c: HTMLCanvasElement, repeatX = 1, repeatY = 1, srgb = true): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  if (repeatX !== 1 || repeatY !== 1) {
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeatX, repeatY);
  }
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

export function createTommyTextures(): TommyTexturePack {
  const all: THREE.CanvasTexture[] = [];
  const reg = (t: THREE.CanvasTexture) => {
    all.push(t);
    return t;
  };

  // 1. Sleek glossy futuristic floor tiles (matches laboratorio.jpeg / laboratorio_1.jpeg)
  const [fCan, fCtx] = makeCanvas(512, 512);
  const fGrad = fCtx.createLinearGradient(0, 0, 512, 512);
  fGrad.addColorStop(0, '#13223b');
  fGrad.addColorStop(0.5, '#1a2f52');
  fGrad.addColorStop(1, '#101d35');
  fCtx.fillStyle = fGrad;
  fCtx.fillRect(0, 0, 512, 512);

  // Subtle brushed metal sheen bands
  for (let i = 0; i < 64; i++) {
    fCtx.fillStyle = i % 2 === 0 ? 'rgba(120, 210, 255, 0.025)' : 'rgba(0, 0, 0, 0.04)';
    fCtx.fillRect(0, i * 8, 512, 4);
  }
  // Crisp clean tile grid seams with subtle blue edge bevels
  fCtx.strokeStyle = '#070f1f';
  fCtx.lineWidth = 6;
  for (let x = 0; x <= 512; x += 128) {
    fCtx.beginPath();
    fCtx.moveTo(x, 0);
    fCtx.lineTo(x, 512);
    fCtx.stroke();
  }
  for (let y = 0; y <= 512; y += 128) {
    fCtx.beginPath();
    fCtx.moveTo(0, y);
    fCtx.lineTo(512, y);
    fCtx.stroke();
  }
  fCtx.strokeStyle = 'rgba(56, 189, 248, 0.16)';
  fCtx.lineWidth = 2;
  for (let x = 4; x < 512; x += 128) {
    for (let y = 4; y < 512; y += 128) {
      fCtx.strokeRect(x + 4, y + 4, 112, 112);
    }
  }
  const floorTile = reg(toTexture(fCan, 3, 24));

  // 2. Clean paneled futuristic wall (matches laboratorio.jpeg)
  const [wCan, wCtx] = makeCanvas(512, 512);
  const wGrad = wCtx.createLinearGradient(0, 0, 0, 512);
  wGrad.addColorStop(0, '#1a2d4c');
  wGrad.addColorStop(0.5, '#223a60');
  wGrad.addColorStop(1, '#14233d');
  wCtx.fillStyle = wGrad;
  wCtx.fillRect(0, 0, 512, 512);

  // Recessed chamfered wall panels
  wCtx.strokeStyle = '#0c172b';
  wCtx.lineWidth = 6;
  wCtx.strokeRect(20, 24, 224, 210);
  wCtx.strokeRect(268, 24, 224, 210);
  wCtx.strokeRect(20, 258, 472, 226);

  wCtx.strokeStyle = 'rgba(96, 185, 255, 0.25)';
  wCtx.lineWidth = 2;
  wCtx.strokeRect(26, 30, 212, 198);
  wCtx.strokeRect(274, 30, 212, 198);
  wCtx.strokeRect(26, 264, 460, 214);

  // Subtle horizontal tech accent slit
  wCtx.fillStyle = 'rgba(56, 226, 255, 0.45)';
  wCtx.fillRect(46, 122, 170, 5);
  wCtx.fillRect(296, 122, 170, 5);
  const wallPanel = reg(toTexture(wCan));

  // 3. Detailed Server Rack front panel (matches laboratorio_1.jpeg)
  const [sCan, sCtx] = makeCanvas(256, 512);
  sCtx.fillStyle = '#0d1526';
  sCtx.fillRect(0, 0, 256, 512);
  sCtx.strokeStyle = '#334155';
  sCtx.lineWidth = 8;
  sCtx.strokeRect(6, 6, 244, 500);

  for (let row = 0; row < 12; row++) {
    const y = 20 + row * 40;
    sCtx.fillStyle = row % 3 === 0 ? '#162238' : '#111b2e';
    sCtx.fillRect(18, y, 220, 32);
    // Mesh vents
    sCtx.fillStyle = '#090f1d';
    for (let vx = 26; vx < 140; vx += 8) {
      sCtx.fillRect(vx, y + 6, 4, 20);
    }
    // Glowing LEDs (cyan, green, amber)
    const ledColors = ['#00f5ff', '#22c55e', '#38bdf8', '#facc15', '#00e5ff'];
    for (let l = 0; l < 5; l++) {
      sCtx.fillStyle = ledColors[(row + l) % ledColors.length];
      sCtx.fillRect(156 + l * 14, y + 12, 8, 8);
    }
  }
  const serverFront = reg(toTexture(sCan));

  // 4. Hexagonal Tech Chip Face (matches chip.jpeg)
  const [cCan, cCtx] = makeCanvas(256, 256);
  cCtx.fillStyle = '#0e2240';
  cCtx.fillRect(0, 0, 256, 256);

  // Glowing electric cyan circuit traces radiating from center
  cCtx.strokeStyle = '#38e8ff';
  cCtx.lineWidth = 4;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const x1 = 128 + Math.cos(a) * 44;
    const y1 = 128 + Math.sin(a) * 44;
    const x2 = 128 + Math.cos(a) * 86;
    const y2 = 128 + Math.sin(a) * 86;
    const x3 = x2 + Math.cos(a + 0.35) * 32;
    const y3 = y2 + Math.sin(a + 0.35) * 32;
    cCtx.beginPath();
    cCtx.moveTo(x1, y1);
    cCtx.lineTo(x2, y2);
    cCtx.lineTo(x3, y3);
    cCtx.stroke();
    cCtx.fillStyle = '#fde047';
    cCtx.beginPath();
    cCtx.arc(x3, y3, 4.5, 0, Math.PI * 2);
    cCtx.fill();
  }

  // Outer golden hex border
  const drawHex = (ctx: CanvasRenderingContext2D, r: number) => {
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 - Math.PI / 2;
      const x = 128 + Math.cos(a) * r;
      const y = 128 + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
  };
  drawHex(cCtx, 114);
  cCtx.strokeStyle = '#eab308';
  cCtx.lineWidth = 12;
  cCtx.stroke();

  // Inner dark hex core with gold rim
  drawHex(cCtx, 50);
  cCtx.fillStyle = '#0b1830';
  cCtx.fill();
  cCtx.strokeStyle = '#facc15';
  cCtx.lineWidth = 6;
  cCtx.stroke();

  // Crisp gold lightning bolt in the middle
  cCtx.fillStyle = '#fde047';
  cCtx.beginPath();
  cCtx.moveTo(138, 92);
  cCtx.lineTo(106, 134);
  cCtx.lineTo(126, 134);
  cCtx.lineTo(116, 166);
  cCtx.lineTo(150, 122);
  cCtx.lineTo(130, 122);
  cCtx.closePath();
  cCtx.fill();
  const chipFace = reg(toTexture(cCan));

  // 5. Multiplier 2X face (matches moltiplicatore.jpeg)
  const [mCan, mCtx] = makeCanvas(256, 256);
  mCtx.fillStyle = '#0d1b33';
  mCtx.fillRect(0, 0, 256, 256);
  // Subtle gold circuit traces
  mCtx.strokeStyle = 'rgba(250, 204, 21, 0.45)';
  mCtx.lineWidth = 3;
  for (let i = 0; i < 8; i++) {
    const y = 32 + i * 28;
    mCtx.beginPath();
    mCtx.moveTo(16, y);
    mCtx.lineTo(64, y);
    mCtx.moveTo(192, y);
    mCtx.lineTo(240, y);
    mCtx.stroke();
  }
  drawHex(mCtx, 112);
  mCtx.strokeStyle = '#38e8ff';
  mCtx.lineWidth = 10;
  mCtx.stroke();
  drawHex(mCtx, 120);
  mCtx.strokeStyle = '#eab308';
  mCtx.lineWidth = 6;
  mCtx.stroke();
  // Bold glowing 2X
  mCtx.font = '900 108px "Segoe UI", Roboto, sans-serif';
  mCtx.textAlign = 'center';
  mCtx.textBaseline = 'middle';
  mCtx.lineWidth = 10;
  mCtx.strokeStyle = '#00e5ff';
  mCtx.strokeText('2X', 128, 132);
  mCtx.fillStyle = '#fde047';
  mCtx.fillText('2X', 128, 132);
  const multiplierFace = reg(toTexture(mCan));

  // 6. Shield Core face (matches scudo.jpeg)
  const [shCan, shCtx] = makeCanvas(256, 256);
  shCtx.fillStyle = '#18253a';
  shCtx.fillRect(0, 0, 256, 256);
  drawHex(shCtx, 110);
  shCtx.strokeStyle = '#38e8ff';
  shCtx.lineWidth = 12;
  shCtx.stroke();
  // Glowing cyan shield outline
  shCtx.beginPath();
  shCtx.moveTo(128, 56);
  shCtx.lineTo(186, 80);
  shCtx.lineTo(176, 152);
  shCtx.lineTo(128, 200);
  shCtx.lineTo(80, 152);
  shCtx.lineTo(70, 80);
  shCtx.closePath();
  shCtx.fillStyle = 'rgba(0, 229, 255, 0.22)';
  shCtx.fill();
  shCtx.strokeStyle = '#5ceeff';
  shCtx.lineWidth = 10;
  shCtx.stroke();
  // Center lightning bolt inside shield
  shCtx.fillStyle = '#ffffff';
  shCtx.beginPath();
  shCtx.moveTo(136, 88);
  shCtx.lineTo(106, 132);
  shCtx.lineTo(125, 132);
  shCtx.lineTo(116, 168);
  shCtx.lineTo(150, 120);
  shCtx.lineTo(131, 120);
  shCtx.closePath();
  shCtx.fill();
  const shieldFace = reg(toTexture(shCan));

  // 7. Slowmo Chronometer / Hourglass face (matches rallentatore.jpeg)
  const [slCan, slCtx] = makeCanvas(256, 256);
  const slGrad = slCtx.createRadialGradient(128, 128, 14, 128, 128, 122);
  slGrad.addColorStop(0, '#0f365c');
  slGrad.addColorStop(0.75, '#0b1e3a');
  slGrad.addColorStop(1, '#071124');
  slCtx.fillStyle = slGrad;
  slCtx.fillRect(0, 0, 256, 256);
  // Glowing cyan dial ticks
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    const major = i % 3 === 0;
    slCtx.strokeStyle = major ? '#38e8ff' : '#facc15';
    slCtx.lineWidth = major ? 6 : 3;
    slCtx.beginPath();
    slCtx.moveTo(128 + Math.cos(a) * (major ? 86 : 94), 128 + Math.sin(a) * (major ? 86 : 94));
    slCtx.lineTo(128 + Math.cos(a) * 112, 128 + Math.sin(a) * 112);
    slCtx.stroke();
  }
  // Glowing hourglass in center
  slCtx.strokeStyle = '#5ceeff';
  slCtx.lineWidth = 7;
  slCtx.beginPath();
  slCtx.moveTo(92, 68);
  slCtx.lineTo(164, 68);
  slCtx.lineTo(134, 128);
  slCtx.lineTo(164, 188);
  slCtx.lineTo(92, 188);
  slCtx.lineTo(122, 128);
  slCtx.closePath();
  slCtx.stroke();
  // Golden glowing sand
  slCtx.fillStyle = '#fde047';
  slCtx.beginPath();
  slCtx.moveTo(106, 84);
  slCtx.lineTo(150, 84);
  slCtx.lineTo(128, 118);
  slCtx.closePath();
  slCtx.fill();
  slCtx.beginPath();
  slCtx.moveTo(128, 152);
  slCtx.lineTo(154, 182);
  slCtx.lineTo(102, 182);
  slCtx.closePath();
  slCtx.fill();
  const slowmoFace = reg(toTexture(slCan));

  // 8. Hazard chevron stripe (for suspended cryo cooling pipes — due_tipi_di_laser.jpeg)
  const [hCan, hCtx] = makeCanvas(256, 64);
  hCtx.fillStyle = '#18181b';
  hCtx.fillRect(0, 0, 256, 64);
  hCtx.fillStyle = '#facc15';
  for (let x = -64; x < 320; x += 40) {
    hCtx.beginPath();
    hCtx.moveTo(x, 0);
    hCtx.lineTo(x + 20, 0);
    hCtx.lineTo(x + 40, 64);
    hCtx.lineTo(x + 20, 64);
    hCtx.closePath();
    hCtx.fill();
  }
  const hazardStripe = reg(toTexture(hCan, 2, 1));

  // 9. Tommy jacket back texture (matches tommy_retro.jpeg — bright blue + cyan seams + crisp yellow bolt)
  const [jCan, jCtx] = makeCanvas(256, 256);
  const jGrad = jCtx.createLinearGradient(0, 0, 0, 256);
  jGrad.addColorStop(0, '#1da4ff');
  jGrad.addColorStop(0.55, '#197ae8');
  jGrad.addColorStop(1, '#1458b8');
  jCtx.fillStyle = jGrad;
  jCtx.fillRect(0, 0, 256, 256);
  // Darker navy side panels
  jCtx.fillStyle = '#12499e';
  jCtx.fillRect(0, 0, 56, 256);
  jCtx.fillRect(200, 0, 56, 256);
  // Crisp cyan piping seams
  jCtx.strokeStyle = '#67e8f9';
  jCtx.lineWidth = 7;
  jCtx.beginPath();
  jCtx.moveTo(58, 0);
  jCtx.quadraticCurveTo(72, 128, 62, 256);
  jCtx.moveTo(198, 0);
  jCtx.quadraticCurveTo(184, 128, 194, 256);
  jCtx.stroke();
  // Iconic yellow lightning bolt on back!
  jCtx.fillStyle = '#ffe21f';
  jCtx.beginPath();
  jCtx.moveTo(122, 46);
  jCtx.lineTo(156, 46);
  jCtx.lineTo(136, 112);
  jCtx.lineTo(164, 112);
  jCtx.lineTo(114, 214);
  jCtx.lineTo(124, 138);
  jCtx.lineTo(98, 138);
  jCtx.closePath();
  jCtx.fill();
  const jacketBack = reg(toTexture(jCan));

  // 10. Soft radial additive glow sprite (lightweight fake-bloom for mobile 60fps!)
  const [gCan, gCtx] = makeCanvas(128, 128);
  const gGrad = gCtx.createRadialGradient(64, 64, 4, 64, 64, 64);
  gGrad.addColorStop(0, 'rgba(255, 255, 255, 1.0)');
  gGrad.addColorStop(0.25, 'rgba(255, 255, 255, 0.72)');
  gGrad.addColorStop(0.55, 'rgba(255, 255, 255, 0.22)');
  gGrad.addColorStop(1, 'rgba(255, 255, 255, 0.0)');
  gCtx.fillStyle = gGrad;
  gCtx.fillRect(0, 0, 128, 128);
  const glowSprite = reg(toTexture(gCan));

  // 11. Contact shadow disc
  const [csCan, csCtx] = makeCanvas(128, 128);
  const csGrad = csCtx.createRadialGradient(64, 64, 10, 64, 64, 60);
  csGrad.addColorStop(0, 'rgba(2, 6, 18, 0.78)');
  csGrad.addColorStop(0.55, 'rgba(2, 6, 18, 0.38)');
  csGrad.addColorStop(1, 'rgba(2, 6, 18, 0.0)');
  csCtx.fillStyle = csGrad;
  csCtx.fillRect(0, 0, 128, 128);
  const contactShadow = reg(toTexture(csCan));

  // 12. Hexagonal energy shield force-field texture (matches scudo.jpeg)
  const [hbCan, hbCtx] = makeCanvas(256, 256);
  hbCtx.clearRect(0, 0, 256, 256);
  hbCtx.strokeStyle = 'rgba(103, 232, 249, 0.72)';
  hbCtx.lineWidth = 2.5;
  const rHex = 22;
  const dxHex = rHex * 1.5;
  const dyHex = rHex * Math.sqrt(3);
  for (let row = -1; row < 10; row++) {
    for (let col = -1; col < 10; col++) {
      const cx = col * dxHex;
      const cy = row * dyHex + (col % 2 === 0 ? 0 : dyHex / 2);
      hbCtx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const px = cx + Math.cos(a) * rHex;
        const py = cy + Math.sin(a) * rHex;
        if (i === 0) hbCtx.moveTo(px, py);
        else hbCtx.lineTo(px, py);
      }
      hbCtx.closePath();
      hbCtx.stroke();
    }
  }
  const hexShieldBubble = reg(toTexture(hbCan, 2, 2));

  return {
    floorTile,
    wallPanel,
    serverFront,
    chipFace,
    multiplierFace,
    shieldFace,
    slowmoFace,
    hazardStripe,
    jacketBack,
    glowSprite,
    contactShadow,
    hexShieldBubble,
    dispose: () => all.forEach((t) => t.dispose()),
  };
}
