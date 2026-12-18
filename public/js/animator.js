import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

let schoolLogoTexture = null;
let basketballTexture = null;
let hustLogoTexture = null;
let shModelPromise = null;

function loadSH2022Model() {
  if (!shModelPromise) {
    shModelPromise = new Promise((resolve, reject) => {
      const loader = new GLTFLoader();
      loader.load(
        '/models/sh2022.glb',
        (gltf) => {
          const obj = gltf.scene;
          obj.traverse((child) => {
            if (child.isMesh) {
              child.castShadow = true;
              child.receiveShadow = true;
              child.material = new THREE.MeshPhysicalMaterial({
                vertexColors: true,
                roughness: 0.28,
                metalness: 0.35,
                clearcoat: 0.78,
                clearcoatRoughness: 0.14,
                side: THREE.DoubleSide,
              });
            }
          });
          resolve(obj);
        },
        undefined,
        reject
      );
    });
  }
  return shModelPromise;
}

export function createBasketball(radius = 6.2) {
  if (!basketballTexture) {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');
    const grad = ctx.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, '#f97316');
    grad.addColorStop(0.5, '#ea580c');
    grad.addColorStop(1, '#c2410c');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 256);
    ctx.fillStyle = 'rgba(0,0,0,0.08)';
    for (let i = 0; i < 650; i++) {
      ctx.fillRect((i * 73) % 512, (i * 41) % 256, 2, 2);
    }
    ctx.strokeStyle = '#18181b';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(0, 128);
    ctx.lineTo(512, 128);
    ctx.stroke();
    for (const x of [128, 384]) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 256);
      ctx.stroke();
    }
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.ellipse(256, 128, 78, 128, 0, 0, Math.PI * 2);
    ctx.stroke();
    basketballTexture = new THREE.CanvasTexture(canvas);
    basketballTexture.colorSpace = THREE.SRGBColorSpace;
  }
  const ball = new THREE.Mesh(
    new THREE.SphereGeometry(radius, 20, 16),
    new THREE.MeshStandardMaterial({ map: basketballTexture, roughness: 0.62, metalness: 0.05 })
  );
  ball.castShadow = true;
  return ball;
}

export function createBilliardBall(radius = 6.4) {
  const ball = new THREE.Group();
  const sphere = new THREE.Mesh(
    new THREE.SphereGeometry(radius, 18, 14),
    new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.2, metalness: 0.04 }),
  );
  const stripe = new THREE.Mesh(
    new THREE.TorusGeometry(radius * 0.72, radius * 0.12, 6, 20),
    new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.32 }),
  );
  stripe.rotation.y = Math.PI / 2;
  const spot = new THREE.Mesh(
    new THREE.SphereGeometry(radius * 0.14, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0x172554 }),
  );
  spot.position.set(0, radius * 0.9, 0);
  ball.add(sphere, stripe, spot);
  ball.traverse((part) => { if (part.isMesh) part.castShadow = true; });
  return ball;
}

function createHustBadge() {
  if (!hustLogoTexture) {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, 256, 256);
    ctx.fillStyle = '#b91c1c';
    ctx.beginPath();
    ctx.arc(128, 128, 118, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.arc(128, 128, 101, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 61px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('HUST', 128, 119);
    ctx.font = 'bold 25px Arial, sans-serif';
    ctx.fillText('1956', 128, 171);
    hustLogoTexture = new THREE.CanvasTexture(canvas);
    hustLogoTexture.colorSpace = THREE.SRGBColorSpace;
  }
  const badge = new THREE.Mesh(
    new THREE.CircleGeometry(3.0, 32),
    new THREE.MeshBasicMaterial({ map: hustLogoTexture, transparent: true, side: THREE.DoubleSide }),
  );
  badge.rotation.y = Math.PI / 2;
  return badge;
}

function createSchoolBadge() {
  if (!schoolLogoTexture) {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 512, 512);

    ctx.strokeStyle = '#263449';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(256, 256, 246, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = '#41439a';
    ctx.lineWidth = 15;
    ctx.beginPath();
    ctx.arc(256, 256, 229, 0, Math.PI * 2);
    ctx.stroke();

    // Hai trang sách mở hai bên ngọn đuốc đỏ.
    ctx.fillStyle = '#41439a';
    ctx.beginPath();
    ctx.moveTo(130, 112); ctx.lineTo(239, 112); ctx.lineTo(220, 132);
    ctx.lineTo(220, 204); ctx.quadraticCurveTo(174, 183, 130, 210); ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(382, 112); ctx.lineTo(273, 112); ctx.lineTo(292, 132);
    ctx.lineTo(292, 204); ctx.quadraticCurveTo(338, 183, 382, 210); ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#ed303b';
    ctx.beginPath();
    ctx.arc(256, 174, 23, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(248, 192, 16, 104);

    ctx.strokeStyle = '#0787bd';
    ctx.lineWidth = 19;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const y of [307, 357]) {
      ctx.beginPath();
      ctx.moveTo(108, y);
      ctx.quadraticCurveTo(178, y - 34, 256, y + 10);
      ctx.quadraticCurveTo(334, y - 34, 404, y);
      ctx.stroke();
    }
    ctx.fillStyle = '#41439a';
    ctx.font = 'bold 40px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('1966', 256, 421);

    schoolLogoTexture = new THREE.CanvasTexture(canvas);
    schoolLogoTexture.colorSpace = THREE.SRGBColorSpace;
  }

  const badge = new THREE.Mesh(
    new THREE.CircleGeometry(2.65, 48),
    new THREE.MeshBasicMaterial({ map: schoolLogoTexture, side: THREE.DoubleSide }),
  );
  badge.rotation.y = Math.PI / 2;
  return badge;
}

function createLabFlask() {
  const flask = new THREE.Group();
  const glass = new THREE.MeshPhysicalMaterial({
    color: 0xd9f7ff,
    roughness: 0.18,
    metalness: 0.04,
    transparent: true,
    opacity: 0.58,
    side: THREE.DoubleSide,
  });
  const liquid = new THREE.MeshPhysicalMaterial({
    color: 0x84cc16,
    emissive: 0x365314,
    roughness: 0.24,
    transparent: true,
    opacity: 0.92,
  });
  const bottleShape = [
    new THREE.Vector2(0, 0), new THREE.Vector2(7.2, 0),
    new THREE.Vector2(8.8, 1.8), new THREE.Vector2(8.8, 4.5),
    new THREE.Vector2(7.2, 10), new THREE.Vector2(4.7, 16),
    new THREE.Vector2(3.1, 19), new THREE.Vector2(3.1, 27),
    new THREE.Vector2(0, 27),
  ];
  const bottle = new THREE.Mesh(new THREE.LatheGeometry(bottleShape, 12), glass);
  bottle.castShadow = true;
  const fluid = new THREE.Mesh(
    new THREE.CylinderGeometry(6.2, 6.2, 8, 12),
    liquid,
  );
  fluid.position.y = 5.3;
  const neck = new THREE.Mesh(
    new THREE.CylinderGeometry(3.1, 3.1, 8, 10),
    new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.38, roughness: 0.3 }),
  );
  neck.position.y = 23;
  const lip = new THREE.Mesh(
    new THREE.TorusGeometry(3.15, 0.65, 6, 14),
    new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.38, roughness: 0.3 }),
  );
  lip.position.y = 27;
  lip.rotation.x = Math.PI / 2;
  const drip = new THREE.Mesh(
    new THREE.SphereGeometry(1.6, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0xa3e635, transparent: true, opacity: 0.9 }),
  );
  drip.position.set(0, 29, 0);
  drip.visible = false;
  flask.add(bottle, fluid, neck, lip, drip);
  flask.userData.drip = drip;
  return flask;
}

export function createSyringe() {
  const syringe = new THREE.Group();
  const barrelMat = new THREE.MeshPhysicalMaterial({ color: 0xf8fafc, roughness: 0.22, metalness: 0.08, transparent: true, opacity: 0.76 });
  const liquidMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.86, roughness: 0.24 });
  const markMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.5 });

  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(2.7, 2.7, 17, 12), barrelMat);
  barrel.rotation.z = -Math.PI / 2;
  const fluid = new THREE.Mesh(new THREE.CylinderGeometry(1.65, 1.65, 8.5, 10), liquidMat);
  fluid.rotation.z = -Math.PI / 2;
  fluid.position.x = 0.5;
  const plunger = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.0, 6, 8), steelMat);
  plunger.rotation.z = -Math.PI / 2;
  plunger.position.x = -11.1;
  const thumbRest = new THREE.Mesh(new THREE.BoxGeometry(2, 1.3, 8), barrelMat);
  thumbRest.position.x = -13.6;
  const needleHub = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 1.15, 4.2, 8), barrelMat);
  needleHub.rotation.z = -Math.PI / 2;
  needleHub.position.x = 10.5;
  const needle = new THREE.Mesh(new THREE.CylinderGeometry(0.23, 0.04, 10.5, 6), steelMat);
  needle.rotation.z = -Math.PI / 2;
  needle.position.x = 17.8;
  syringe.add(barrel, fluid, plunger, thumbRest, needleHub, needle);
  for (let i = 0; i < 4; i++) {
    const tick = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.35, i % 2 === 0 ? 2.2 : 1.4), markMat);
    tick.position.set(3.8 - i * 2.8, 2.8, 0);
    syringe.add(tick);
  }
  syringe.traverse((part) => { if (part.isMesh) part.castShadow = true; });
  return syringe;
}

export function createShuttlecock() {
  const shuttlecock = new THREE.Group();
  const featherMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.52 });
  const seamMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.56 });
  const corkMat = new THREE.MeshStandardMaterial({ color: 0xfde68a, roughness: 0.38 });

  // Tapered feather skirt trails behind a small cork tip.
  const skirt = new THREE.Mesh(new THREE.ConeGeometry(4.5, 10.5, 10), featherMat);
  skirt.rotation.z = -Math.PI / 2;
  skirt.position.x = -0.5;
  const cork = new THREE.Mesh(new THREE.SphereGeometry(2.15, 10, 8), corkMat);
  cork.position.x = 5.8;
  const band = new THREE.Mesh(new THREE.TorusGeometry(3.05, 0.38, 6, 12), seamMat);
  band.rotation.y = Math.PI / 2;
  band.position.x = 3.2;
  shuttlecock.add(skirt, cork, band);
  shuttlecock.traverse((part) => { if (part.isMesh) part.castShadow = true; });
  return shuttlecock;
}

export function createHeroMesh(hero, heroCfg, isSelf) {
  const rig = heroCfg.visualRig;
  const root = new THREE.Group();

  // Vòng đội hình dưới chân
  const ringGeo = new THREE.RingGeometry(heroCfg.radius * 0.88, heroCfg.radius * 1.1, 28);
  ringGeo.rotateX(-Math.PI / 2);
  const ringMat = new THREE.MeshBasicMaterial({
    color: isSelf ? 0x4ade80 : (hero.team === 'blue' ? 0x3b82f6 : 0xef4444),
    side: THREE.DoubleSide,
  });
  const teamRing = new THREE.Mesh(ringGeo, ringMat);
  teamRing.position.y = 1.2;
  root.add(teamRing);

  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const bodyMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(rig.bodyColor),
    roughness: 0.45,
    metalness: 0.15,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(rig.accentColor),
    roughness: 0.3,
    metalness: 0.35,
  });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.6 });

  // Hai chân có khớp xoay ở hông
  const legGeo = new THREE.BoxGeometry(7, 16, 7);
  legGeo.translate(0, -8, 0);
  const leftLeg = new THREE.Mesh(legGeo, darkMat);
  leftLeg.position.set(0, 16, -6);
  leftLeg.castShadow = true;
  const rightLeg = new THREE.Mesh(legGeo, darkMat);
  rightLeg.position.set(0, 16, 6);
  rightLeg.castShadow = true;
  bodyGroup.add(leftLeg, rightLeg);

  // Thân
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(11, 13, 24, 14), bodyMat);
  torso.position.y = 26;
  torso.castShadow = true;
  bodyGroup.add(torso);

  let heldBall = null;
  if (rig.outfit === 'shirtless_muscular_basketball') {
    torso.visible = false;
    leftLeg.visible = false;
    rightLeg.visible = false;
    const skinMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(rig.skinColor || '#d9a984'), roughness: 0.52, metalness: 0.02 });
    const muscleShadeMat = new THREE.MeshStandardMaterial({ color: 0xb9825c, roughness: 0.62 });
    const shortsMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.72 });
    const stripeWhiteMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.55 });
    const stripeRedMat = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.5 });
    const shoeMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.45 });
    const watchMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.7, roughness: 0.25 });

    // Thân trên chữ V cơ bắp (ngực rộng, eo gọn)
    const chestCore = new THREE.Mesh(new THREE.CylinderGeometry(13.2, 9.8, 22, 16), skinMat);
    chestCore.position.y = 28.5;
    chestCore.scale.set(0.88, 1, 1.18);
    chestCore.castShadow = true;
    const pecL = new THREE.Mesh(new THREE.SphereGeometry(6.3, 12, 10), skinMat);
    pecL.position.set(7.6, 33.4, -4.9);
    pecL.scale.set(0.68, 0.74, 1.08);
    const pecR = pecL.clone();
    pecR.position.z = 4.9;
    const abs = [];
    for (let row = 0; row < 3; row++) {
      for (const side of [-2.4, 2.4]) {
        const ab = new THREE.Mesh(new THREE.BoxGeometry(2.6, 2.7, 3.6), skinMat);
        ab.position.set(9.1 - row * 0.4, 27.6 - row * 3.1, side);
        ab.rotation.y = side > 0 ? -0.15 : 0.15;
        abs.push(ab);
      }
    }
    const sternum = new THREE.Mesh(new THREE.BoxGeometry(0.9, 6.2, 0.9), muscleShadeMat);
    sternum.position.set(10.8, 33.2, 0);
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 4.9, 7, 12), skinMat);
    neck.position.y = 40.5;
    const trapL = new THREE.Mesh(new THREE.SphereGeometry(5.6, 10, 8), skinMat);
    trapL.position.set(-0.5, 38.2, -9.2);
    trapL.scale.set(0.9, 0.65, 1.15);
    const trapR = trapL.clone();
    trapR.position.z = 9.2;
    const latL = new THREE.Mesh(new THREE.SphereGeometry(6.5, 10, 8), skinMat);
    latL.position.set(-4.5, 32.5, -8.5);
    latL.scale.set(0.75, 1.15, 0.85);
    const latR = latL.clone();
    latR.position.z = 8.5;

    // Tay trái cơ bắp + đồng hồ đen (theo ảnh)
    const lDelt = new THREE.Mesh(new THREE.SphereGeometry(5.2, 10, 8), skinMat);
    lDelt.position.set(0, 35.5, -14.8);
    const lBicep = new THREE.Mesh(new THREE.CapsuleGeometry(3.8, 7.5, 6, 10), skinMat);
    lBicep.position.set(0, 28, -15.6);
    lBicep.rotation.z = -0.12;
    lBicep.castShadow = true;
    const lForearm = new THREE.Mesh(new THREE.CapsuleGeometry(3.1, 7, 6, 10), skinMat);
    lForearm.position.set(1.2, 20.5, -15.6);
    lForearm.rotation.z = 0.14;
    const lWatch = new THREE.Mesh(new THREE.CylinderGeometry(3.3, 3.3, 1.6, 12), watchMat);
    lWatch.position.set(1.8, 16.5, -15.6);
    const lHand = new THREE.Mesh(new THREE.SphereGeometry(3.6, 10, 8), skinMat);
    lHand.position.set(2.2, 13.8, -15.6);

    // Quần bóng rổ rộng + sọc trắng đỏ hai bên + dây rút
    const waist = new THREE.Mesh(new THREE.CylinderGeometry(10.6, 11.4, 5.2, 16), shortsMat);
    waist.position.y = 18.2;
    waist.scale.set(0.88, 1, 1.14);
    const drawL = new THREE.Mesh(new THREE.BoxGeometry(0.7, 3.8, 0.7), stripeWhiteMat);
    drawL.position.set(9.8, 17.5, -1.2);
    const drawR = drawL.clone();
    drawR.position.z = 1.2;

    const shortLegL = new THREE.Mesh(new THREE.CylinderGeometry(5.9, 6.6, 10.5, 12), shortsMat);
    shortLegL.position.set(0, -4.5, 0);
    const shortStripeL = new THREE.Mesh(new THREE.BoxGeometry(2.6, 10.4, 0.8), stripeWhiteMat);
    shortStripeL.position.set(0, -4.5, -6.2);
    const shortRedL = new THREE.Mesh(new THREE.BoxGeometry(1.1, 10.4, 0.9), stripeRedMat);
    shortRedL.position.set(0, -4.5, -6.3);
    const calfL = new THREE.Mesh(new THREE.CylinderGeometry(3.6, 2.9, 9.5, 10), skinMat);
    calfL.position.set(0, -12.5, 0);
    const shoeL = new THREE.Mesh(new THREE.BoxGeometry(9.5, 3.8, 5.6), shoeMat);
    shoeL.position.set(2.0, -16.5, 0);
    const soleL = new THREE.Mesh(new THREE.BoxGeometry(9.8, 1.2, 5.8), stripeRedMat);
    soleL.position.set(2.0, -18.1, 0);
    leftLeg.visible = true;
    leftLeg.geometry = new THREE.BoxGeometry(0.01, 0.01, 0.01);
    leftLeg.position.set(0, 18.5, -6.2);
    leftLeg.add(shortLegL, shortStripeL, shortRedL, calfL, shoeL, soleL);

    const shortLegR = new THREE.Mesh(new THREE.CylinderGeometry(5.9, 6.6, 10.5, 12), shortsMat);
    shortLegR.position.set(0, -4.5, 0);
    const shortStripeR = new THREE.Mesh(new THREE.BoxGeometry(2.6, 10.4, 0.8), stripeWhiteMat);
    shortStripeR.position.set(0, -4.5, 6.2);
    const shortRedR = new THREE.Mesh(new THREE.BoxGeometry(1.1, 10.4, 0.9), stripeRedMat);
    shortRedR.position.set(0, -4.5, 6.3);
    const calfR = new THREE.Mesh(new THREE.CylinderGeometry(3.6, 2.9, 9.5, 10), skinMat);
    calfR.position.set(0, -12.5, 0);
    const shoeR = new THREE.Mesh(new THREE.BoxGeometry(9.5, 3.8, 5.6), shoeMat);
    shoeR.position.set(2.0, -16.5, 0);
    const soleR = new THREE.Mesh(new THREE.BoxGeometry(9.8, 1.2, 5.8), stripeRedMat);
    soleR.position.set(2.0, -18.1, 0);
    rightLeg.visible = true;
    rightLeg.geometry = new THREE.BoxGeometry(0.01, 0.01, 0.01);
    rightLeg.position.set(0, 18.5, 6.2);
    rightLeg.add(shortLegR, shortStripeR, shortRedR, calfR, shoeR, soleR);

    bodyGroup.add(
      chestCore, pecL, pecR, ...abs, sternum, neck, trapL, trapR, latL, latR,
      lDelt, lBicep, lForearm, lWatch, lHand,
      waist, drawL, drawR,
    );
  }

  if (rig.outfit === 'purple_track_jacket') {
    const white = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.62 });
    const purple = new THREE.MeshStandardMaterial({ color: 0x7e22ce, roughness: 0.5 });
    const black = new THREE.MeshStandardMaterial({ color: 0x171717, roughness: 0.78 });
    const seam = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.48 });

    const makeFrontPatch = (points, material, offset = 0.32) => {
      const shape = new THREE.Shape();
      points.forEach(([z, y], i) => {
        if (i === 0) shape.moveTo(z, y);
        else shape.lineTo(z, y);
      });
      shape.closePath();
      const geometry = new THREE.ShapeGeometry(shape, 8);
      const pos = geometry.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const z = pos.getX(i);
        const y = pos.getY(i);
        pos.setXYZ(i, Math.sqrt(Math.max(0, 11.8 * 11.8 - z * z)) + offset, y, z);
      }
      geometry.computeVertexNormals();
      return new THREE.Mesh(geometry, material);
    };

    // Ngực trên trắng ôm sát mặt cong thân áo (từ đường viền V lên sát cổ tím)
    const torsoRadiusAt = (y) => 13 - (Math.min(38, Math.max(14, y)) - 14) / 12;
    const yokeVBottom = (z) => 31.0 + 3.0 * Math.min(1, Math.abs(z) / 10.0);
    const yokeMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.62, side: THREE.DoubleSide });
    const yokeGeo = (() => {
      const cols = 28;
      const rows = 4;
      const positions = [];
      const indices = [];
      for (let r = 0; r <= rows; r++) {
        const v = r / rows;
        for (let c = 0; c <= cols; c++) {
          const theta = -1.35 + (c / cols) * 2.70; // Quanh ngực trước (-z đến +z)
          const approxR = 11.2;
          const z = approxR * Math.sin(theta);
          const yBot = yokeVBottom(z);
          const yTop = 38.6;
          const y = yBot + (yTop - yBot) * v;
          const rad = torsoRadiusAt(y) + 0.36;
          positions.push(rad * Math.cos(theta), y, rad * Math.sin(theta));
        }
      }
      const stride = cols + 1;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const a = r * stride + c;
          const b = a + 1;
          const d = a + stride;
          const e = d + 1;
          indices.push(a, b, d, b, e, d);
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      g.setIndex(indices);
      g.computeVertexNormals();
      return g;
    })();
    const yoke = new THREE.Mesh(yokeGeo, yokeMat);
    yoke.castShadow = true;

    const shoulderCapL = makeFrontPatch(
      [[-11, 42], [-7, 40], [-7, 35], [-9, 33], [-11, 34]], white, 0.58,
    );
    const shoulderCapR = makeFrontPatch(
      [[11, 42], [7, 40], [7, 35], [9, 33], [11, 34]], white, 0.58,
    );
    const topEdgePoints = [[-10, 38.7], [-5, 39.1], [0, 39.3], [5, 39.1], [10, 38.7]].map(([z, y]) => {
      const rad = torsoRadiusAt(y) + 0.52;
      return new THREE.Vector3(Math.sqrt(Math.max(0, rad * rad - z * z)), y, z);
    });
    const purpleTopEdge = new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(topEdgePoints), 24, 0.55, 6, false),
      purple,
    );

    const seamPoints = [[-10.2, 34.0], [-5.2, 32.55], [0, 31.0], [5.2, 32.55], [10.2, 34.0]].map(([z, y]) => {
      const rad = torsoRadiusAt(y) + 0.56;
      return new THREE.Vector3(Math.sqrt(Math.max(0, rad * rad - z * z)), y, z);
    });
    const yokeSeam = new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(seamPoints), 24, 0.42, 6, false),
      seam,
    );

    // Cổ đứng tím, nẹp khóa kéo và các răng khóa nhỏ.
    const collarBand = new THREE.Mesh(new THREE.CylinderGeometry(8, 9, 6, 16, 1, true), purple);
    collarBand.position.y = 40;
    const collarFlapL = new THREE.Mesh(new THREE.BoxGeometry(3.8, 6, 5.5), purple);
    collarFlapL.position.set(7.6, 40.2, -4.1);
    collarFlapL.rotation.z = -0.35;
    const collarFlapR = collarFlapL.clone();
    collarFlapR.position.z = 4.1;
    collarFlapR.rotation.z = 0.35;
    const zipperMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.45, roughness: 0.3 });
    const zipper = new THREE.Mesh(new THREE.BoxGeometry(1.1, 19, 0.8), zipperMat);
    zipper.position.set(12.3, 30.5, 0);
    const zipperPull = new THREE.Mesh(new THREE.BoxGeometry(1.8, 2.8, 1.1), zipperMat);
    zipperPull.position.set(12.55, 39.4, 0);
    const zipTeeth = [];
    const toothMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.35, roughness: 0.4 });
    for (let i = 0; i < 12; i++) {
      const tooth = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.8, 0.6), toothMat);
      tooth.position.set(12.78, 22.5 + i * 1.35, i % 2 ? 0.9 : -0.9);
      zipTeeth.push(tooth);
    }

    // Huy hiệu tròn nhỏ trên ngực (đặt nổi trên mảng trắng).
    const badge = createSchoolBadge();
    const badgeY = 34.8;
    const badgeZ = 5.4;
    const badgeRad = torsoRadiusAt(badgeY) + 0.85;
    badge.position.set(Math.sqrt(Math.max(0, badgeRad * badgeRad - badgeZ * badgeZ)), badgeY, badgeZ);

    // Tay áo chia mảng trắng ở vai và tím ở cẳng tay.
    const leftSleeve = new THREE.Mesh(new THREE.BoxGeometry(9, 12, 9), white);
    leftSleeve.position.set(-1, 33.5, -14);
    leftSleeve.rotation.z = -0.18;
    const leftShoulderCap = new THREE.Mesh(new THREE.BoxGeometry(9.2, 6, 9.2), white);
    leftShoulderCap.position.set(-1, 37, -14);
    leftShoulderCap.rotation.z = -0.18;
    const leftForearm = new THREE.Mesh(new THREE.BoxGeometry(9, 10, 9), purple);
    leftForearm.position.set(-2, 23, -14);
    leftForearm.rotation.z = -0.18;
    const leftCuff = new THREE.Mesh(new THREE.BoxGeometry(9.4, 3.4, 9.4), purple);
    leftCuff.position.set(-2.8, 17.2, -14);
    const sleevePiping = new THREE.Mesh(new THREE.BoxGeometry(1.2, 9, 0.8), seam);
    sleevePiping.position.set(3.2, 32.5, -18.7);
    const strap = new THREE.Mesh(new THREE.BoxGeometry(2.4, 20, 2.4), black);
    strap.position.set(-9.5, 31, 8.5);
    strap.rotation.z = -0.18;
    bodyGroup.add(
      yoke, shoulderCapL, shoulderCapR, purpleTopEdge, yokeSeam,
      collarBand, collarFlapL, collarFlapR,
      zipper, zipperPull, ...zipTeeth, badge,
      leftSleeve, leftShoulderCap, leftForearm, leftCuff, sleevePiping, strap,
    );
  }

  if (rig.outfit === 'police_uniform_dark') {
    const uniformMat = new THREE.MeshStandardMaterial({ color: 0x163529, roughness: 0.62, metalness: 0.06 });
    const uniformDark = new THREE.MeshStandardMaterial({ color: 0x0f241c, roughness: 0.68 });
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.72, roughness: 0.25 });
    const redTabMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.45 });
    const beltMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.48, metalness: 0.2 });
    const skin = new THREE.MeshStandardMaterial({ color: rig.skinColor || '#e6bea0', roughness: 0.56 });

    // Quần công an tối màu & giày đen
    leftLeg.material = uniformDark;
    rightLeg.material = uniformDark;
    const shoeMat = new THREE.MeshStandardMaterial({ color: 0x0a0a0c, roughness: 0.35, metalness: 0.2 });
    const shoeL = new THREE.Mesh(new THREE.BoxGeometry(8.2, 4.2, 7.6), shoeMat);
    shoeL.position.set(1.2, -14.8, 0);
    const shoeR = shoeL.clone();
    leftLeg.add(shoeL);
    rightLeg.add(shoeR);

    // Thắt lưng da đen + mặt khóa vàng + bao súng bên hông phải
    const belt = new THREE.Mesh(new THREE.CylinderGeometry(12.7, 12.9, 2.8, 16), beltMat);
    belt.position.y = 16.4;
    const buckle = new THREE.Mesh(new THREE.BoxGeometry(1.4, 2.6, 3.6), goldMat);
    buckle.position.set(12.6, 16.4, 0);
    const holster = new THREE.Mesh(new THREE.BoxGeometry(4.4, 6.8, 2.6), beltMat);
    holster.position.set(1.0, 14.5, 13.0);

    // Nẹp khuy áo + hàng khuy vàng
    const placket = new THREE.Mesh(new THREE.BoxGeometry(0.6, 19, 1.8), uniformDark);
    placket.position.set(11.6, 27.5, 0);
    const buttons = [];
    for (let i = 0; i < 5; i++) {
      const btn = new THREE.Mesh(new THREE.SphereGeometry(0.58, 8, 8), goldMat);
      btn.position.set(12.15 - i * 0.1, 35.0 - i * 3.1, 0);
      buttons.push(btn);
    }

    // Hai túi ngực + nắp túi + phù hiệu công an vàng bên ngực trái
    const makePocket = (side) => {
      const pkt = new THREE.Mesh(new THREE.BoxGeometry(0.8, 4.6, 4.8), uniformDark);
      pkt.position.set(10.6, 31.8, side * 5.1);
      const flap = new THREE.Mesh(new THREE.BoxGeometry(1.0, 1.3, 5.0), uniformMat);
      flap.position.set(10.7, 33.6, side * 5.1);
      const pBtn = new THREE.Mesh(new THREE.SphereGeometry(0.45, 8, 8), goldMat);
      pBtn.position.set(11.2, 33.2, side * 5.1);
      bodyGroup.add(pkt, flap, pBtn);
    };
    makePocket(-1);
    makePocket(1);

    const badgeStar = new THREE.Mesh(new THREE.CylinderGeometry(1.85, 1.85, 0.55, 6), goldMat);
    badgeStar.rotation.z = Math.PI / 2;
    badgeStar.position.set(10.7, 35.4, -5.1);

    // Cầu vai quân hàm viền đỏ sao vàng hai bên vai
    const epL = new THREE.Mesh(new THREE.BoxGeometry(4.6, 1.0, 7.6), redTabMat);
    epL.position.set(0.0, 38.4, -9.2);
    epL.rotation.x = 0.22;
    const epR = epL.clone();
    epR.position.z = 9.2;
    epR.rotation.x = -0.22;
    const epStarL = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.55, 2.2), goldMat);
    epStarL.position.set(0.0, 39.0, -9.4);
    const epStarR = epStarL.clone();
    epStarR.position.z = 9.4;

    // Ve cổ áo màu đỏ điểm nhấn công an
    const tabL = new THREE.Mesh(new THREE.BoxGeometry(1.6, 2.4, 2.2), redTabMat);
    tabL.position.set(9.8, 37.6, -2.9);
    const tabR = tabL.clone();
    tabR.position.z = 2.9;

    // Tay trái quân phục gọn gàng + bàn tay
    const leftSleeve = new THREE.Mesh(new THREE.BoxGeometry(7.8, 12, 7.8), uniformMat);
    leftSleeve.position.set(-0.6, 31.2, -12.8);
    leftSleeve.rotation.z = -0.14;
    leftSleeve.castShadow = true;
    const leftArm = new THREE.Mesh(new THREE.CapsuleGeometry(2.9, 10.5, 4, 8), skin);
    leftArm.position.set(-1.1, 20.5, -12.8);
    leftArm.rotation.z = -0.07;
    const leftHand = new THREE.Mesh(new THREE.SphereGeometry(3.4, 10, 8), skin);
    leftHand.position.set(-1.4, 12.0, -12.8);

    bodyGroup.add(
      belt, buckle, holster, placket, ...buttons, badgeStar,
      epL, epR, epStarL, epStarR, tabL, tabR,
      leftSleeve, leftArm, leftHand,
    );
  }

  if (rig.outfit === 'white_school_shirt') {
    const slimX = 0.80;
    const slimZ = 0.84;
    torso.scale.set(slimX, 1.0, slimZ);
    leftLeg.scale.set(0.84, 1.0, 0.84);
    rightLeg.scale.set(0.84, 1.0, 0.84);
    leftLeg.position.z = -4.9;
    rightLeg.position.z = 4.9;

    const navy = new THREE.MeshStandardMaterial({ color: 0x1e3a8a, roughness: 0.55 });
    const stripeBlack = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.62 });
    const trim = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.58 });
    const shirtWhite = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.62 });
    const skin = new THREE.MeshStandardMaterial({ color: rig.skinColor || '#ffd8b8', roughness: 0.6 });
    const frontX = (z, y, offset = 0.30) => {
      const rx = (12 - (y - 26) * 0.083) * slimX;
      const rz = (12 - (y - 26) * 0.083) * slimZ;
      const normZ = Math.min(0.99, Math.abs(z) / Math.max(0.1, rz));
      return rx * Math.sqrt(Math.max(0, 1 - normZ * normZ)) + offset;
    };
    const stripe = (y, material) => {
      const points = [];
      for (let i = 0; i <= 10; i++) {
        const z = -8.4 + i * 1.68;
        points.push(new THREE.Vector3(frontX(z, y, 0.38), y, z));
      }
      return new THREE.Mesh(
        new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 28, 0.44, 6, false),
        material,
      );
    };

    // Sọc đôi xanh đậm chạy ngang ngực.
    const chestStripeTop = stripe(31.5, stripeBlack);
    const chestStripeBottom = stripe(29.7, stripeBlack);

    // Nẹp giữa áo với các nút nhỏ chạy dọc.
    const placket = new THREE.Mesh(new THREE.BoxGeometry(0.45, 17, 1.7), shirtWhite);
    placket.position.set(frontX(0, 29), 29, 0);
    const buttons = [];
    const buttonMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.38 });
    for (let i = 0; i < 6; i++) {
      const y = 36 - i * 2.7;
      const button = new THREE.Mesh(new THREE.SphereGeometry(0.5, 8, 8), buttonMat);
      button.position.set(frontX(0, y, 0.62), y, 0);
      buttons.push(button);
    }

    // Túi ngực viền xanh và huy hiệu tròn bên ngực còn lại.
    const pocketZ = 4.45;
    const pocketBorder = new THREE.Mesh(new THREE.BoxGeometry(0.5, 5.4, 5.1), trim);
    pocketBorder.position.set(frontX(pocketZ, 34, 0.28), 34, pocketZ);
    const pocket = new THREE.Mesh(new THREE.BoxGeometry(0.46, 4.9, 4.7), shirtWhite);
    pocket.position.set(frontX(pocketZ, 34, 0.58), 34, pocketZ);
    const pocketTop = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.5, 4.9), navy);
    pocketTop.position.set(frontX(pocketZ, 36.45, 0.42), 36.45, pocketZ);
    const pocketEdge = new THREE.Mesh(new THREE.BoxGeometry(0.62, 3.9, 0.48), navy);
    pocketEdge.position.set(frontX(pocketZ + 2.1, 34, 0.44), 34, pocketZ + 2.1);

    const badge = createSchoolBadge();
    badge.position.set(frontX(-4.5, 35, 0.52), 35, -4.5);

    // Tay áo ngắn màu trắng ôm gọn vai, lộ cẳng tay và bàn tay.
    const leftSleeve = new THREE.Mesh(new THREE.BoxGeometry(7.2, 11.5, 7.2), shirtWhite);
    leftSleeve.position.set(-0.6, 31, -11.6);
    leftSleeve.rotation.z = -0.14;
    const leftArm = new THREE.Mesh(new THREE.CapsuleGeometry(2.75, 11, 4, 8), skin);
    leftArm.position.set(-1.1, 20.2, -11.6);
    leftArm.rotation.z = -0.07;
    const leftHand = new THREE.Mesh(new THREE.SphereGeometry(3.25, 10, 8), skin);
    leftHand.position.set(-1.4, 11.4, -11.6);

    bodyGroup.add(
      chestStripeTop, chestStripeBottom, placket, ...buttons,
      pocketBorder, pocket, pocketTop, pocketEdge, badge,
      leftSleeve, leftArm, leftHand,
    );
  }

  if (rig.outfit === 'doctor_white_coat') {
    const coatWhite = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.68, side: THREE.DoubleSide });
    const coatEdge = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.6, side: THREE.DoubleSide });
    const shirtBlue = new THREE.MeshStandardMaterial({ color: 0x7dd3fc, roughness: 0.58, side: THREE.DoubleSide });
    const crossRed = new THREE.MeshBasicMaterial({ color: 0xef4444 });
    const stethoscopeMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.44, metalness: 0.25 });
    const frontX = (z, y, offset = 0.38) => {
      const radius = 12 - (y - 26) * 0.083;
      const normZ = Math.min(0.99, Math.abs(z) / Math.max(0.1, radius));
      return radius * Math.sqrt(Math.max(0, 1 - normZ * normZ)) + offset;
    };
    const makePatch = (points, material, offset = 0.45) => {
      const shape = new THREE.Shape();
      points.forEach(([z, y], index) => index === 0 ? shape.moveTo(z, y) : shape.lineTo(z, y));
      shape.closePath();
      const geometry = new THREE.ShapeGeometry(shape, 8);
      const positions = geometry.attributes.position;
      for (let i = 0; i < positions.count; i++) {
        const z = positions.getX(i);
        const y = positions.getY(i);
        positions.setXYZ(i, frontX(z, y, offset), y, z);
      }
      geometry.computeVertexNormals();
      return new THREE.Mesh(geometry, material);
    };

    // Áo trong xanh nhạt nằm giữa hai vạt blouse trắng.
    const innerShirt = makePatch([[-3.5, 38], [3.5, 38], [3.5, 16], [-3.5, 16]], shirtBlue, 0.42);
    const lapelL = makePatch([[-9.4, 38], [-3.2, 37], [-1.1, 29], [-4.4, 31], [-8.8, 27]], coatWhite, 0.72);
    const lapelR = makePatch([[9.4, 38], [3.2, 37], [1.1, 29], [4.4, 31], [8.8, 27]], coatWhite, 0.72);
    const seamL = makePatch([[-8.7, 37.4], [-7.9, 37.5], [-4.8, 30.3], [-5.5, 30.0]], coatEdge, 0.9);
    const seamR = makePatch([[8.7, 37.4], [7.9, 37.5], [4.8, 30.3], [5.5, 30.0]], coatEdge, 0.9);
    const coatButtons = [];
    const buttonMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.12, roughness: 0.4 });
    for (let i = 0; i < 5; i++) {
      const y = 28 - i * 2.5;
      const button = new THREE.Mesh(new THREE.SphereGeometry(0.72, 8, 8), buttonMat);
      button.position.set(frontX(0, y, 0.9), y, 0);
      coatButtons.push(button);
    }

    // Túi áo ngực với dấu thập y tế đỏ.
    const pocket = makePatch([[5.2, 34.5], [8.8, 34.5], [8.8, 29.3], [5.2, 29.3]], coatEdge, 0.9);
    const pocketFace = makePatch([[5.45, 34.2], [8.55, 34.2], [8.55, 29.6], [5.45, 29.6]], coatWhite, 1.02);
    const crossV = new THREE.Mesh(new THREE.BoxGeometry(0.45, 3.0, 0.78), crossRed);
    crossV.position.set(frontX(6.9, 32.0, 1.24), 32.0, 6.9);
    const crossH = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.78, 2.7), crossRed);
    crossH.position.set(frontX(6.9, 32.0, 1.24), 32.0, 6.9);

    // Ống nghe xanh đậm vòng qua cổ áo, kết thúc bằng mặt nghe bạc.
    const stethoscopeCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(frontX(-2.8, 38, 1.0), 38, -2.8),
      new THREE.Vector3(frontX(-4.2, 34, 1.0), 34, -4.2),
      new THREE.Vector3(frontX(-3.0, 29.5, 1.0), 29.5, -3.0),
      new THREE.Vector3(frontX(0, 27.5, 1.0), 27.5, 0),
      new THREE.Vector3(frontX(3.0, 29.5, 1.0), 29.5, 3.0),
      new THREE.Vector3(frontX(4.2, 34, 1.0), 34, 4.2),
      new THREE.Vector3(frontX(2.8, 38, 1.0), 38, 2.8),
    ]);
    const stethoscope = new THREE.Mesh(new THREE.TubeGeometry(stethoscopeCurve, 32, 0.62, 7, false), stethoscopeMat);
    const chestpiece = new THREE.Mesh(new THREE.CylinderGeometry(1.45, 1.45, 0.8, 12), coatEdge);
    chestpiece.rotation.z = Math.PI / 2;
    chestpiece.position.set(frontX(0, 27.5, 1.65), 27.5, 0);

    const skin = new THREE.MeshStandardMaterial({ color: rig.skinColor || '#d9a987', roughness: 0.58 });
    const leftSleeve = new THREE.Mesh(new THREE.BoxGeometry(7.5, 13.5, 7.5), coatWhite);
    leftSleeve.position.set(-1.0, 32.2, -12.8);
    leftSleeve.rotation.z = -0.12;
    const leftCuff = new THREE.Mesh(new THREE.BoxGeometry(7.7, 2.0, 7.7), coatEdge);
    leftCuff.position.set(-1.2, 25.3, -12.8);
    const leftForearm = new THREE.Mesh(new THREE.CapsuleGeometry(2.7, 7.8, 4, 8), skin);
    leftForearm.position.set(-1.4, 18.5, -12.8);
    const leftHand = new THREE.Mesh(new THREE.SphereGeometry(3.1, 10, 8), skin);
    leftHand.position.set(-1.5, 12.8, -12.8);

    bodyGroup.add(innerShirt, lapelL, lapelR, seamL, seamR, ...coatButtons, pocket, pocketFace, crossV, crossH, stethoscope, chestpiece, leftSleeve, leftCuff, leftForearm, leftHand);
  }

  if (rig.outfit === 'argentina_messi_10') {
    const skyBlue = new THREE.MeshStandardMaterial({ color: 0x75bde8, roughness: 0.5, metalness: 0.02, side: THREE.DoubleSide });
    const white = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.58 });
    const navy = new THREE.MeshStandardMaterial({ color: 0x172554, roughness: 0.48 });
    const skin = new THREE.MeshStandardMaterial({ color: rig.skinColor || '#d5a184', roughness: 0.58 });
    torso.material = white;
    torso.scale.set(1, 1, 1.08);

    const frontX = (z, y, offset = 0.34) => {
      const radius = 12 - (y - 26) * 0.083;
      const normZ = Math.min(0.98, Math.abs(z) / Math.max(0.1, radius));
      return radius * Math.sqrt(Math.max(0, 1 - normZ * normZ)) + offset;
    };
    const makeStripe = (centerZ, side = 1) => {
      const positions = [];
      const indices = [];
      const segments = 22;
      for (let i = 0; i <= segments; i++) {
        const y = 15.5 + (21 * i) / segments;
        for (const z of [centerZ - 1.75, centerZ + 1.75]) {
          positions.push(side * frontX(z, y, 0.42), y, z);
        }
        if (i < segments) {
          const a = i * 2;
          indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
        }
      }
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geometry.setIndex(indices);
      geometry.computeVertexNormals();
      return new THREE.Mesh(geometry, skyBlue);
    };

    // Argentina's white and sky-blue bands wrap around both the front and back.
    bodyGroup.add(
      makeStripe(-6), makeStripe(0), makeStripe(6),
      makeStripe(-6, -1), makeStripe(0, -1), makeStripe(6, -1)
    );

    // Dark shoulder tape, matching the three stripes on the reference shirt.
    const shoulderStripeMat = new THREE.MeshStandardMaterial({ color: 0x172033, roughness: 0.5 });
    for (const side of [-1, 1]) {
      for (let i = 0; i < 3; i++) {
        const startZ = side * (2.7 + i * 0.82);
        const endZ = side * (8.3 + i * 0.82);
        const startY = 37.1 - i * 0.22;
        const endY = 34.1 - i * 0.42;
        const curve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(frontX(startZ, startY, 0.58), startY, startZ),
          new THREE.Vector3(frontX((startZ + endZ) / 2, (startY + endY) / 2, 0.58), (startY + endY) / 2, (startZ + endZ) / 2),
          new THREE.Vector3(frontX(endZ, endY, 0.58), endY, endZ),
        ]);
        bodyGroup.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 12, 0.34, 6, false), shoulderStripeMat));
      }
    }

    // Navy outer collar with the pale-blue inner edge from the jersey.
    const collarOuter = new THREE.Mesh(new THREE.TorusGeometry(4.8, 0.72, 6, 18), navy);
    collarOuter.rotation.x = Math.PI / 2;
    collarOuter.position.y = 38.1;
    const collarInner = new THREE.Mesh(new THREE.TorusGeometry(4.25, 0.38, 6, 18), skyBlue);
    collarInner.rotation.x = Math.PI / 2;
    collarInner.position.y = 38.18;
    bodyGroup.add(collarOuter, collarInner);

    const makeChestDecal = (draw, width, height, z, y, offset = 1.25) => {
      const canvas = document.createElement('canvas');
      canvas.width = 256;
      canvas.height = 256;
      const ctx = canvas.getContext('2d');
      draw(ctx, 256, 256);
      const texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      const material = new THREE.MeshBasicMaterial({ map: texture, transparent: true, side: THREE.DoubleSide });
      const decal = new THREE.Mesh(new THREE.PlaneGeometry(width, height), material);
      decal.rotation.y = Math.PI / 2;
      decal.position.set(frontX(z, y, offset), y, z);
      bodyGroup.add(decal);
      return decal;
    };
    const makeBackText = (text, width, height, y) => {
      const canvas = document.createElement('canvas');
      canvas.width = 512;
      canvas.height = 192;
      const ctx = canvas.getContext('2d');
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = '#172554';
      ctx.font = 'bold 112px Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, 256, 100);
      const texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      const decal = new THREE.Mesh(
        new THREE.PlaneGeometry(width, height),
        new THREE.MeshBasicMaterial({ map: texture, transparent: true, side: THREE.DoubleSide })
      );
      decal.rotation.y = -Math.PI / 2;
      decal.position.set(-frontX(0, y, 1.5), y, 0);
      bodyGroup.add(decal);
    };

    // AFA crest, three stars and the FIFA champions patch on the chest.
    makeChestDecal((ctx) => {
      ctx.fillStyle = '#d4af37';
      ctx.strokeStyle = '#b38b28';
      ctx.lineWidth = 9;
      ctx.beginPath();
      ctx.moveTo(128, 56); ctx.lineTo(207, 69); ctx.lineTo(196, 175);
      ctx.lineTo(128, 218); ctx.lineTo(60, 175); ctx.lineTo(49, 69); ctx.closePath();
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(73, 83, 110, 89);
      ctx.fillStyle = '#75bde8';
      ctx.fillRect(80, 83, 30, 89); ctx.fillRect(146, 83, 30, 89);
      ctx.fillStyle = '#172554';
      ctx.font = 'bold 43px Arial, sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('AFA', 128, 157);
      ctx.fillStyle = '#d4af37';
      ctx.font = 'bold 34px Arial, sans-serif';
      for (const x of [88, 128, 168]) {
        ctx.beginPath();
        ctx.moveTo(x, 25); ctx.lineTo(x + 8, 43); ctx.lineTo(x + 28, 44);
        ctx.lineTo(x + 13, 56); ctx.lineTo(x + 18, 75); ctx.lineTo(x, 64);
        ctx.lineTo(x - 18, 75); ctx.lineTo(x - 13, 56); ctx.lineTo(x - 28, 44);
        ctx.lineTo(x - 8, 43); ctx.closePath(); ctx.fill();
      }
    }, 5.3, 6.4, 5.7, 32.5);
    makeChestDecal((ctx) => {
      ctx.fillStyle = '#c6a13a';
      ctx.beginPath(); ctx.moveTo(72, 28); ctx.lineTo(184, 28); ctx.lineTo(200, 178); ctx.lineTo(128, 226); ctx.lineTo(56, 178); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(80, 52, 96, 112);
      ctx.fillStyle = '#b38b28'; ctx.textAlign = 'center';
      ctx.font = 'bold 42px Arial, sans-serif'; ctx.fillText('FIFA', 128, 111);
      ctx.font = 'bold 22px Arial, sans-serif'; ctx.fillText('WORLD CHAMPIONS', 128, 139);
      ctx.font = 'bold 25px Arial, sans-serif'; ctx.fillText('2022', 128, 164);
    }, 4.3, 5.2, 0, 32.7, 1.4);
    makeChestDecal((ctx) => {
      ctx.fillStyle = '#c6a13a';
      ctx.beginPath(); ctx.moveTo(40, 185); ctx.lineTo(94, 65); ctx.lineTo(122, 65); ctx.lineTo(68, 185); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.moveTo(104, 185); ctx.lineTo(158, 45); ctx.lineTo(186, 45); ctx.lineTo(132, 185); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.moveTo(161, 185); ctx.lineTo(207, 89); ctx.lineTo(231, 89); ctx.lineTo(190, 185); ctx.closePath(); ctx.fill();
    }, 4.2, 3.7, -5.8, 32.5, 1.35);
    makeBackText('1893', 8.5, 3.2, 37.3);
    makeBackText('10', 14, 15, 25.5);

    // Short navy football sleeves and dark shorts finish the kit.
    const leftSleeve = new THREE.Mesh(new THREE.CylinderGeometry(4.1, 3.4, 8.5, 10), white);
    leftSleeve.position.set(-0.2, 32.6, -12.2);
    leftSleeve.rotation.z = -0.15;
    const leftCuff = new THREE.Mesh(new THREE.TorusGeometry(3.45, 0.55, 6, 12), navy);
    leftCuff.rotation.x = Math.PI / 2;
    leftCuff.position.set(-0.7, 28.3, -12.2);
    const leftForearm = new THREE.Mesh(new THREE.CapsuleGeometry(2.6, 7.5, 4, 8), skin);
    leftForearm.position.set(-1.1, 21.0, -12.2);
    const leftHand = new THREE.Mesh(new THREE.SphereGeometry(3.0, 10, 8), skin);
    leftHand.position.set(-1.2, 15.3, -12.2);
    const shorts = new THREE.Mesh(new THREE.CylinderGeometry(11.4, 11.8, 7, 14), navy);
    shorts.position.y = 12.5;
    const shortsTrim = new THREE.Mesh(new THREE.TorusGeometry(11.2, 0.62, 6, 18), skyBlue);
    shortsTrim.rotation.x = Math.PI / 2;
    shortsTrim.position.y = 16.1;
    bodyGroup.add(leftSleeve, leftCuff, leftForearm, leftHand, shorts, shortsTrim);
  }

  let cueIdleArm = null;
  let cueSupportArm = null;
  let cueSupportParts = null;
  if (rig.outfit === 'hust_student_blazer') {
    const jacketRed = new THREE.MeshStandardMaterial({ color: 0xb51620, roughness: 0.7 });
    const jacketLight = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.62 });
    const jacketDark = new THREE.MeshStandardMaterial({ color: 0x76131b, roughness: 0.6 });
    const zipperMat = new THREE.MeshStandardMaterial({ color: 0x292524, metalness: 0.45, roughness: 0.34 });
    const skin = new THREE.MeshStandardMaterial({ color: rig.skinColor || '#d3a082', roughness: 0.58 });
    torso.material = jacketRed;

    const frontX = (z, y, offset = 0.55) => {
      const radius = 12 - (y - 26) * 0.083;
      const normZ = Math.min(0.98, Math.abs(z) / Math.max(0.1, radius));
      return radius * Math.sqrt(Math.max(0, 1 - normZ * normZ)) + offset;
    };

    // Hood sits behind the head, with its red opening framing the face.
    const hood = new THREE.Mesh(new THREE.SphereGeometry(11.7, 18, 14), jacketRed);
    hood.position.set(-5.2, 44.2, 0);
    hood.scale.set(0.82, 1.05, 1.13);
    const hoodOpening = new THREE.Mesh(new THREE.TorusGeometry(10.1, 1.0, 8, 22), jacketDark);
    hoodOpening.rotation.y = Math.PI / 2;
    hoodOpening.position.set(4.6, 44.2, 0);
    const highCollar = new THREE.Mesh(new THREE.TorusGeometry(7.8, 1.55, 8, 18), jacketRed);
    highCollar.rotation.x = Math.PI / 2;
    highCollar.position.y = 36.9;
    bodyGroup.add(hood, hoodOpening, highCollar);

    // Center zip and the two curved raglan seams on the windbreaker.
    const zipper = new THREE.Mesh(new THREE.BoxGeometry(0.58, 21.5, 1.0), zipperMat);
    zipper.position.set(frontX(0, 26.5, 0.8), 26.5, 0);
    const zipperPull = new THREE.Mesh(new THREE.BoxGeometry(0.75, 2.2, 1.3), jacketLight);
    zipperPull.position.set(frontX(0, 36.1, 1.0), 36.1, 0);
    bodyGroup.add(zipper, zipperPull);
    for (const side of [-1, 1]) {
      const points = [
        new THREE.Vector3(frontX(side * 2.8, 36.1, 0.85), 36.1, side * 2.8),
        new THREE.Vector3(frontX(side * 6.8, 33.8, 0.85), 33.8, side * 6.8),
        new THREE.Vector3(frontX(side * 9.6, 29.8, 0.85), 29.8, side * 9.6),
      ];
      const seam = new THREE.Mesh(
        new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 14, 0.36, 6, false),
        jacketLight
      );
      bodyGroup.add(seam);

      // Slanted zip pockets with small dark pull tabs.
      const pocketPoints = [
        new THREE.Vector3(frontX(side * 7.2, 23.8, 0.9), 23.8, side * 7.2),
        new THREE.Vector3(frontX(side * 8.8, 17.6, 0.9), 17.6, side * 8.8),
      ];
      bodyGroup.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pocketPoints), 8, 0.32, 5, false), jacketDark));
      const pocketPull = new THREE.Mesh(new THREE.BoxGeometry(0.65, 1.8, 0.65), zipperMat);
      pocketPull.position.copy(pocketPoints[1]);
      bodyGroup.add(pocketPull);
    }

    // White HUST chest wordmark and circular sleeve seal, painted onto small decals.
    const wordCanvas = document.createElement('canvas');
    wordCanvas.width = 256; wordCanvas.height = 96;
    const wordCtx = wordCanvas.getContext('2d');
    wordCtx.fillStyle = '#ffffff';
    wordCtx.font = 'bold 67px Arial, sans-serif';
    wordCtx.textAlign = 'center'; wordCtx.textBaseline = 'middle';
    wordCtx.fillText('HUST', 128, 48);
    const wordTexture = new THREE.CanvasTexture(wordCanvas);
    wordTexture.colorSpace = THREE.SRGBColorSpace;
    const wordmark = new THREE.Mesh(
      new THREE.PlaneGeometry(5.8, 2.2),
      new THREE.MeshBasicMaterial({ map: wordTexture, transparent: true, side: THREE.DoubleSide })
    );
    wordmark.rotation.y = Math.PI / 2;
    wordmark.position.set(frontX(5.4, 33.1, 1.2), 33.1, 5.4);

    const patchCanvas = document.createElement('canvas');
    patchCanvas.width = 256; patchCanvas.height = 256;
    const patchCtx = patchCanvas.getContext('2d');
    patchCtx.strokeStyle = '#ffffff'; patchCtx.lineWidth = 13;
    patchCtx.beginPath(); patchCtx.arc(128, 128, 103, 0, Math.PI * 2); patchCtx.stroke();
    patchCtx.fillStyle = '#ffffff'; patchCtx.textAlign = 'center'; patchCtx.textBaseline = 'middle';
    patchCtx.font = 'bold 48px Arial, sans-serif'; patchCtx.fillText('HUST', 128, 120);
    patchCtx.font = 'bold 28px Arial, sans-serif'; patchCtx.fillText('1956', 128, 166);
    const patchTexture = new THREE.CanvasTexture(patchCanvas);
    patchTexture.colorSpace = THREE.SRGBColorSpace;
    const sleevePatch = new THREE.Mesh(
      new THREE.PlaneGeometry(4.4, 4.4),
      new THREE.MeshBasicMaterial({ map: patchTexture, transparent: true, side: THREE.DoubleSide })
    );
    sleevePatch.rotation.y = Math.PI / 2;
    sleevePatch.position.set(3.75, 33.5, -12.2);
    bodyGroup.add(wordmark);

    const skinHand = new THREE.Mesh(new THREE.SphereGeometry(3.1, 10, 8), skin);
    skinHand.position.set(-1.4, 12.7, -12.2);
    const idleSleeve = new THREE.Mesh(new THREE.BoxGeometry(8.0, 13.0, 8.0), jacketRed);
    idleSleeve.position.set(-0.7, 31.8, -12.2);
    idleSleeve.rotation.z = -0.12;
    const idleCuff = new THREE.Mesh(new THREE.BoxGeometry(7.8, 2.0, 7.8), jacketRed);
    idleCuff.position.set(-1.0, 25.2, -12.2);
    const idleForearm = new THREE.Mesh(new THREE.CapsuleGeometry(2.8, 8.2, 4, 8), skin);
    idleForearm.position.set(-1.2, 19.5, -12.2);
    cueIdleArm = new THREE.Group();
    cueIdleArm.add(idleSleeve, idleCuff, idleForearm, skinHand, sleevePatch);
    bodyGroup.add(cueIdleArm);

    // A separate articulated support arm is shown only while he braces the cue.
    cueSupportArm = new THREE.Group();
    const upperArm = new THREE.Mesh(new THREE.CylinderGeometry(3.3, 3.6, 1, 10), jacketRed);
    const lowerArm = new THREE.Mesh(new THREE.CylinderGeometry(2.8, 3.1, 1, 10), jacketRed);
    const wristCuff = new THREE.Mesh(new THREE.CylinderGeometry(3.0, 3.0, 1, 10), jacketLight);
    const supportHand = new THREE.Mesh(new THREE.SphereGeometry(2.9, 10, 8), skin);
    const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.85, 2.0, 3, 6), skin);
    cueSupportArm.add(upperArm, lowerArm, wristCuff, supportHand, thumb);
    cueSupportArm.visible = false;
    bodyGroup.add(cueSupportArm);
    cueSupportParts = { upperArm, lowerArm, wristCuff, supportHand, thumb };
  }

  // Đầu
  const headMat = rig.skinColor
    ? new THREE.MeshStandardMaterial({ color: new THREE.Color(rig.skinColor), roughness: 0.45 })
    : bodyMat;
  const head = new THREE.Mesh(new THREE.SphereGeometry(10.5, 16, 14), headMat);
  head.position.y = 44;
  head.castShadow = true;
  bodyGroup.add(head);

  // Trang phục học đường (áo sơ mi trắng lộ cổ + cà vạt xanh + áo gile học đường + cặp sau lưng)
  if (rig.outfit === 'school_casual') {
    const shirtChest = new THREE.Mesh(
      new THREE.CylinderGeometry(11.3, 11.8, 10, 14, 1, false, -0.7, 1.4),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.5 })
    );
    shirtChest.position.y = 31;
    shirtChest.rotation.y = Math.PI / 2;
    const tie = new THREE.Mesh(
      new THREE.BoxGeometry(2.5, 11, 2.5),
      new THREE.MeshStandardMaterial({ color: 0x2563eb })
    );
    tie.position.set(11.5, 29, 0);
    const backpack = new THREE.Mesh(
      new THREE.BoxGeometry(8, 16, 14),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.7 })
    );
    backpack.position.set(-12, 26, 0);
    backpack.castShadow = true;
    bodyGroup.add(shirtChest, tie, backpack);
  }

  // Hai mắt hướng về +X (dáng gọn, tròng trắng nhỏ tự nhiên + mi trên)
  const eyeGeo = new THREE.SphereGeometry(1.55, 12, 10);
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const pupilGeo = new THREE.SphereGeometry(0.98, 12, 10);
  const pupilMat = new THREE.MeshBasicMaterial({ color: 0x0b0b0f });
  const shineGeo = new THREE.SphereGeometry(0.26, 8, 8);
  const lidGeo = new THREE.BoxGeometry(0.38, 0.36, 3.0);
  const lidMat = new THREE.MeshBasicMaterial({ color: 0x18181b });

  const eyeL = new THREE.Mesh(eyeGeo, eyeMat);
  eyeL.scale.set(0.5, 0.72, 1.05);
  eyeL.position.set(9.85, 45.0, -3.45);
  const eyeR = new THREE.Mesh(eyeGeo, eyeMat);
  eyeR.scale.set(0.5, 0.72, 1.05);
  eyeR.position.set(9.85, 45.0, 3.45);

  const pupilL = new THREE.Mesh(pupilGeo, pupilMat);
  pupilL.scale.set(0.45, 0.95, 0.95);
  pupilL.position.set(10.36, 44.95, -3.45);
  const pupilR = new THREE.Mesh(pupilGeo, pupilMat);
  pupilR.scale.set(0.45, 0.95, 0.95);
  pupilR.position.set(10.36, 44.95, 3.45);

  const shineL = new THREE.Mesh(shineGeo, eyeMat);
  shineL.position.set(10.72, 45.3, -3.72);
  const shineR = new THREE.Mesh(shineGeo, eyeMat);
  shineR.position.set(10.72, 45.3, 3.18);

  const lidL = new THREE.Mesh(lidGeo, lidMat);
  lidL.position.set(10.35, 45.92, -3.45);
  lidL.rotation.x = 0.08;
  const lidR = new THREE.Mesh(lidGeo, lidMat);
  lidR.position.set(10.35, 45.92, 3.45);
  lidR.rotation.x = -0.08;

  bodyGroup.add(eyeL, eyeR, pupilL, pupilR, shineL, shineR, lidL, lidR);

  if (rig.headgear === 'minh_short_bangs') {
    const nose = new THREE.Mesh(new THREE.SphereGeometry(1.0, 10, 8), headMat);
    nose.scale.set(0.75, 0.78, 0.86);
    nose.position.set(10.25, 43.4, 0);
    const smileCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(9.95, 42.3, -2.3),
      new THREE.Vector3(10.25, 41.75, -1.2),
      new THREE.Vector3(10.45, 41.65, 0),
      new THREE.Vector3(10.25, 41.75, 1.2),
      new THREE.Vector3(9.95, 42.3, 2.3),
    ]);
    const smile = new THREE.Mesh(new THREE.TubeGeometry(smileCurve, 16, 0.3, 6, false), new THREE.MeshBasicMaterial({ color: 0x7c3f36 }));
    bodyGroup.add(nose, smile);
  }

  // Mũ / Băng đô đặc trưng
  if (rig.headgear === 'headband') {
    const band = new THREE.Mesh(
      new THREE.CylinderGeometry(11, 11, 4, 16),
      new THREE.MeshStandardMaterial({ color: 0xef4444 })
    );
    band.position.y = 48;
    bodyGroup.add(band);
  } else if (rig.headgear === 'wizard_hat') {
    const hat = new THREE.Mesh(
      new THREE.ConeGeometry(13, 22, 14),
      new THREE.MeshStandardMaterial({ color: 0x4c1d95 })
    );
    hat.position.y = 58;
    hat.castShadow = true;
    bodyGroup.add(hat);
  } else if (rig.headgear === 'hood') {
    const hood = new THREE.Mesh(
      new THREE.SphereGeometry(11.8, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55),
      new THREE.MeshStandardMaterial({ color: 0x065f46 })
    );
    hood.position.y = 44.5;
    bodyGroup.add(hood);
  } else if (rig.headgear === 'helmet') {
    const helm = new THREE.Mesh(
      new THREE.BoxGeometry(20, 12, 20),
      new THREE.MeshStandardMaterial({ color: 0xd97706, metalness: 0.4, roughness: 0.4 })
    );
    helm.position.y = 49;
    helm.castShadow = true;
    bodyGroup.add(helm);
  } else if (rig.headgear === 'messy_black_hair') {
    const hairMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.8 });
    const crown = new THREE.Mesh(new THREE.SphereGeometry(11.2, 14, 12, 0, Math.PI * 2, 0, Math.PI * 0.48), hairMat);
    crown.position.set(-1.5, 46.8, 0);
    crown.castShadow = true;
    bodyGroup.add(crown);
    const tufts = [
      [3, 54, -4, 4.0], [3, 54, 4, 4.0], [0, 56, 0, 4.5],
      [-4, 53, -5, 4.0], [-4, 53, 5, 4.0], [7.5, 51.5, -3.5, 2.8],
      [8.2, 51.8, 0, 3.0], [7.5, 51.5, 3.5, 2.8]
    ];
    for (const [tx, ty, tz, tr] of tufts) {
      const tMesh = new THREE.Mesh(new THREE.DodecahedronGeometry(tr, 0), hairMat);
      tMesh.position.set(tx, ty, tz);
      tMesh.castShadow = true;
      bodyGroup.add(tMesh);
    }
  } else if (rig.headgear === 'mohican_cheo') {
    const hairMat = new THREE.MeshStandardMaterial({ color: 0x111113, roughness: 0.72 });
    const fadeMat = new THREE.MeshStandardMaterial({ color: 0x2a2a30, roughness: 0.88 });

    // Phần fade cắt sát hai bên và sau gáy
    const fadeBase = new THREE.Mesh(new THREE.SphereGeometry(10.6, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.50), fadeMat);
    fadeBase.position.set(-1.1, 46.7, 0);
    fadeBase.scale.set(1.01, 0.98, 1.01);
    bodyGroup.add(fadeBase);

    // Dải mohican chính vuốt chéo từ sau-trái ra trước-phải
    const ridgeSegments = [
      { pos: [-7.0, 51.0, -2.1], size: [4.2, 4.4, 5.2], rx: 0.14, ry: -0.22, rz: 0.25 },
      { pos: [-3.8, 53.8, -1.2], size: [4.8, 5.8, 6.2], rx: 0.18, ry: -0.20, rz: 0.15 },
      { pos: [-0.2, 55.6, -0.1], size: [5.4, 6.8, 6.8], rx: 0.22, ry: -0.18, rz: -0.06 },
      { pos: [3.4, 55.8, 1.1], size: [5.2, 6.4, 6.4], rx: 0.26, ry: -0.22, rz: -0.26 },
      { pos: [6.8, 54.0, 2.3], size: [4.8, 5.0, 5.6], rx: 0.28, ry: -0.32, rz: -0.48 },
    ];
    for (const seg of ridgeSegments) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(...seg.size), hairMat);
      m.position.set(...seg.pos);
      m.rotation.set(seg.rx, seg.ry, seg.rz);
      m.castShadow = true;
      bodyGroup.add(m);
    }

    // Các lọn nhọn tỉa layer chéo hướng lên và lệch sang phải trước trán
    const spikes = [
      { pos: [9.0, 52.3, 3.0], r: 2.6, h: 6.2, rx: 0.35, ry: -0.25, rz: -0.92 },
      { pos: [5.8, 56.8, 1.9], r: 2.7, h: 6.4, rx: 0.30, ry: -0.18, rz: -0.58 },
      { pos: [1.8, 58.2, 0.7], r: 2.9, h: 6.6, rx: 0.24, ry: -0.16, rz: -0.30 },
      { pos: [-2.4, 56.8, -0.7], r: 2.6, h: 5.8, rx: 0.18, ry: -0.18, rz: -0.02 },
    ];
    for (const sp of spikes) {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(sp.r, sp.h, 6), hairMat);
      cone.position.set(...sp.pos);
      cone.rotation.set(sp.rx, sp.ry, sp.rz);
      cone.castShadow = true;
      bodyGroup.add(cone);
    }
  } else if (rig.headgear === 'boy_hai_mai') {
    const hairMat = new THREE.MeshStandardMaterial({ color: 0x151518, roughness: 0.72 });
    const napeMat = new THREE.MeshStandardMaterial({ color: 0x222228, roughness: 0.85 });

    // Nền tóc ôm đầu hai bên + sau gáy (cắt gọn kiểu two-block)
    const cap = new THREE.Mesh(new THREE.SphereGeometry(11.2, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.54), napeMat);
    cap.position.set(-0.9, 46.5, 0);
    cap.scale.set(1.03, 0.96, 1.05);
    cap.castShadow = true;
    bodyGroup.add(cap);

    // Hai múi tóc đỉnh đầu rẽ ngôi giữa (để khe chữ V ở z = 0)
    const topLeft = new THREE.Mesh(new THREE.SphereGeometry(6.8, 12, 10), hairMat);
    topLeft.position.set(-0.4, 52.2, -4.6);
    topLeft.scale.set(1.38, 0.76, 0.96);
    topLeft.rotation.set(0.24, 0.08, -0.05);
    topLeft.castShadow = true;
    const topRight = topLeft.clone();
    topRight.position.z = 4.6;
    topRight.rotation.set(-0.24, -0.08, -0.05);
    bodyGroup.add(topLeft, topRight);

    // Hai mái rủ chéo sang hai bên trán tạo khe ngôi giữa rõ ràng
    const makeCurtain = (side) => {
      const upper = new THREE.Mesh(new THREE.BoxGeometry(5.6, 5.2, 5.2), hairMat);
      upper.position.set(6.4, 51.4, side * 4.5);
      upper.rotation.set(side * -0.45, side * -0.26, -0.22);
      upper.castShadow = true;

      const lower = new THREE.Mesh(new THREE.BoxGeometry(4.4, 6.2, 3.6), hairMat);
      lower.position.set(7.6, 48.2, side * 7.2);
      lower.rotation.set(side * -0.22, side * -0.18, -0.16);
      lower.castShadow = true;

      const temple = new THREE.Mesh(new THREE.BoxGeometry(5.2, 6.6, 2.8), hairMat);
      temple.position.set(2.0, 47.4, side * 9.8);
      temple.rotation.set(side * -0.10, 0, -0.06);
      temple.castShadow = true;

      bodyGroup.add(upper, lower, temple);
    };
    makeCurtain(-1);
    makeCurtain(1);

    // Phần tóc sau gáy phồng nhẹ ôm cổ
    const back = new THREE.Mesh(new THREE.SphereGeometry(7.2, 12, 10), hairMat);
    back.position.set(-6.4, 48.5, 0);
    back.scale.set(0.76, 1.02, 1.24);
    back.castShadow = true;
    bodyGroup.add(back);
  } else if (rig.headgear === 'minh_short_bangs') {
    const hairMat = new THREE.MeshStandardMaterial({ color: 0x151518, roughness: 0.76 });
    const sideMat = new THREE.MeshStandardMaterial({ color: 0x222228, roughness: 0.84 });
    const cap = new THREE.Mesh(new THREE.SphereGeometry(11.2, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.54), sideMat);
    cap.position.set(-0.7, 46.5, 0);
    cap.scale.set(1.02, 0.96, 1.04);
    cap.castShadow = true;
    const crown = new THREE.Mesh(new THREE.SphereGeometry(9.7, 16, 12), hairMat);
    crown.position.set(-0.6, 51.4, 0);
    crown.scale.set(1.08, 0.66, 1.05);
    crown.castShadow = true;
    bodyGroup.add(cap, crown);
    const fringe = [
      [6.6, 49.2, -5.8, 3.4], [7.6, 49.0, -3.5, 3.5], [8.0, 48.9, -1.1, 3.3],
      [8.0, 48.9, 1.2, 3.3], [7.5, 49.0, 3.6, 3.5], [6.5, 49.2, 5.8, 3.4],
    ];
    for (const [x, y, z, radius] of fringe) {
      const lock = new THREE.Mesh(new THREE.SphereGeometry(radius, 10, 8), hairMat);
      lock.position.set(x, y, z);
      lock.scale.set(0.78, 0.78, 1.0);
      lock.castShadow = true;
      bodyGroup.add(lock);
    }
    for (const side of [-1, 1]) {
      const sideLock = new THREE.Mesh(new THREE.SphereGeometry(4.1, 10, 8), hairMat);
      sideLock.position.set(1.2, 47.8, side * 8.2);
      sideLock.scale.set(0.8, 1.0, 0.72);
      bodyGroup.add(sideLock);
    }
    const back = new THREE.Mesh(new THREE.SphereGeometry(6.9, 12, 10), hairMat);
    back.position.set(-6.4, 47.7, 0);
    back.scale.set(0.78, 0.9, 1.12);
    bodyGroup.add(back);
  } else if (rig.headgear === 'dung_hair_glasses') {
    const hairMat = new THREE.MeshStandardMaterial({ color: 0x1a1a1f, roughness: 0.82 });
    const fadeMat = new THREE.MeshStandardMaterial({ color: 0x2a2a31, roughness: 0.88 });

    // Tóc ngắn gọn gàng kiểu công an (ôm sát đầu, mái ngắn trên trán)
    const cap = new THREE.Mesh(new THREE.SphereGeometry(10.95, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.48), fadeMat);
    cap.position.set(-0.6, 46.8, 0);
    cap.scale.set(1.02, 0.94, 1.03);
    cap.castShadow = true;
    bodyGroup.add(cap);

    const topCrop = new THREE.Mesh(new THREE.SphereGeometry(9.6, 14, 10), hairMat);
    topCrop.position.set(0.2, 51.8, 0);
    topCrop.scale.set(1.06, 0.48, 0.94);
    topCrop.castShadow = true;
    bodyGroup.add(topCrop);

    const shortFringe = [
      [6.4, 52.0, -3.6, 2.2], [7.2, 52.2, -1.2, 2.3],
      [7.2, 52.2, 1.2, 2.3], [6.4, 52.0, 3.6, 2.2],
    ];
    for (const [fx, fy, fz, fr] of shortFringe) {
      const m = new THREE.Mesh(new THREE.SphereGeometry(fr, 8, 8), hairMat);
      m.position.set(fx, fy, fz);
      m.scale.set(0.75, 0.65, 1.05);
      m.castShadow = true;
      bodyGroup.add(m);
    }

    // Mắt kính gọng đen to gấp đôi (bản lớn rõ nét)
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.30, metalness: 0.18 });
    const makeFrame = (side) => {
      const g = new THREE.Group();
      const top = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.85, 8.2), frameMat);
      top.position.set(0, 2.85, 0);
      const bot = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.82, 7.6), frameMat);
      bot.position.set(0, -2.75, 0);
      const outer = new THREE.Mesh(new THREE.BoxGeometry(0.95, 5.6, 0.88), frameMat);
      outer.position.set(0, 0.05, side * 3.85);
      const inner = new THREE.Mesh(new THREE.BoxGeometry(0.95, 5.5, 0.85), frameMat);
      inner.position.set(0, 0.05, -side * 3.55);
      const lens = new THREE.Mesh(
        new THREE.PlaneGeometry(7.2, 5.2),
        new THREE.MeshBasicMaterial({ color: 0xe2e8f0, transparent: true, opacity: 0.18, side: THREE.DoubleSide })
      );
      lens.rotation.y = Math.PI / 2;
      lens.position.set(-0.15, 0.05, 0);
      g.add(top, bot, outer, inner, lens);
      g.position.set(11.1, 44.9, side * 4.55);
      bodyGroup.add(g);
    };
    makeFrame(-1);
    makeFrame(1);
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.82, 2.2), frameMat);
    bridge.position.set(11.1, 45.4, 0);
    const templeL = new THREE.Mesh(new THREE.BoxGeometry(9.6, 0.78, 0.72), frameMat);
    templeL.position.set(6.5, 45.4, -8.5);
    const templeR = templeL.clone();
    templeR.position.z = 8.5;
    bodyGroup.add(bridge, templeL, templeR);
  } else if (rig.headgear === 'fluffy_black_bangs_glasses') {
    const hairMat = new THREE.MeshStandardMaterial({ color: 0x161618, roughness: 0.85 });
    const crown = new THREE.Mesh(new THREE.SphereGeometry(11.6, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.56), hairMat);
    crown.position.set(-0.6, 46.2, 0);
    crown.scale.set(1.05, 0.95, 1.12);
    crown.castShadow = true;
    bodyGroup.add(crown);
    const bangTufts = [
      [6.5, 49.5, -5.2, 3.8], [7.8, 49.8, -2.0, 4.1], [8.1, 49.8, 1.5, 4.1],
      [6.6, 49.4, 5.0, 3.8], [2.0, 53.2, -6.5, 4.4], [2.0, 53.2, 6.5, 4.4],
      [-3.5, 51.0, -7.2, 4.6], [-3.5, 51.0, 7.2, 4.6], [-6.5, 47.0, 0, 5.2],
    ];
    for (const [tx, ty, tz, tr] of bangTufts) {
      const puff = new THREE.Mesh(new THREE.SphereGeometry(tr, 10, 8), hairMat);
      puff.position.set(tx, ty, tz);
      puff.scale.set(0.85, 0.92, 1.08);
      puff.castShadow = true;
      bodyGroup.add(puff);
    }
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.3, metalness: 0.2 });
    const rimL = new THREE.Mesh(new THREE.TorusGeometry(3.0, 0.55, 6, 4), frameMat);
    rimL.rotation.y = Math.PI / 2;
    rimL.rotation.x = Math.PI / 4;
    rimL.position.set(10.6, 44.8, -3.5);
    const rimR = rimL.clone();
    rimR.position.z = 3.5;
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.8, 2.6), frameMat);
    bridge.position.set(10.6, 45.1, 0);
    const templeL = new THREE.Mesh(new THREE.BoxGeometry(8.5, 0.65, 0.6), frameMat);
    templeL.position.set(6.5, 45.2, -6.8);
    const templeR = templeL.clone();
    templeR.position.z = 6.8;
    const lensMat = new THREE.MeshBasicMaterial({ color: 0xe2e8f0, transparent: true, opacity: 0.22 });
    const lensL = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 3.6), lensMat);
    lensL.rotation.y = Math.PI / 2;
    lensL.position.set(10.4, 44.8, -3.5);
    const lensR = lensL.clone();
    lensR.position.z = 3.5;
    bodyGroup.add(rimL, rimR, bridge, templeL, templeR, lensL, lensR);
  }

  if (hero.heroId === 'minh_anh' || hero.heroId === 'dat_trinh') {
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x171717, roughness: 0.32, metalness: 0.12 });
    const lensMat = new THREE.MeshBasicMaterial({ color: 0xe2e8f0, transparent: true, opacity: 0.2, side: THREE.DoubleSide });
    for (const side of [-1, 1]) {
      const frame = new THREE.Mesh(new THREE.TorusGeometry(3.15, 0.48, 6, 4), frameMat);
      frame.rotation.y = Math.PI / 2;
      frame.position.set(10.55, 44.8, side * 3.5);
      const lens = new THREE.Mesh(new THREE.PlaneGeometry(5.4, 4.6), lensMat);
      lens.rotation.y = Math.PI / 2;
      lens.position.set(10.48, 44.8, side * 3.5);
      bodyGroup.add(frame, lens);
    }
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.7, 1.9), frameMat);
    bridge.position.set(10.7, 45.0, 0);
    const templeL = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.55, 0.55), frameMat);
    templeL.position.set(6.6, 45.0, -6.4);
    const templeR = templeL.clone();
    templeR.position.z = 6.4;
    bodyGroup.add(bridge, templeL, templeR);
  }

  // Tay & Vũ khí hướng về +X
  const weaponArm = new THREE.Group();
  weaponArm.position.set(4, 28, 14);
  let heldFlask = null;
  let heldSword = null;
  let heldPistol = null;
  let heldBaton = null;
  let heldSyringe = null;
  let heldRacket = null;
  let heldCue = null;
  if (rig.weapon === 'pistol') {
    const sleeveMat = new THREE.MeshStandardMaterial({ color: 0x163529, roughness: 0.62 });
    const skinMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(rig.skinColor || '#e6bea0'), roughness: 0.56 });
    const gunMetal = new THREE.MeshStandardMaterial({ color: 0x1f2937, metalness: 0.72, roughness: 0.28 });
    const gunDark = new THREE.MeshStandardMaterial({ color: 0x09090b, roughness: 0.55, metalness: 0.35 });
    const tipMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.6, roughness: 0.3 });

    const sleeve = new THREE.Mesh(new THREE.BoxGeometry(7.8, 12, 7.8), sleeveMat);
    sleeve.position.set(-4.2, 3.2, -1.2);
    sleeve.rotation.z = -0.14;
    sleeve.castShadow = true;
    const forearm = new THREE.Mesh(new THREE.CapsuleGeometry(2.9, 9.5, 4, 8), skinMat);
    forearm.position.set(1.2, -0.8, -0.6);
    forearm.rotation.z = 1.15;
    forearm.castShadow = true;
    const hand = new THREE.Mesh(new THREE.SphereGeometry(3.4, 10, 8), skinMat);
    hand.position.set(6.5, -0.4, 0);

    // Súng lục bán tự động nhỏ gọn
    heldPistol = new THREE.Group();
    const grip = new THREE.Mesh(new THREE.BoxGeometry(3.2, 6.2, 2.2), gunDark);
    grip.position.set(0, -2.0, 0);
    grip.rotation.z = 0.18;
    const slide = new THREE.Mesh(new THREE.BoxGeometry(10.5, 3.1, 2.4), gunMetal);
    slide.position.set(3.2, 1.5, 0);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.85, 2.2, 10), gunDark);
    barrel.rotation.z = Math.PI / 2;
    barrel.position.set(9.2, 1.6, 0);
    const guard = new THREE.Mesh(new THREE.BoxGeometry(2.8, 1.4, 0.8), gunDark);
    guard.position.set(2.2, -0.4, 0);
    heldPistol.add(grip, slide, barrel, guard);
    heldPistol.position.set(7.4, -0.2, 0);
    heldPistol.visible = true;

    // Gậy công an màu trắng có khoang giữa đen giống ảnh (to gấp đôi 2x)
    heldBaton = new THREE.Group();
    const batonWhiteMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.42, metalness: 0.08 });
    const batonBlackMat = new THREE.MeshStandardMaterial({ color: 0x09090b, roughness: 0.25, metalness: 0.22 });
    const cordMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.78 });

    // Đuôi gậy bo tròn + dây treo cổ tay màu trắng
    const pommel = new THREE.Mesh(new THREE.CylinderGeometry(2.35, 2.0, 3.0, 12), batonWhiteMat);
    pommel.rotation.z = Math.PI / 2;
    pommel.position.set(-4.5, 0, 0);
    const cordLoop = new THREE.Mesh(new THREE.TorusGeometry(3.1, 0.42, 6, 14), cordMat);
    cordLoop.position.set(-7.6, -1.6, 0);
    cordLoop.rotation.z = 0.5;

    // Cán cầm trắng có các rãnh khía ngang
    const handleCore = new THREE.Mesh(new THREE.CylinderGeometry(2.15, 2.25, 11.5, 12), batonWhiteMat);
    handleCore.rotation.z = Math.PI / 2;
    handleCore.position.set(2.5, 0, 0);
    for (let i = 0; i < 6; i++) {
      const rib = new THREE.Mesh(new THREE.TorusGeometry(2.28, 0.38, 6, 12), batonWhiteMat);
      rib.rotation.y = Math.PI / 2;
      rib.position.set(-1.6 + i * 1.65, 0, 0);
      heldBaton.add(rib);
    }

    // Vòng chặn tròn trắng phân cách cán và thân
    const guardRing = new THREE.Mesh(new THREE.CylinderGeometry(3.15, 3.15, 1.9, 14), batonWhiteMat);
    guardRing.rotation.z = Math.PI / 2;
    guardRing.position.set(8.6, 0, 0);

    // Thân gậy trên màu trắng -> khoang giữa màu đen bóng -> đầu gậy trắng bo tròn
    const upperWhite = new THREE.Mesh(new THREE.CylinderGeometry(1.95, 2.25, 14.0, 12), batonWhiteMat);
    upperWhite.rotation.z = Math.PI / 2;
    upperWhite.position.set(16.4, 0, 0);

    const blackBand = new THREE.Mesh(new THREE.CylinderGeometry(1.92, 1.98, 13.0, 12), batonBlackMat);
    blackBand.rotation.z = Math.PI / 2;
    blackBand.position.set(29.8, 0, 0);

    const lowerWhite = new THREE.Mesh(new THREE.CylinderGeometry(1.88, 1.94, 10.5, 12), batonWhiteMat);
    lowerWhite.rotation.z = Math.PI / 2;
    lowerWhite.position.set(41.4, 0, 0);

    const tipCap = new THREE.Mesh(new THREE.SphereGeometry(1.92, 12, 10), batonWhiteMat);
    tipCap.position.set(46.5, 0, 0);

    heldBaton.add(pommel, cordLoop, handleCore, guardRing, upperWhite, blackBand, lowerWhite, tipCap);
    heldBaton.position.set(6.5, -0.4, 0);
    heldBaton.rotation.set(0, -0.32, -0.22);
    heldBaton.visible = false;

    weaponArm.add(sleeve, forearm, hand, heldPistol, heldBaton);
  } else if (rig.weapon === 'basketball') {
    const skinMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(rig.skinColor || '#d9a984'), roughness: 0.52 });
    weaponArm.position.set(0, 35.5, 14.8);
    const rDelt = new THREE.Mesh(new THREE.SphereGeometry(5.2, 10, 8), skinMat);
    const rBicep = new THREE.Mesh(new THREE.CapsuleGeometry(3.8, 7.5, 6, 10), skinMat);
    rBicep.position.set(1.5, -7.2, 0.8);
    rBicep.rotation.z = 0.16;
    rBicep.castShadow = true;
    const rForearm = new THREE.Mesh(new THREE.CapsuleGeometry(3.1, 7.2, 6, 10), skinMat);
    rForearm.position.set(5.2, -13.2, 0.8);
    rForearm.rotation.z = 0.65;
    const rHand = new THREE.Mesh(new THREE.SphereGeometry(3.7, 10, 8), skinMat);
    rHand.position.set(9.8, -16.2, 0.8);
    weaponArm.add(rDelt, rBicep, rForearm, rHand);
    heldBall = createBasketball(6.2);
    heldBall.position.set(13, 6.2, 15.8);
    bodyGroup.add(heldBall);
  } else if (rig.weapon === 'lab_flask') {
    const jacketPurple = new THREE.MeshStandardMaterial({ color: 0x7e22ce, roughness: 0.5 });
    const jacketWhite = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.62 });
    const sleeve = new THREE.Mesh(
      new THREE.BoxGeometry(9, 16, 9),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.62 }),
    );
    sleeve.position.set(-2, 3, 0);
    sleeve.rotation.z = -0.12;
    const shoulderCap = new THREE.Mesh(new THREE.BoxGeometry(9.2, 8, 9.2), jacketWhite);
    shoulderCap.position.set(-2, 7, 0);
    shoulderCap.rotation.z = -0.12;
    const forearm = new THREE.Mesh(new THREE.BoxGeometry(8.6, 8.5, 8.6), jacketPurple);
    forearm.position.set(1.5, -8.4, 0);
    forearm.rotation.z = -0.12;
    const cuff = new THREE.Mesh(
      new THREE.BoxGeometry(9.5, 5, 9.5),
      jacketPurple,
    );
    cuff.position.set(4, -10.2, 0);
    const hand = new THREE.Mesh(
      new THREE.SphereGeometry(4.4, 10, 8),
      new THREE.MeshStandardMaterial({ color: rig.skinColor, roughness: 0.62 }),
    );
    hand.position.set(9, -1, 0);
    heldFlask = createLabFlask();
    heldFlask.position.set(13, -2, 0);
    heldFlask.scale.setScalar(0.72);
    weaponArm.add(sleeve, shoulderCap, forearm, cuff, hand, heldFlask);
  } else if (rig.weapon === 'syringe') {
    const sleeveMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.66 });
    const cuffMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.54 });
    const skinMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(rig.skinColor || '#d9a987'), roughness: 0.58 });
    const sleeve = new THREE.Mesh(new THREE.BoxGeometry(8.2, 13.5, 8.2), sleeveMat);
    sleeve.position.set(-2.0, 3.2, 0);
    sleeve.rotation.z = -0.12;
    const cuff = new THREE.Mesh(new THREE.BoxGeometry(8.4, 2.3, 8.4), cuffMat);
    cuff.position.set(0.8, -3.2, 0);
    const forearm = new THREE.Mesh(new THREE.CapsuleGeometry(2.85, 8.2, 4, 8), skinMat);
    forearm.position.set(3.0, -5.5, 0);
    forearm.rotation.z = 0.72;
    const hand = new THREE.Mesh(new THREE.SphereGeometry(3.35, 10, 8), skinMat);
    hand.position.set(6.6, -1.0, 0);
    heldSyringe = createSyringe();
    heldSyringe.scale.setScalar(0.62);
    heldSyringe.position.set(9.7, -1.0, 0);
    heldSyringe.rotation.z = -0.7;
    weaponArm.add(sleeve, cuff, forearm, hand, heldSyringe);
  } else if (rig.weapon === 'sword') {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(28, 3.5, 5), accentMat);
    blade.position.set(14, 0, 0);
    blade.castShadow = true;
    weaponArm.add(blade);
  } else if (rig.weapon === 'bow') {
    const bow = new THREE.Mesh(new THREE.TorusGeometry(13, 2, 8, 16, Math.PI), accentMat);
    bow.rotation.z = -Math.PI / 2;
    bow.position.set(10, 0, 0);
    weaponArm.add(bow);
  } else if (rig.weapon === 'staff') {
    const rod = new THREE.Mesh(
      new THREE.CylinderGeometry(1.8, 1.8, 32, 8),
      new THREE.MeshStandardMaterial({ color: 0x78350f })
    );
    rod.rotation.z = Math.PI / 2;
    rod.position.set(14, 0, 0);
    const orb = new THREE.Mesh(
      new THREE.SphereGeometry(4.5, 10, 10),
      new THREE.MeshBasicMaterial({ color: rig.accentColor })
    );
    orb.position.set(30, 0, 0);
    weaponArm.add(rod, orb);
  } else if (rig.weapon === 'kusanagi') {
    // Kiếm Kusanagi của Sasuke: thẳng, không chắn tay, chuôi đen viền tím, lưỡi bạc dài
    heldSword = new THREE.Group();
    const hilt = new THREE.Mesh(
      new THREE.CylinderGeometry(1.7, 1.7, 11, 8),
      new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.5 })
    );
    hilt.rotation.z = Math.PI / 2;
    hilt.position.set(0, 0, 0);
    const band = new THREE.Mesh(
      new THREE.CylinderGeometry(1.85, 1.85, 2.2, 8),
      new THREE.MeshStandardMaterial({ color: 0x7c3aed })
    );
    band.rotation.z = Math.PI / 2;
    band.position.set(5, 0, 0);
    const blade = new THREE.Mesh(
      new THREE.BoxGeometry(34, 1.8, 3.8),
      new THREE.MeshStandardMaterial({ color: 0xf1f5f9, metalness: 0.75, roughness: 0.2 })
    );
    blade.position.set(23, 0, 0);
    blade.castShadow = true;
    heldSword.add(hilt, band, blade);
    // Đặt tâm kiếm tại bàn tay, vươn ngang sang bên trái và chúc chéo xuống ~36°
    heldSword.position.set(5, -1, 0);
    heldSword.rotation.set(0, -Math.PI / 2, -0.62);
    heldSword.visible = true;
    weaponArm.add(heldSword);
    const sleeveMat = rig.outfit === 'white_school_shirt'
      ? new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.62 })
      : accentMat;
    const armSkinMat = new THREE.MeshStandardMaterial({ color: rig.skinColor || 0xe9b99e, roughness: 0.6 });
    const sleeve = new THREE.Mesh(new THREE.BoxGeometry(7.2, 11.5, 7.2), sleeveMat);
    sleeve.position.set(-4.2, 3, -2.4);
    sleeve.rotation.z = -0.14;
    sleeve.castShadow = true;
    const forearm = new THREE.Mesh(new THREE.CapsuleGeometry(2.75, 9.5, 4, 8), armSkinMat);
    forearm.position.set(0.4, -1.4, -1.4);
    forearm.rotation.z = 0.95;
    forearm.castShadow = true;
    const hand = new THREE.Mesh(new THREE.SphereGeometry(3.25, 10, 8), armSkinMat);
    hand.position.set(5, -1, 0);
    weaponArm.add(sleeve, forearm, hand);
  } else if (rig.weapon === 'badminton_racket') {
    const sleeveMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.62 });
    const skinMat = new THREE.MeshStandardMaterial({ color: rig.skinColor || '#d5a184', roughness: 0.58 });
    const racketFrameMat = new THREE.MeshStandardMaterial({ color: 0x172554, metalness: 0.55, roughness: 0.28 });
    const stringMat = new THREE.MeshBasicMaterial({ color: 0xe0f2fe });
    const sleeve = new THREE.Mesh(new THREE.BoxGeometry(8.2, 13.5, 8.2), sleeveMat);
    sleeve.position.set(-2.0, 3.2, 0);
    sleeve.rotation.z = -0.12;
    const cuff = new THREE.Mesh(new THREE.BoxGeometry(8.4, 2.1, 8.4), new THREE.MeshStandardMaterial({ color: 0x172033, roughness: 0.5 }));
    cuff.position.set(0, -3.6, 0);
    const forearm = new THREE.Mesh(new THREE.CapsuleGeometry(2.8, 8.6, 4, 8), skinMat);
    forearm.position.set(2.5, -6.6, 0);
    forearm.rotation.z = 0.55;
    const hand = new THREE.Mesh(new THREE.SphereGeometry(3.2, 10, 8), skinMat);
    hand.position.set(6.5, -9.4, 0);

    heldRacket = new THREE.Group();
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(1.45, 1.5, 9, 10), new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.7 }));
    grip.rotation.z = -Math.PI / 2;
    grip.position.set(5.5, -9.3, 0);
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.82, 0.9, 15, 8), racketFrameMat);
    shaft.rotation.z = -Math.PI / 2;
    shaft.position.set(17.2, -9.3, 0);
    const head = new THREE.Mesh(new THREE.TorusGeometry(9.2, 0.82, 8, 24), racketFrameMat);
    // Keep the oval in the same plane as the shaft and extend its long axis forward.
    head.scale.set(1.12, 0.86, 0.82);
    head.position.set(33.5, -9.3, 0);
    heldRacket.add(grip, shaft, head);
    // Fine strings sit in the same flat oval plane; their ends stay inside the frame.
    const headRadiusX = 9.2 * 1.12;
    const headRadiusY = 9.2 * 0.86;
    for (const yOffset of [-6, -4, -2, 0, 2, 4, 6]) {
      const halfWidth = headRadiusX * Math.sqrt(Math.max(0.08, 1 - (yOffset * yOffset) / (headRadiusY * headRadiusY))) * 0.9;
      const string = new THREE.Mesh(new THREE.BoxGeometry(halfWidth * 2, 0.2, 0.2), stringMat);
      string.position.set(33.5, -9.3 + yOffset, 0.48);
      heldRacket.add(string);
    }
    for (const xOffset of [-7.2, -4.8, -2.4, 0, 2.4, 4.8, 7.2]) {
      const halfHeight = headRadiusY * Math.sqrt(Math.max(0.08, 1 - (xOffset * xOffset) / (headRadiusX * headRadiusX))) * 0.9;
      const string = new THREE.Mesh(new THREE.BoxGeometry(0.2, halfHeight * 2, 0.2), stringMat);
      string.position.set(33.5 + xOffset, -9.3, 0.5);
      heldRacket.add(string);
    }
    heldRacket.position.set(0, 0, 0);
    heldRacket.visible = true;
    weaponArm.add(sleeve, cuff, forearm, hand, heldRacket);
  } else if (rig.weapon === 'pool_cue') {
    const sleeveMat = new THREE.MeshStandardMaterial({ color: 0xb51620, roughness: 0.7 });
    const skinMat = new THREE.MeshStandardMaterial({ color: rig.skinColor || '#d3a082', roughness: 0.58 });
    const woodMat = new THREE.MeshStandardMaterial({ color: 0xd6aa68, roughness: 0.4, metalness: 0.02 });
    const wrapMat = new THREE.MeshStandardMaterial({ color: 0x171717, roughness: 0.48 });
    const buttSleeveMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.26, metalness: 0.22 });
    const cueGold = new THREE.MeshStandardMaterial({ color: 0xe5c46b, roughness: 0.34, metalness: 0.22 });
    const cueWhite = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.28 });
    const sleeve = new THREE.Mesh(new THREE.BoxGeometry(8.2, 13.5, 8.2), sleeveMat);
    sleeve.position.set(-2.0, 3.2, 0);
    sleeve.rotation.z = -0.12;
    const cuff = new THREE.Mesh(new THREE.BoxGeometry(8.4, 2.0, 8.4), new THREE.MeshStandardMaterial({ color: 0x76131b, roughness: 0.58 }));
    cuff.position.set(0, -3.6, 0);
    const forearm = new THREE.Mesh(new THREE.CapsuleGeometry(2.8, 8.6, 4, 8), skinMat);
    forearm.position.set(2.5, -6.6, 0);
    forearm.rotation.z = 0.55;
    const hand = new THREE.Mesh(new THREE.SphereGeometry(3.2, 10, 8), skinMat);
    hand.position.set(6.5, -9.4, 0);

    heldCue = new THREE.Group();
    const cueShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.82, 1.9, 39, 10), woodMat);
    cueShaft.rotation.z = -Math.PI / 2;
    cueShaft.position.set(21.5, -9.2, 0);
    const buttCap = new THREE.Mesh(new THREE.CylinderGeometry(1.9, 1.9, 2.4, 12), cueWhite);
    buttCap.rotation.z = -Math.PI / 2;
    buttCap.position.set(2.0, -9.2, 0);
    const rubberBumper = new THREE.Mesh(new THREE.SphereGeometry(1.55, 10, 8), wrapMat);
    rubberBumper.position.set(0.6, -9.2, 0);
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(1.82, 1.88, 10.5, 12), wrapMat);
    grip.rotation.z = -Math.PI / 2;
    grip.position.set(8.0, -9.2, 0);
    const gripRings = [];
    for (let i = 0; i < 7; i++) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(1.78, 0.12, 5, 12), buttSleeveMat);
      ring.rotation.y = Math.PI / 2;
      ring.position.set(3.4 + i * 1.45, -9.2, 0);
      gripRings.push(ring);
    }
    const decoratedButt = new THREE.Mesh(new THREE.CylinderGeometry(1.52, 1.7, 8, 12), buttSleeveMat);
    decoratedButt.rotation.z = -Math.PI / 2;
    decoratedButt.position.set(18.1, -9.2, 0);
    const buttBands = [];
    for (const x of [13.5, 22.4]) {
      const band = new THREE.Mesh(new THREE.TorusGeometry(x < 18 ? 1.72 : 1.49, 0.22, 5, 12), cueGold);
      band.rotation.y = Math.PI / 2;
      band.position.set(x, -9.2, 0);
      buttBands.push(band);
    }
    // Gold and ivory inlay strips echo the angular decoration on the pictured cue butt.
    const inlays = [];
    for (const side of [-1, 1]) {
      const longInlay = new THREE.Mesh(new THREE.BoxGeometry(5.7, 0.26, 0.18), cueGold);
      longInlay.position.set(18.1, -9.2 + side * 0.63, side * 1.27);
      longInlay.rotation.z = side * 0.12;
      const shortInlay = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.24, 0.18), cueWhite);
      shortInlay.position.set(18.1, -9.2 - side * 0.58, side * 1.28);
      shortInlay.rotation.z = -side * 0.48;
      inlays.push(longInlay, shortInlay);
    }
    const ferrule = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 0.9, 2.6, 10), new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.3 }));
    ferrule.rotation.z = -Math.PI / 2;
    ferrule.position.set(41.8, -9.2, 0);
    const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.72, 1.5, 10), new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.58 }));
    tip.rotation.z = -Math.PI / 2;
    tip.position.set(43.8, -9.2, 0);
    heldCue.add(cueShaft, buttCap, rubberBumper, grip, ...gripRings, decoratedButt, ...buttBands, ...inlays, ferrule, tip);
    heldCue.visible = true;
    weaponArm.add(sleeve, cuff, forearm, hand, heldCue);
  } else {
    const shield = new THREE.Mesh(new THREE.BoxGeometry(6, 22, 18), accentMat);
    shield.position.set(10, 0, 0);
    shield.castShadow = true;
    weaponArm.add(shield);
  }
  bodyGroup.add(weaponArm);

  // Quả cầu khiên năng lượng
  const shieldBubble = new THREE.Mesh(
    new THREE.SphereGeometry(heroCfg.radius + 10, 18, 14),
    new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.28, wireframe: true })
  );
  shieldBubble.position.y = 26;
  shieldBubble.visible = false;
  root.add(shieldBubble);

  // Susanoo khung xương tím khổng lồ (lồng ngực, đầu lâu có sừng + mắt vàng, vai và cung tím)
  const susanooGroup = new THREE.Group();
  const susBoneMat = new THREE.MeshBasicMaterial({
    color: 0x9333ea,
    transparent: true,
    opacity: 0.5,
  });
  const susAuraMat = new THREE.MeshBasicMaterial({
    color: 0xa855f7,
    transparent: true,
    opacity: 0.22,
    wireframe: true,
  });

  const spine = new THREE.Mesh(new THREE.CylinderGeometry(4, 5, 58, 8), susBoneMat);
  spine.position.set(-10, 42, 0);
  susanooGroup.add(spine);
  for (let i = 0; i < 4; i++) {
    const rib = new THREE.Mesh(new THREE.TorusGeometry(28 + i * 2.5, 2.2, 6, 18, Math.PI * 1.45), susBoneMat);
    rib.rotation.x = Math.PI / 2;
    rib.rotation.z = -Math.PI * 0.72;
    rib.position.set(0, 22 + i * 11, 0);
    susanooGroup.add(rib);
  }

  const skull = new THREE.Mesh(new THREE.DodecahedronGeometry(16, 1), susBoneMat);
  skull.position.set(-4, 86, 0);
  skull.scale.set(1.05, 1.2, 0.95);
  const hornGeo = new THREE.ConeGeometry(3.5, 20, 6);
  const hornL = new THREE.Mesh(hornGeo, susBoneMat);
  hornL.position.set(-4, 104, -12);
  hornL.rotation.x = -0.45;
  const hornR = new THREE.Mesh(hornGeo, susBoneMat);
  hornR.position.set(-4, 104, 12);
  hornR.rotation.x = 0.45;
  const susEyeMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
  const susEyeL = new THREE.Mesh(new THREE.SphereGeometry(3.2, 8, 8), susEyeMat);
  susEyeL.position.set(10, 88, -6);
  const susEyeR = new THREE.Mesh(new THREE.SphereGeometry(3.2, 8, 8), susEyeMat);
  susEyeR.position.set(10, 88, 6);
  const susAura = new THREE.Mesh(new THREE.CylinderGeometry(36, 42, 92, 12, 1, true), susAuraMat);
  susAura.position.y = 48;
  susanooGroup.add(skull, hornL, hornR, susEyeL, susEyeR, susAura);

  const susBowGroup = new THREE.Group();
  susBowGroup.position.set(16, 54, -26);
  const susBow = new THREE.Mesh(
    new THREE.TorusGeometry(24, 2.5, 6, 18, Math.PI),
    new THREE.MeshBasicMaterial({ color: 0xc084fc, transparent: true, opacity: 0.85 })
  );
  susBow.rotation.z = -Math.PI / 2;
  const skyArrow = new THREE.Mesh(
    new THREE.ConeGeometry(3.5, 36, 6),
    new THREE.MeshBasicMaterial({ color: 0xe879f9, transparent: true, opacity: 0.9 })
  );
  skyArrow.position.set(8, 12, 0);
  skyArrow.rotation.z = -0.35;
  skyArrow.visible = false;
  susBowGroup.add(susBow, skyArrow);
  susanooGroup.add(susBowGroup);

  // Kiếm khổng lồ màu tím trên tay phải Susanoo để chém cùng nhân vật
  const susSwordArm = new THREE.Group();
  susSwordArm.position.set(14, 54, 28);
  const susSwordBlade = new THREE.Mesh(
    new THREE.BoxGeometry(68, 4.5, 11),
    new THREE.MeshBasicMaterial({ color: 0xa855f7, transparent: true, opacity: 0.72 })
  );
  susSwordBlade.position.set(34, 0, 0);
  const susSwordEdge = new THREE.Mesh(
    new THREE.BoxGeometry(70, 2.0, 4),
    new THREE.MeshBasicMaterial({ color: 0xf3e8ff, transparent: true, opacity: 0.9 })
  );
  susSwordEdge.position.set(35, 0, 0);
  susSwordArm.add(susSwordBlade, susSwordEdge);
  susanooGroup.add(susSwordArm);

  susanooGroup.visible = false;
  root.add(susanooGroup);

  // Vòng lửa đen Amaterasu khi bị thiêu đốt
  const amaterasuRing = new THREE.Mesh(
    new THREE.TorusGeometry(heroCfg.radius + 6, 2.5, 6, 18),
    new THREE.MeshBasicMaterial({ color: 0x18181b, transparent: true, opacity: 0.85 })
  );
  amaterasuRing.rotation.x = Math.PI / 2;
  amaterasuRing.position.y = 14;
  amaterasuRing.visible = false;
  root.add(amaterasuRing);

  // Xe Honda SH 2022 125i màu đỏ đô ánh kim dựng chi tiết theo ảnh mẫu (The Anh - chiêu E)
  const shGroup = new THREE.Group();
  const shRedMat = new THREE.MeshPhysicalMaterial({
    color: 0x8e1026,
    roughness: 0.16,
    metalness: 0.58,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
  });
  const shDarkPlasticMat = new THREE.MeshStandardMaterial({ color: 0x16171a, roughness: 0.72, metalness: 0.08 });
  const shGlossBlackMat = new THREE.MeshPhysicalMaterial({
    color: 0x111215,
    roughness: 0.15,
    metalness: 0.35,
    clearcoat: 0.9,
  });
  const shSeatMat = new THREE.MeshStandardMaterial({ color: 0x1d1f24, roughness: 0.82, metalness: 0.04 });
  const shChromeMat = new THREE.MeshStandardMaterial({ color: 0xe8edf2, roughness: 0.14, metalness: 0.92 });
  const shAlloyMat = new THREE.MeshStandardMaterial({ color: 0xd1d5db, roughness: 0.24, metalness: 0.78 });
  const shTireMat = new THREE.MeshStandardMaterial({ color: 0x0e1014, roughness: 0.94, metalness: 0.02 });
  const shClearLensMat = new THREE.MeshPhysicalMaterial({
    color: 0xf8fafc,
    roughness: 0.08,
    metalness: 0.1,
    transparent: true,
    opacity: 0.55,
  });
  const shLedWhiteMat = new THREE.MeshBasicMaterial({ color: 0xfefce8 });
  const shTailRedMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
  const shAmberMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b });
  const shMirrorGlassMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.05, metalness: 0.98 });

  // Helper extrude mảng vỏ xe mượt cân giữa trục Z
  const extrudeCentered = (pts, depth, bevel = 0.7, mat = shRedMat) => {
    const shape = new THREE.Shape();
    pts.forEach(([px, py], idx) => (idx === 0 ? shape.moveTo(px, py) : shape.lineTo(px, py)));
    shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth,
      bevelEnabled: bevel > 0,
      bevelThickness: bevel,
      bevelSize: bevel * 0.85,
      bevelSegments: 3,
      curveSegments: 10,
    });
    geo.translate(0, 0, -depth / 2);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    return mesh;
  };

  // Bánh xe 16 inch vành đúc 5 chấu kép chữ Y + đĩa phanh ABS
  const makeShWheel = (wx, hasFrontAbs = false) => {
    const wg = new THREE.Group();
    wg.position.set(wx, 9.6, 0);
    const tire = new THREE.Mesh(new THREE.TorusGeometry(7.9, 1.95, 14, 32), shTireMat);
    tire.castShadow = true;
    const sidewall = new THREE.Mesh(new THREE.TorusGeometry(7.1, 0.7, 8, 28), shTireMat);
    sidewall.scale.set(1, 1, 2.3);
    const outerRim = new THREE.Mesh(new THREE.TorusGeometry(6.15, 0.55, 10, 28), shAlloyMat);
    const innerRim = new THREE.Mesh(new THREE.TorusGeometry(5.65, 0.35, 8, 24), shAlloyMat);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(1.65, 1.65, 3.0, 14), shAlloyMat);
    hub.rotation.x = Math.PI / 2;
    const axleBolt = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.65, 3.8, 8), shChromeMat);
    axleBolt.rotation.x = Math.PI / 2;
    wg.add(tire, sidewall, outerRim, innerRim, hub, axleBolt);
    // 5 cặp chấu kép chữ Y nghiêng đặc trưng SH 2022
    for (let s = 0; s < 5; s++) {
      const a = (s * Math.PI * 2) / 5;
      for (const spread of [-0.14, 0.14]) {
        const sp = new THREE.Mesh(new THREE.BoxGeometry(4.9, 0.58, 0.85), shAlloyMat);
        sp.position.set(Math.cos(a + spread * 0.45) * 3.7, Math.sin(a + spread * 0.45) * 3.7, 0);
        sp.rotation.z = a + spread;
        wg.add(sp);
      }
    }
    if (hasFrontAbs) {
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(3.9, 3.9, 0.35, 22), shChromeMat);
      disc.rotation.x = Math.PI / 2;
      disc.position.z = 2.05;
      const absRing = new THREE.Mesh(new THREE.TorusGeometry(2.15, 0.25, 6, 18), shDarkPlasticMat);
      absRing.position.z = 2.28;
      const caliper = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.9, 1.3), shDarkPlasticMat);
      caliper.position.set(-2.9, 2.2, 2.25);
      caliper.rotation.z = 0.5;
      wg.add(disc, absRing, caliper);
    } else {
      const rDisc = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.2, 0.35, 18), shChromeMat);
      rDisc.rotation.x = Math.PI / 2;
      rDisc.position.z = 2.0;
      const rCal = new THREE.Mesh(new THREE.BoxGeometry(1.9, 1.5, 1.2), shDarkPlasticMat);
      rCal.position.set(-2.2, 2.1, 2.15);
      wg.add(rDisc, rCal);
    }
    return wg;
  };
  shGroup.add(makeShWheel(19.2, true), makeShWheel(-18.2, false));

  // Phuộc ống lồng trước bạc + dè trước cong ôm sát bánh xe
  for (const fz of [-3.3, 3.3]) {
    const lowerFork = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.1, 10.5, 10), shAlloyMat);
    lowerFork.position.set(17.7, 13.8, fz);
    lowerFork.rotation.z = 0.28;
    const upperFork = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.72, 9.5, 10), shChromeMat);
    upperFork.position.set(15.2, 21.2, fz);
    upperFork.rotation.z = 0.28;
    shGroup.add(lowerFork, upperFork);
  }
  const fFender = new THREE.Mesh(
    new THREE.CylinderGeometry(9.9, 10.1, 6.2, 18, 1, true, Math.PI * 0.22, Math.PI * 0.72),
    shRedMat
  );
  fFender.rotation.x = Math.PI / 2;
  fFender.rotation.y = Math.PI / 2;
  fFender.position.set(19.2, 9.8, 0);
  fFender.scale.set(1, 1, 1.05);
  const fFenderTip = extrudeCentered(
    [[11.8, 15.8], [15.5, 19.6], [22.8, 19.2], [27.4, 15.8], [24.2, 16.0], [19.2, 18.2], [14.0, 17.6]],
    5.6,
    0.45,
    shRedMat
  );
  shGroup.add(fFender, fFenderTip);

  // Thân yếm trước đỏ đô vuốt khí động học (mặt nạ SH 2022)
  const frontApron = extrudeCentered(
    [[8.8, 10.5], [14.5, 12.2], [17.8, 19.0], [17.2, 26.8], [13.5, 30.8], [9.5, 29.5], [7.8, 19.5]],
    11.6,
    0.95,
    shRedMat
  );
  // Ốp lườn dưới màu đỏ đô & sàn để chân phẳng màu đen nhám có rãnh chống trượt
  const bellyPan = extrudeCentered(
    [[-10.5, 7.6], [10.8, 7.8], [14.0, 11.2], [-12.0, 11.4]],
    11.0,
    0.6,
    shRedMat
  );
  const innerLegShield = extrudeCentered(
    [[5.2, 11.0], [8.8, 11.0], [10.4, 27.5], [7.6, 28.8], [5.8, 19.5]],
    10.4,
    0.55,
    shDarkPlasticMat
  );
  const footboard = new THREE.Mesh(new THREE.BoxGeometry(17.5, 2.2, 11.8), shDarkPlasticMat);
  footboard.position.set(-0.5, 10.6, 0);
  shGroup.add(frontApron, bellyPan, innerLegShield, footboard);
  for (let r = -3; r <= 3; r++) {
    const rib = new THREE.Mesh(new THREE.BoxGeometry(13.5, 0.35, 0.45), shGlossBlackMat);
    rib.position.set(-0.6, 11.85, r * 1.45);
    shGroup.add(rib);
  }

  // Mặt nạ crôm chữ V đặc trưng SH 2022 + dải LED định vị + đèn pha LED dưới
  const centerVent = new THREE.Mesh(new THREE.BoxGeometry(1.4, 6.2, 4.4), shGlossBlackMat);
  centerVent.position.set(16.6, 26.8, 0);
  centerVent.rotation.z = 0.24;
  const hondaEmblem = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.9, 2.8), shChromeMat);
  hondaEmblem.position.set(17.35, 28.0, 0);
  hondaEmblem.rotation.z = 0.24;
  const chromeBar = new THREE.Mesh(new THREE.BoxGeometry(1.4, 2.4, 12.2), shChromeMat);
  chromeBar.position.set(18.0, 22.8, 0);
  chromeBar.rotation.z = 0.24;
  const ledMainBar = new THREE.Mesh(new THREE.BoxGeometry(1.6, 2.0, 10.2), shLedWhiteMat);
  ledMainBar.position.set(18.6, 20.6, 0);
  ledMainBar.rotation.z = 0.22;
  const ledMainLens = new THREE.Mesh(new THREE.BoxGeometry(1.8, 2.6, 11.2), shClearLensMat);
  ledMainLens.position.set(18.8, 20.6, 0);
  ledMainLens.rotation.z = 0.22;
  shGroup.add(centerVent, hondaEmblem, chromeBar, ledMainBar, ledMainLens);
  for (const side of [-1, 1]) {
    const drl = new THREE.Mesh(new THREE.BoxGeometry(1.2, 7.6, 1.8), shLedWhiteMat);
    drl.position.set(16.8, 25.8, side * 4.7);
    drl.rotation.z = 0.34;
    drl.rotation.y = side * -0.22;
    const drlTrim = new THREE.Mesh(new THREE.BoxGeometry(1.0, 8.2, 2.3), shChromeMat);
    drlTrim.position.set(16.6, 25.8, side * 4.75);
    drlTrim.rotation.z = 0.34;
    drlTrim.rotation.y = side * -0.22;
    shGroup.add(drlTrim, drl);
  }

  // Thân vỏ sau đỏ đô vuốt nhọn chuẩn dáng SH 2022
  const rearFairing = extrudeCentered(
    [[-25.4, 22.8], [-19.0, 24.4], [-9.2, 22.2], [-6.8, 12.6], [-12.5, 13.4], [-22.6, 19.6]],
    11.8,
    1.15,
    shRedMat
  );
  const rearUnder = extrudeCentered(
    [[-23.5, 20.2], [-12.0, 12.8], [-7.2, 12.8], [-9.5, 17.5], [-19.0, 22.0]],
    10.0,
    0.5,
    shDarkPlasticMat
  );
  shGroup.add(rearFairing, rearUnder);

  // Tem nổi SH 125i màu bạc hai bên sườn xe
  const decalCanvas = document.createElement('canvas');
  decalCanvas.width = 256;
  decalCanvas.height = 96;
  const dCtx = decalCanvas.getContext('2d');
  dCtx.clearRect(0, 0, 256, 96);
  dCtx.fillStyle = '#f1f5f9';
  dCtx.font = 'italic bold 44px Arial, sans-serif';
  dCtx.fillText('SH', 28, 48);
  dCtx.fillStyle = '#cbd5e1';
  dCtx.font = 'italic bold 22px Arial, sans-serif';
  dCtx.fillText('125i', 120, 74);
  const decalTex = new THREE.CanvasTexture(decalCanvas);
  decalTex.colorSpace = THREE.SRGBColorSpace;
  const decalMat = new THREE.MeshBasicMaterial({ map: decalTex, transparent: true });
  for (const side of [-1, 1]) {
    const emblem = new THREE.Mesh(new THREE.PlaneGeometry(10.5, 3.9), decalMat);
    emblem.position.set(-14.6, 19.8, side * 7.12);
    emblem.rotation.y = side > 0 ? 0 : Math.PI;
    emblem.rotation.z = side > 0 ? 0.24 : -0.24;
    shGroup.add(emblem);
    // Gác chân sau hợp kim bạc gập gọn
    const footpeg = new THREE.Mesh(new THREE.BoxGeometry(3.8, 1.3, 1.1), shAlloyMat);
    footpeg.position.set(-9.8, 13.8, side * 7.0);
    footpeg.rotation.z = -0.35;
    shGroup.add(footpeg);
  }

  // Yên da đen hai tầng bo tròn công thái học
  const seatShape = extrudeCentered(
    [[-21.2, 23.6], [-19.0, 26.8], [-11.5, 27.6], [-8.8, 25.8], [-2.5, 24.4], [-0.4, 21.8], [-2.2, 19.8], [-9.2, 20.8], [-19.5, 22.8]],
    9.6,
    0.9,
    shSeatMat
  );
  const seatFront = new THREE.Mesh(new THREE.BoxGeometry(5.5, 6.8, 8.8), shSeatMat);
  seatFront.position.set(-2.5, 18.2, 0);
  seatFront.rotation.z = 0.25;
  shGroup.add(seatShape, seatFront);

  // Tay dắt sau (cản sau) hợp kim bạc vuốt đuôi
  const grabRail = extrudeCentered(
    [[-27.8, 24.2], [-22.4, 25.4], [-18.2, 25.0], [-19.0, 23.7], [-23.4, 23.9], [-27.2, 23.2]],
    10.4,
    0.55,
    shAlloyMat
  );
  const grabCut = new THREE.Mesh(new THREE.BoxGeometry(4.2, 1.2, 6.2), shDarkPlasticMat);
  grabCut.position.set(-22.8, 24.6, 0);
  shGroup.add(grabRail, grabCut);

  // Đèn hậu LED đỏ + xi nhan + dè sau biển số
  const tailBar = new THREE.Mesh(new THREE.BoxGeometry(2.0, 2.4, 7.6), shTailRedMat);
  tailBar.position.set(-25.8, 22.4, 0);
  const tailLens = new THREE.Mesh(new THREE.BoxGeometry(2.2, 2.9, 8.6), shClearLensMat);
  tailLens.position.set(-26.0, 22.4, 0);
  const rearMud = extrudeCentered(
    [[-25.0, 20.4], [-22.6, 20.4], [-26.2, 12.2], [-28.8, 10.2], [-29.4, 11.2], [-26.4, 15.2]],
    5.4,
    0.35,
    shDarkPlasticMat
  );
  const plateHolder = new THREE.Mesh(new THREE.BoxGeometry(1.0, 4.4, 5.2), shAlloyMat);
  plateHolder.position.set(-27.6, 15.2, 0);
  plateHolder.rotation.z = 0.42;
  shGroup.add(tailBar, tailLens, rearMud, plateHolder);
  for (const bz of [-4.2, 4.2]) {
    const blinker = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.2, 1.8), shAmberMat);
    blinker.position.set(-25.6, 19.6, bz);
    shGroup.add(blinker);
  }

  // Cụm động cơ CVT eSP+ bên trái, ống xả ốp bạc bên phải & phuộc sau lò xo kép
  const airbox = new THREE.Mesh(new THREE.BoxGeometry(12.2, 5.6, 3.8), shDarkPlasticMat);
  airbox.position.set(-16.2, 14.2, -5.8);
  airbox.rotation.z = 0.08;
  const cvtCover = new THREE.Mesh(new THREE.BoxGeometry(14.8, 4.4, 3.2), shDarkPlasticMat);
  cvtCover.position.set(-16.4, 9.6, -5.4);
  const cvtBadge = new THREE.Mesh(new THREE.BoxGeometry(9.6, 3.0, 1.4), shAlloyMat);
  cvtBadge.position.set(-16.8, 9.5, -7.2);
  const muffler = new THREE.Mesh(new THREE.CylinderGeometry(2.0, 2.35, 16.5, 12), shDarkPlasticMat);
  muffler.rotation.z = Math.PI / 2 - 0.16;
  muffler.position.set(-18.2, 11.4, 6.4);
  const heatShield = new THREE.Mesh(new THREE.BoxGeometry(12.4, 2.8, 1.1), shAlloyMat);
  heatShield.position.set(-18.6, 11.6, 8.3);
  heatShield.rotation.z = -0.16;
  const mufflerTip = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.4, 2.2, 10), shChromeMat);
  mufflerTip.rotation.z = Math.PI / 2 - 0.16;
  mufflerTip.position.set(-26.4, 12.6, 6.4);
  shGroup.add(airbox, cvtCover, cvtBadge, muffler, heatShield, mufflerTip);
  for (const sz of [-4.6, 4.6]) {
    const shock = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 9.6, 8), shDarkPlasticMat);
    shock.position.set(-18.4, 16.2, sz);
    shock.rotation.z = 0.24;
    shGroup.add(shock);
  }

  // Chân chống giữa gập gọn
  const centerStand = new THREE.Mesh(new THREE.BoxGeometry(6.5, 0.9, 5.2), shDarkPlasticMat);
  centerStand.position.set(-8.2, 6.2, 0);
  shGroup.add(centerStand);

  // Đầu đèn đỏ đô + mão gió đen bóng + ghi-đông + tay phanh bạc + gương giọt nước
  const headMask = extrudeCentered(
    [[6.8, 30.8], [13.2, 31.2], [14.8, 33.4], [12.4, 35.2], [7.2, 34.0]],
    11.0,
    0.75,
    shRedMat
  );
  const visor = extrudeCentered(
    [[8.8, 33.6], [13.6, 33.2], [13.2, 35.8], [9.2, 35.4]],
    7.8,
    0.45,
    shGlossBlackMat
  );
  const headLed = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.6, 6.8), shLedWhiteMat);
  headLed.position.set(14.5, 32.8, 0);
  headLed.rotation.z = 0.22;
  const handlebar = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.95, 27, 10), shDarkPlasticMat);
  handlebar.rotation.x = Math.PI / 2;
  handlebar.position.set(9.2, 32.4, 0);
  shGroup.add(headMask, visor, headLed, handlebar);
  for (const side of [-1, 1]) {
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.15, 5.4, 10), shTireMat);
    grip.rotation.x = Math.PI / 2;
    grip.position.set(9.0, 32.4, side * 11.2);
    const lever = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.45, 5.2), shChromeMat);
    lever.position.set(10.8, 32.3, side * 10.6);
    lever.rotation.y = side * -0.18;
    const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 7.6, 8), shDarkPlasticMat);
    stalk.position.set(9.5, 36.2, side * 9.2);
    stalk.rotation.x = side * -0.35;
    const mirrorShell = new THREE.Mesh(new THREE.SphereGeometry(2.1, 10, 8), shDarkPlasticMat);
    mirrorShell.scale.set(0.6, 0.85, 1.45);
    mirrorShell.position.set(9.5, 39.8, side * 10.8);
    const mirrorFace = new THREE.Mesh(new THREE.CircleGeometry(1.5, 12), shMirrorGlassMat);
    mirrorFace.rotation.y = -Math.PI / 2;
    mirrorFace.position.set(8.3, 39.8, side * 10.8);
    mirrorFace.scale.set(1.4, 0.82, 1);
    shGroup.add(grip, lever, stalk, mirrorShell, mirrorFace);
  }

  shGroup.scale.setScalar(2.0);
  shGroup.visible = false;
  root.add(shGroup);

  // Tải model 3D Honda SH 2022 125i thật (/models/sh2022.glb) thay cho bản ghép khối tạm
  if (hero.heroId === 'the_anh') {
    loadSH2022Model()
      .then((template) => {
        const cloned = template.clone(true);
        cloned.scale.setScalar(62);
        while (shGroup.children.length > 0) {
          shGroup.remove(shGroup.children[0]);
        }
        shGroup.scale.setScalar(1.0);
        shGroup.add(cloned);
      })
      .catch((err) => console.warn('Không tải được /models/sh2022.glb, dùng xe tạm:', err));
  }

  // Vòng tròn tụ lực chiêu R (Ôm Ném 1.0s) báo phạm vi ôm tướng địch
  const rChargeGroup = new THREE.Group();
  rChargeGroup.position.y = 2.8;
  const rChargeOuter = new THREE.Mesh(
    new THREE.RingGeometry(129, 135, 48),
    new THREE.MeshBasicMaterial({ color: 0xf97316, side: THREE.DoubleSide, transparent: true, opacity: 0.9 })
  );
  rChargeOuter.rotation.x = -Math.PI / 2;
  const rChargeFill = new THREE.Mesh(
    new THREE.CircleGeometry(132, 48),
    new THREE.MeshBasicMaterial({ color: 0xef4444, side: THREE.DoubleSide, transparent: true, opacity: 0.28 })
  );
  rChargeFill.rotation.x = -Math.PI / 2;
  rChargeGroup.add(rChargeOuter, rChargeFill);
  rChargeGroup.visible = false;
  root.add(rChargeGroup);

  // Vòng tròn đỏ đếm ngược chiêu Q (Thuấn Di Thuật) dưới chân Kien
  const qDodgeGroup = new THREE.Group();
  qDodgeGroup.position.y = 2.6;
  const qDodgeOuter = new THREE.Mesh(
    new THREE.RingGeometry(heroCfg.radius + 14, heroCfg.radius + 18, 36),
    new THREE.MeshBasicMaterial({ color: 0xef4444, side: THREE.DoubleSide, transparent: true, opacity: 0.42 })
  );
  qDodgeOuter.rotation.x = -Math.PI / 2;
  const qDodgeInner = new THREE.Mesh(
    new THREE.RingGeometry(heroCfg.radius + 5, heroCfg.radius + 13, 36),
    new THREE.MeshBasicMaterial({ color: 0xf87171, side: THREE.DoubleSide, transparent: true, opacity: 0.72 })
  );
  qDodgeInner.rotation.x = -Math.PI / 2;
  const qDodgeBorder = new THREE.Mesh(
    new THREE.TorusGeometry(heroCfg.radius + 18, 1.3, 6, 36),
    new THREE.MeshBasicMaterial({ color: 0xdc2626, transparent: true, opacity: 0.9 })
  );
  qDodgeBorder.rotation.x = Math.PI / 2;
  qDodgeGroup.add(qDodgeOuter, qDodgeInner, qDodgeBorder);
  qDodgeGroup.visible = false;
  root.add(qDodgeGroup);

  // Cục sấm sét Chidori trên tay Kien (tụ lực 0.5s rồi cầm dí lao tới)
  const chidoriOrbGroup = new THREE.Group();
  chidoriOrbGroup.position.set(16, 2, 0);
  const chidoriCore = new THREE.Mesh(
    new THREE.SphereGeometry(6.5, 12, 10),
    new THREE.MeshBasicMaterial({ color: 0xe0f2fe })
  );
  const chidoriShell = new THREE.Mesh(
    new THREE.SphereGeometry(11.5, 10, 8),
    new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.85, wireframe: true })
  );
  const chidoriArc1 = new THREE.Mesh(
    new THREE.TorusGeometry(13, 1.1, 6, 18),
    new THREE.MeshBasicMaterial({ color: 0x7dd3fc, transparent: true, opacity: 0.9 })
  );
  const chidoriArc2 = new THREE.Mesh(
    new THREE.TorusGeometry(13, 1.1, 6, 18),
    new THREE.MeshBasicMaterial({ color: 0xbae6fd, transparent: true, opacity: 0.85 })
  );
  chidoriArc2.rotation.x = Math.PI / 2;
  chidoriOrbGroup.add(chidoriCore, chidoriShell, chidoriArc1, chidoriArc2);
  chidoriOrbGroup.visible = false;
  weaponArm.add(chidoriOrbGroup);

  // Give each hero its own material instances so stealth can fade every
  // visible part of that hero without changing another character's materials.
  const materialStates = new Map();
  const getHeroMaterial = (source) => {
    let state = materialStates.get(source);
    if (!state) {
      const material = source.clone();
      state = {
        material,
        opacity: material.opacity,
        transparent: material.transparent,
        depthWrite: material.depthWrite,
      };
      materialStates.set(source, state);
    }
    return state.material;
  };
  root.traverse((obj) => {
    if (!obj.isMesh || !obj.material) return;
    obj.material = Array.isArray(obj.material)
      ? obj.material.map(getHeroMaterial)
      : getHeroMaterial(obj.material);
  });
  const visualMaterialStates = [...materialStates.values()];

  root.userData = {
    bodyGroup,
    leftLeg,
    rightLeg,
    weaponArm,
    shieldBubble,
    susanooGroup,
    susBowGroup,
    skyArrow,
    susSwordArm,
    amaterasuRing,
    shGroup,
    rChargeGroup,
    rChargeFill,
    qDodgeGroup,
    qDodgeInner,
    chidoriOrbGroup,
    chidoriShell,
    chidoriArc1,
    chidoriArc2,
    heldFlask,
    heldSyringe,
    heldSword,
    heldPistol,
    heldBaton,
    heldBall,
    heldRacket,
    heldCue,
    cueIdleArm,
    cueSupportArm,
    cueSupportParts,
    visualMaterialStates,
    wasAttacking: false,
    lastCombo: -1,
    slashStart: 0,
  };
  return root;
}

export function updateHeroMesh(root, hero, timeSec) {
  const {
    bodyGroup,
    leftLeg,
    rightLeg,
    weaponArm,
    shieldBubble,
    susanooGroup,
    susBowGroup,
    skyArrow,
    susSwordArm,
    amaterasuRing,
    shGroup,
    rChargeGroup,
    rChargeFill,
    qDodgeGroup,
    qDodgeInner,
    chidoriOrbGroup,
    chidoriShell,
    chidoriArc1,
    chidoriArc2,
    heldFlask,
    heldSyringe,
    heldSword,
    heldPistol,
    heldBaton,
    heldBall,
    heldRacket,
    heldCue,
    cueIdleArm,
    cueSupportArm,
    cueSupportParts,
    visualMaterialStates,
  } = root.userData;
  if (heldPistol && heldBaton) {
    heldPistol.visible = !hero.baton;
    heldBaton.visible = Boolean(hero.baton);
  }
  const isMinhJump = hero.heroId === 'minh' && Boolean(hero.minhJump);
  const flyY = hero.airborneHeight || 0;
  root.position.set(hero.x, flyY, hero.y);
  if (flyY > 2 && !isMinhJump) {
    bodyGroup.rotation.x = timeSec * 10;
  } else {
    bodyGroup.rotation.x = 0;
  }

  const isWalking = hero.anim === 'walk';
  const isChidoriCharge = Boolean(hero.chidoriCharge);
  const isChidoriDash = Boolean(hero.chidoriDash);
  const isShRide = Boolean(hero.shRide);
  const isShSpin = Boolean(hero.shSpin);
  const isRCharge = Boolean(hero.rCharge > 0);
  const isAttacking = !isChidoriCharge && !isChidoriDash && !isShRide && !isShSpin && !isRCharge && (hero.anim === 'attack' || hero.anim === 'skill');
  if (cueIdleArm) cueIdleArm.visible = !isAttacking;
  if (cueSupportArm) cueSupportArm.visible = isAttacking;
  const combo = hero.combo || 0;
  const idleOffset = (hero.id || '').charCodeAt(0) || 0;
  const idlePhase = (timeSec + idleOffset) % 11;
  const isKienFlourish = hero.heroId === 'kien' && !isWalking && idlePhase > 7.2 && idlePhase < 9.4;
  const bachIdlePhase = (timeSec + idleOffset) % 9;
  const isBachPour = hero.heroId === 'bach' && !isWalking && bachIdlePhase > 5.8 && bachIdlePhase < 7.4;

  if (isAttacking && (!root.userData.wasAttacking || root.userData.lastCombo !== combo)) {
    root.userData.slashStart = timeSec;
  }
  root.userData.wasAttacking = isAttacking;
  root.userData.lastCombo = combo;

  if (isShRide) {
    // Ngồi lái xe Honda SH 2022 125i màu đỏ đô (khớp chiều cao yên model GLB scale 62)
    bodyGroup.rotation.y = -hero.aimAngle;
    bodyGroup.rotation.z = -0.08;
    bodyGroup.position.y = 26.0 + (isWalking ? Math.sin(timeSec * 22) * 1.1 : Math.sin(timeSec * 6) * 0.5);
    leftLeg.rotation.z = 0.52;
    rightLeg.rotation.z = 0.52;
    weaponArm.rotation.z = 0.65;
    weaponArm.rotation.y = 0;
    weaponArm.rotation.x = 0;
    if (heldBall) heldBall.visible = false;
  } else if (isShSpin) {
    // Xoay 1 vòng 360 độ đáp đất làm choáng
    bodyGroup.rotation.y = -hero.aimAngle + (timeSec * 14.0) % (Math.PI * 2);
    bodyGroup.rotation.z = -0.15;
    bodyGroup.position.y = 8.0 + Math.abs(Math.sin(timeSec * 10)) * 9.0;
    leftLeg.rotation.z = 0.25;
    rightLeg.rotation.z = -0.25;
    weaponArm.rotation.z = 0.85;
    weaponArm.rotation.y = 0;
    weaponArm.rotation.x = 0;
    if (heldBall) heldBall.visible = false;
  } else if (isRCharge) {
    // Tụ lực 1s giang tay chuẩn bị ôm ném toàn bộ tướng địch
    const ratio = 1 - Math.max(0, Math.min(1, hero.rCharge / (hero.rChargeMax || 1.0)));
    bodyGroup.rotation.y = -hero.aimAngle;
    bodyGroup.rotation.z = -0.12 - ratio * 0.14;
    bodyGroup.position.y = -2.2 + Math.sin(timeSec * 36) * 0.8;
    leftLeg.rotation.z = 0.35;
    rightLeg.rotation.z = -0.35;
    weaponArm.rotation.z = 0.25 + ratio * 0.45;
    weaponArm.rotation.y = 0.55;
    weaponArm.rotation.x = 0.35;
    if (heldBall) heldBall.visible = false;
  } else if (isChidoriCharge) {
    // Rặn Chidori 0.5s: khom người tụ lực, tay cầm cục sấm sét rung nhẹ
    bodyGroup.rotation.y = -hero.aimAngle;
    bodyGroup.rotation.z = -0.18;
    bodyGroup.position.y = -4.2;
    leftLeg.rotation.z = 0.35;
    rightLeg.rotation.z = -0.35;
    weaponArm.rotation.z = -0.55 + Math.sin(timeSec * 45) * 0.08;
    weaponArm.rotation.y = -0.45;
    weaponArm.rotation.x = 0.2;
  } else if (isChidoriDash) {
    // Lao thẳng về trước, tay chĩa cục sấm sét dí thẳng vào mục tiêu
    bodyGroup.rotation.y = -hero.aimAngle;
    bodyGroup.rotation.z = -0.26;
    bodyGroup.position.y = -2.0;
    leftLeg.rotation.z = 0.45;
    rightLeg.rotation.z = -0.45;
    weaponArm.rotation.z = 0.05;
    weaponArm.rotation.y = 0;
    weaponArm.rotation.x = 0;
  } else if (isMinhJump) {
    bodyGroup.rotation.y = -hero.aimAngle;
    bodyGroup.rotation.z = -0.2;
    bodyGroup.position.y = -1.5;
    leftLeg.rotation.z = 0.58;
    rightLeg.rotation.z = -0.58;
    weaponArm.rotation.z = 0.52;
    weaponArm.rotation.y = 0.12;
    weaponArm.rotation.x = 0;
    if (heldSyringe) {
      heldSyringe.visible = true;
      heldSyringe.rotation.z = -0.25;
    }
  } else if (isAttacking && hero.heroId === 'the_anh') {
    // Động tác ném bóng rổ về phía trước
    const p = Math.min(1, Math.max(0, (timeSec - root.userData.slashStart) / 0.28));
    bodyGroup.rotation.y = -hero.aimAngle;
    bodyGroup.rotation.z = -Math.sin(p * Math.PI) * 0.12;
    bodyGroup.position.y = Math.sin(p * Math.PI) * 2.5;
    leftLeg.rotation.z = 0.15 * Math.sin(p * Math.PI);
    rightLeg.rotation.z = -0.15 * Math.sin(p * Math.PI);
    weaponArm.rotation.z = p < 0.32 ? -0.55 + (p / 0.32) * 1.45 : 0.9 + (p - 0.32) * 0.8;
    weaponArm.rotation.y = 0;
    weaponArm.rotation.x = 0;
    if (heldBall) {
      heldBall.visible = p < 0.3 || p > 0.78;
      heldBall.position.set(14 + p * 8, 22 + Math.sin(p * Math.PI) * 14, 15.8);
    }
  } else if (isAttacking && hero.heroId === 'bach') {
    const p = Math.min(1, Math.max(0, (timeSec - root.userData.slashStart) / 0.24));
    const release = p < 0.34
      ? -0.8 * (p / 0.34)
      : 0.32 * Math.sin(((p - 0.34) / 0.66) * Math.PI);
    bodyGroup.rotation.y = -hero.aimAngle;
    bodyGroup.rotation.z = -Math.sin(p * Math.PI) * 0.09;
    bodyGroup.position.y = -Math.sin(p * Math.PI) * 1.8;
    leftLeg.rotation.z = 0;
    rightLeg.rotation.z = 0;
    weaponArm.rotation.z = release;
    weaponArm.rotation.y = 0.12 + p * 0.18;
    weaponArm.rotation.x = 0;
    if (heldFlask) {
      heldFlask.visible = p < 0.38 || p > 0.78;
      if (heldFlask.userData.drip) heldFlask.userData.drip.visible = false;
    }
  } else if (isAttacking && hero.heroId === 'minh') {
    const p = Math.min(1, Math.max(0, (timeSec - root.userData.slashStart) / 0.28));
    const ease = 1 - Math.pow(1 - p, 2);
    bodyGroup.rotation.y = -hero.aimAngle;
    bodyGroup.rotation.z = -Math.sin(p * Math.PI) * 0.08;
    bodyGroup.position.y = Math.sin(p * Math.PI) * 1.8;
    leftLeg.rotation.z = 0.12 * Math.sin(p * Math.PI);
    rightLeg.rotation.z = -0.12 * Math.sin(p * Math.PI);
    weaponArm.rotation.z = p < 0.34 ? -0.62 + ease * 1.28 : 0.66 - (p - 0.34) * 0.78;
    weaponArm.rotation.y = 0.08 + p * 0.12;
    weaponArm.rotation.x = 0;
    if (heldSyringe) {
      heldSyringe.visible = p < 0.34 || p > 0.78;
      heldSyringe.rotation.z = p < 0.34 ? -0.36 + ease * 0.36 : 0;
    }
  } else if (isAttacking && hero.heroId === 'minh_anh') {
    const p = Math.min(1, Math.max(0, (timeSec - root.userData.slashStart) / 0.26));
    const ease = 1 - Math.pow(1 - p, 2);
    bodyGroup.rotation.y = -hero.aimAngle;
    bodyGroup.rotation.z = -Math.sin(p * Math.PI) * 0.1;
    bodyGroup.position.y = Math.sin(p * Math.PI) * 2.0;
    leftLeg.rotation.z = 0.12 * Math.sin(p * Math.PI);
    rightLeg.rotation.z = -0.12 * Math.sin(p * Math.PI);
    weaponArm.rotation.z = p < 0.38
      ? -1.0 + ease * 0.45
      : -0.55 + ((p - 0.38) / 0.62) * 1.45;
    weaponArm.rotation.y = 0.1 + Math.sin(p * Math.PI) * 0.18;
    weaponArm.rotation.x = 0;
    if (heldRacket) {
      heldRacket.visible = true;
      heldRacket.rotation.z = -0.18 + Math.sin(p * Math.PI) * 0.28;
    }
  } else if (isAttacking && hero.heroId === 'dat_trinh') {
    const p = Math.min(1, Math.max(0, (timeSec - root.userData.slashStart) / 0.3));
    const ease = 1 - Math.pow(1 - p, 2);
    bodyGroup.rotation.y = -hero.aimAngle;
    bodyGroup.rotation.z = -0.22 - Math.sin(p * Math.PI) * 0.06;
    bodyGroup.position.y = -2.8 + Math.sin(p * Math.PI) * 1.1;
    leftLeg.rotation.z = 0.28;
    rightLeg.rotation.z = -0.34;
    weaponArm.rotation.z = p < 0.36
      ? -0.82 + ease * 0.72
      : -0.1 + ((p - 0.36) / 0.64) * 0.18;
    weaponArm.rotation.y = 0.12 + Math.sin(p * Math.PI) * 0.14;
    weaponArm.rotation.x = 0;
    if (heldCue) {
      heldCue.visible = true;
      heldCue.rotation.z = -0.04 + Math.sin(p * Math.PI) * 0.08;
      heldCue.position.x = p > 0.36 ? ((p - 0.36) / 0.64) * 2.0 : 0;
    }
    if (cueSupportArm && cueSupportParts && heldCue) {
      // Track the cue shaft so the off hand stays planted on it through the whole thrust.
      heldCue.updateWorldMatrix(true, false);
      const handTarget = heldCue.localToWorld(new THREE.Vector3(22, -9.2, 1.8));
      bodyGroup.worldToLocal(handTarget);
      const shoulder = new THREE.Vector3(-0.7, 31.8, -12.2);
      const elbow = shoulder.clone().lerp(handTarget, 0.5);
      elbow.x -= 1.8;
      elbow.y += 1.2;
      elbow.z -= 2.0;
      const placeArmSegment = (mesh, start, end) => {
        const direction = end.clone().sub(start);
        mesh.position.copy(start).add(end).multiplyScalar(0.5);
        mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.clone().normalize());
        mesh.scale.y = Math.max(0.1, direction.length());
      };
      placeArmSegment(cueSupportParts.upperArm, shoulder, elbow);
      placeArmSegment(cueSupportParts.lowerArm, elbow, handTarget);
      const wristStart = handTarget.clone().lerp(elbow, 0.16);
      placeArmSegment(cueSupportParts.wristCuff, wristStart, handTarget);
      cueSupportParts.supportHand.position.copy(handTarget);
      cueSupportParts.thumb.position.copy(handTarget).add(new THREE.Vector3(0.2, 1.2, 2.2));
      cueSupportParts.thumb.rotation.set(0, 0, -0.65);
    }
  } else if (isAttacking && hero.heroId === 'kien') {
    const p = Math.min(1, Math.max(0, (timeSec - root.userData.slashStart) / 0.22));
    const ease = 1 - Math.pow(1 - p, 2);
    const dir = combo % 2 === 0 ? 1 : -1;
    weaponArm.position.set(4, 28, 14);
    bodyGroup.rotation.y = -hero.aimAngle + dir * (0.32 - ease * 0.64);
    bodyGroup.rotation.z = -0.1 - Math.sin(ease * Math.PI) * 0.12;
    bodyGroup.position.y = -Math.sin(ease * Math.PI) * 2.2;
    leftLeg.rotation.z = 0.22;
    rightLeg.rotation.z = -0.22;
    weaponArm.rotation.z = 0.9 - ease * 1.75;
    weaponArm.rotation.y = dir * (0.5 - ease * 1.15);
    weaponArm.rotation.x = dir * 0.4;
    if (heldSword) {
      heldSword.visible = true;
      heldSword.rotation.y = 0;
      heldSword.rotation.z = 0;
      heldSword.position.set(0, 0, 0);
    }
  } else if (isAttacking) {
    // Tiến trình chém 0 -> 1 trong ~0.22s: vung từ trên cao chéo xuống
    const p = Math.min(1, Math.max(0, (timeSec - root.userData.slashStart) / 0.22));
    const ease = 1 - Math.pow(1 - p, 2);
    const dir = combo % 2 === 0 ? 1 : -1;

    // Cả thân người nghiêng về trước + xoay hông/vai theo đường chém
    bodyGroup.rotation.y = -hero.aimAngle + dir * (0.42 - ease * 0.88);
    bodyGroup.rotation.z = -0.14 - Math.sin(ease * Math.PI) * 0.16;
    bodyGroup.position.y = -Math.sin(ease * Math.PI) * 3.0;

    // Hai chân trụ chùng xuống theo đà chém
    leftLeg.rotation.z = 0.28;
    rightLeg.rotation.z = -0.28;

    // Vung vũ khí theo đòn đánh
    weaponArm.rotation.z = 1.05 - ease * 1.95;
    weaponArm.rotation.y = dir * (0.85 - ease * 1.75);
    weaponArm.rotation.x = dir * 0.65;
    if (heldSword) heldSword.visible = true;
  } else {
    bodyGroup.rotation.y = -hero.aimAngle;
    bodyGroup.rotation.z = 0;

    if (isWalking) {
      const swing = Math.sin(timeSec * 10) * 0.65;
      leftLeg.rotation.z = swing;
      rightLeg.rotation.z = -swing;
      bodyGroup.position.y = Math.abs(Math.sin(timeSec * 10)) * 3.5;
      weaponArm.rotation.y = Math.sin(timeSec * 8) * 0.15;
    } else {
      leftLeg.rotation.z = 0;
      rightLeg.rotation.z = 0;
      bodyGroup.position.y = Math.sin(timeSec * 3.2) * 1.2;
      weaponArm.rotation.y = 0;
    }
    if (hero.heroId === 'bach') {
      const pourProgress = isBachPour ? (bachIdlePhase - 5.8) / 1.6 : 0;
      const lift = isBachPour ? Math.sin(pourProgress * Math.PI) : 0;
      const pourTilt = isBachPour
        ? Math.max(0, Math.sin(Math.PI * ((pourProgress - 0.28) / 0.48)))
        : 0;
      weaponArm.rotation.z = -1.2 + lift * 1.65 + (isWalking ? Math.sin(timeSec * 8) * 0.08 : 0);
      weaponArm.rotation.y = 0;
      weaponArm.rotation.x = 0;
      if (heldFlask) {
        heldFlask.visible = true;
        heldFlask.rotation.z = -pourTilt * 0.95;
        if (heldFlask.userData.drip) {
          heldFlask.userData.drip.visible = pourTilt > 0.55;
          heldFlask.userData.drip.position.y = 29 + Math.sin(timeSec * 22) * 1.4;
        }
      }
    } else if (hero.heroId === 'kien') {
      const flourishProgress = isKienFlourish ? (idlePhase - 7.2) / 2.2 : 0;
      weaponArm.rotation.z = isKienFlourish
        ? -1.15 + Math.sin(flourishProgress * Math.PI * 2) * 0.65
        : -1.15 + (isWalking ? Math.sin(timeSec * 8) * 0.1 : 0);
      weaponArm.rotation.y = isKienFlourish
        ? -0.3 + Math.sin(flourishProgress * Math.PI * 2) * 0.55
        : -0.3;
      weaponArm.rotation.x = isKienFlourish ? Math.cos(flourishProgress * Math.PI * 2) * 0.25 : 0;
      if (heldSword) {
        heldSword.visible = true;
        const flourishSwing = isKienFlourish ? Math.sin(flourishProgress * Math.PI * 2) : 0;
        const drawAmount = isKienFlourish ? Math.sin(flourishProgress * Math.PI) : 0;
        heldSword.rotation.y = Math.PI + flourishSwing * 0.8;
        heldSword.rotation.z = 2.14 - drawAmount * 2.2;
        heldSword.position.set(2.84 * (1 - drawAmount), 2.37 * (1 - drawAmount), 0);
      }
    } else if (hero.heroId === 'the_anh') {
      // Nhồi bóng rổ thật chậm rãi ở trạng thái tĩnh (khi đi cũng nhồi nhịp thong thả)
      const dribbleSpeed = isWalking ? 1.05 : 0.55;
      const dPhase = ((timeSec + idleOffset * 0.17) * dribbleSpeed) % 1;
      const bounceH = Math.abs(Math.sin(dPhase * Math.PI));
      if (!isWalking) {
        bodyGroup.position.y = bounceH * 1.1;
      }
      weaponArm.rotation.z = -0.05 - (1 - bounceH) * 0.28;
      weaponArm.rotation.y = 0;
      weaponArm.rotation.x = 0;
      if (heldBall) {
        heldBall.visible = true;
        heldBall.position.set(14, 6.2 + bounceH * 16.5, 15.8);
        heldBall.rotation.z = -timeSec * (isWalking ? 2.0 : 0.85);
        heldBall.rotation.x = timeSec * 0.35;
      }
    } else if (hero.heroId === 'minh') {
      weaponArm.rotation.z = -0.06 + (isWalking ? Math.sin(timeSec * 8) * 0.1 : Math.sin(timeSec * 2.4) * 0.035);
      weaponArm.rotation.y = isWalking ? Math.sin(timeSec * 7) * 0.12 : 0;
      weaponArm.rotation.x = 0;
      if (heldSyringe) {
        heldSyringe.visible = true;
        heldSyringe.rotation.z = -0.72;
      }
    } else if (hero.heroId === 'minh_anh') {
      const flourishPhase = (timeSec + idleOffset * 0.19) % 8.5;
      const isRacketFlourish = !isWalking && flourishPhase > 5.9 && flourishPhase < 7.1;
      const flourishProgress = isRacketFlourish ? (flourishPhase - 5.9) / 1.2 : 0;
      weaponArm.rotation.z = isRacketFlourish
        ? -0.85 + Math.sin(flourishProgress * Math.PI * 2) * 0.42
        : -0.88 + (isWalking ? Math.sin(timeSec * 8) * 0.09 : 0);
      weaponArm.rotation.y = isRacketFlourish ? Math.sin(flourishProgress * Math.PI * 2) * 0.34 : 0;
      weaponArm.rotation.x = 0;
      if (heldRacket) {
        heldRacket.visible = true;
        heldRacket.rotation.z = isRacketFlourish ? Math.sin(flourishProgress * Math.PI * 2) * 0.28 : 0;
      }
    } else if (hero.heroId === 'dat_trinh') {
      weaponArm.rotation.z = -0.92 + (isWalking ? Math.sin(timeSec * 8) * 0.08 : 0);
      weaponArm.rotation.y = isWalking ? Math.sin(timeSec * 7) * 0.1 : 0;
      weaponArm.rotation.x = 0;
      if (cueSupportArm) cueSupportArm.visible = false;
      if (heldCue) {
        heldCue.visible = true;
        heldCue.rotation.z = -0.04;
        heldCue.position.x = 0;
      }
    } else {
      weaponArm.rotation.z = 0;
      weaponArm.rotation.x = 0;
      if (heldFlask) heldFlask.visible = true;
    }
  }

  chidoriOrbGroup.visible = isChidoriCharge || isChidoriDash;
  if (chidoriOrbGroup.visible) {
    const pulse = isChidoriDash ? 1.35 + Math.sin(timeSec * 40) * 0.2 : 0.85 + Math.sin(timeSec * 35) * 0.18;
    chidoriOrbGroup.scale.setScalar(pulse);
    chidoriShell.rotation.y = timeSec * 18;
    chidoriShell.rotation.x = timeSec * 12;
    chidoriArc1.rotation.z = timeSec * 24;
    chidoriArc2.rotation.y = -timeSec * 22;
  }

  shieldBubble.visible = hero.shield > 0;
  susanooGroup.visible = Boolean(hero.susanoo);
  if (susanooGroup.visible) {
    susanooGroup.rotation.y = -hero.aimAngle;
    susanooGroup.position.y = Math.sin(timeSec * 3.5) * 3.0;
    if (hero.susanooShoot) {
      susBowGroup.rotation.z = 1.15;
      skyArrow.visible = true;
    } else {
      susBowGroup.rotation.z = 0.15;
      skyArrow.visible = false;
    }
    if (isAttacking) {
      const p = Math.min(1, Math.max(0, (timeSec - root.userData.slashStart) / 0.22));
      const ease = 1 - Math.pow(1 - p, 2);
      const dir = combo % 2 === 0 ? 1 : -1;
      susSwordArm.rotation.z = 1.05 - ease * 1.95;
      susSwordArm.rotation.y = dir * (0.85 - ease * 1.75);
      susSwordArm.rotation.x = dir * 0.65;
    } else {
      susSwordArm.rotation.z = 0.12;
      susSwordArm.rotation.y = isWalking ? Math.sin(timeSec * 8) * 0.15 : 0;
      susSwordArm.rotation.x = 0;
    }
  }
  amaterasuRing.visible = Boolean(hero.amaterasu);
  if (amaterasuRing.visible) {
    amaterasuRing.rotation.z = timeSec * 5;
  }

  shGroup.visible = isShRide;
  if (shGroup.visible) {
    shGroup.rotation.y = -hero.aimAngle;
    shGroup.position.y = isWalking ? Math.abs(Math.sin(timeSec * 22)) * 0.9 : 0;
  }

  rChargeGroup.visible = isRCharge;
  if (rChargeGroup.visible) {
    const progress = 1 - Math.max(0, Math.min(1, hero.rCharge / (hero.rChargeMax || 1.0)));
    const scaleR = (hero.rChargeRadius || 135) / 135;
    rChargeGroup.scale.set(scaleR, 1, scaleR);
    rChargeFill.scale.set(0.2 + 0.8 * progress, 0.2 + 0.8 * progress, 1);
    rChargeFill.material.opacity = 0.22 + 0.32 * progress;
  }

  qDodgeGroup.visible = Boolean(hero.dodgeQ > 0);
  if (qDodgeGroup.visible) {
    const ratio = Math.max(0.05, Math.min(1, hero.dodgeQ / (hero.dodgeQMax || 4.0)));
    qDodgeInner.scale.set(ratio, ratio, 1);
    qDodgeGroup.rotation.y = timeSec * 1.8;
  }

  const opacityScale = hero.stealth ? 0.28 : (hero.inBush ? 0.55 : 1.0);
  for (const state of visualMaterialStates) {
    const m = state.material;
    const transparent = state.transparent || opacityScale < 1;
    if (m.transparent !== transparent) {
      m.transparent = transparent;
      m.needsUpdate = true;
    }
    m.opacity = state.opacity * opacityScale;
    m.depthWrite = opacityScale < 1 ? false : state.depthWrite;
  }
}
