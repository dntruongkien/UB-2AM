// Bộ vẽ nhân vật hoạt hình 2D tối giản có chuyển động thực (Idle, Walk, Attack, Skill)
export function drawAnimatedHero(ctx, hero, heroCfg, timeSec, isSelf) {
  const rig = heroCfg.visualRig;
  const radius = heroCfg.radius || 20;
  const isWalking = hero.anim === 'walk';
  const isAttacking = hero.anim === 'attack' || hero.anim === 'skill';

  ctx.save();
  ctx.translate(hero.x, hero.y);

  // Làm mờ nếu đứng trong bụi cỏ
  if (hero.inBush) {
    ctx.globalAlpha = 0.55;
  }

  // Bóng dưới chân
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath();
  ctx.ellipse(0, radius * 0.85, radius * 0.85, radius * 0.35, 0, 0, Math.PI * 2);
  ctx.fill();

  // Vòng tròn đội hình dưới chân
  ctx.strokeStyle = hero.team === 'blue' ? '#3b82f6' : '#ef4444';
  ctx.lineWidth = isSelf ? 3 : 2;
  ctx.beginPath();
  ctx.ellipse(0, radius * 0.78, radius * 0.95, radius * 0.42, 0, 0, Math.PI * 2);
  ctx.stroke();

  // Nhịp nhún thân (thở khi đứng, nhún nhanh khi chạy)
  const bob = isWalking
    ? Math.abs(Math.sin(timeSec * 14)) * -4.5
    : Math.sin(timeSec * 3.5) * 1.5;

  // Hai chân bước xen kẽ khi chạy
  const legSwing = isWalking ? Math.sin(timeSec * 14) * 7 : 0;
  ctx.fillStyle = '#1e293b';
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 2;
  // Chân trái
  ctx.beginPath();
  ctx.arc(-6, radius * 0.55 + legSwing * 0.45, 5.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // Chân phải
  ctx.beginPath();
  ctx.arc(6, radius * 0.55 - legSwing * 0.45, 5.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Xoay tay & vũ khí theo hướng ngắm chuột
  ctx.save();
  ctx.translate(0, bob);
  ctx.rotate(hero.aimAngle);

  const swing = isAttacking ? Math.sin(timeSec * 35) * 0.55 : (isWalking ? Math.sin(timeSec * 14) * 0.12 : 0);
  ctx.rotate(swing);

  // Tay & Vũ khí
  ctx.fillStyle = rig.accentColor;
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 2;
  if (rig.weapon === 'sword') {
    ctx.fillRect(radius * 0.5, -3, 22, 6);
    ctx.strokeRect(radius * 0.5, -3, 22, 6);
  } else if (rig.weapon === 'bow') {
    ctx.strokeStyle = rig.accentColor;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(radius * 0.55, 0, 14, -Math.PI * 0.45, Math.PI * 0.45);
    ctx.stroke();
  } else if (rig.weapon === 'staff') {
    ctx.fillStyle = '#78350f';
    ctx.fillRect(radius * 0.45, -2.5, 22, 5);
    ctx.fillStyle = rig.accentColor;
    ctx.beginPath();
    ctx.arc(radius * 0.45 + 23, 0, 6, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // shield_hammer
    ctx.fillStyle = rig.accentColor;
    ctx.fillRect(radius * 0.6, -12, 8, 24);
    ctx.strokeRect(radius * 0.6, -12, 8, 24);
  }
  ctx.restore();

  // Thân chính (Cartoon viền đậm)
  ctx.save();
  ctx.translate(0, bob);
  ctx.fillStyle = rig.bodyColor;
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.85, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Mũ / Băng đô đặc trưng
  if (rig.headgear === 'headband') {
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(-radius * 0.78, -radius * 0.45, radius * 1.56, 5);
  } else if (rig.headgear === 'wizard_hat') {
    ctx.fillStyle = '#4c1d95';
    ctx.beginPath();
    ctx.moveTo(-radius * 0.75, -radius * 0.35);
    ctx.lineTo(0, -radius * 1.35);
    ctx.lineTo(radius * 0.75, -radius * 0.35);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (rig.headgear === 'hood') {
    ctx.fillStyle = '#065f46';
    ctx.beginPath();
    ctx.arc(0, -3, radius * 0.7, Math.PI, 0);
    ctx.fill();
  } else if (rig.headgear === 'helmet') {
    ctx.fillStyle = '#d97706';
    ctx.fillRect(-radius * 0.6, -radius * 0.7, radius * 1.2, 8);
  }

  // Hai mắt nhìn về hướng ngắm
  const eyeDist = radius * 0.32;
  const ex = Math.cos(hero.aimAngle) * eyeDist;
  const ey = Math.sin(hero.aimAngle) * eyeDist;
  const px = -Math.sin(hero.aimAngle) * 5;
  const py = Math.cos(hero.aimAngle) * 5;
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(ex + px, ey + py, 3.2, 0, Math.PI * 2);
  ctx.arc(ex - px, ey - py, 3.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.arc(ex + px + Math.cos(hero.aimAngle), ey + py + Math.sin(hero.aimAngle), 1.6, 0, Math.PI * 2);
  ctx.arc(ex - px + Math.cos(hero.aimAngle), ey - py + Math.sin(hero.aimAngle), 1.6, 0, Math.PI * 2);
  ctx.fill();

  // Lớp khiên nếu đang có shield
  if (hero.shield > 0) {
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, radius + 6, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();

  // Thanh máu & Tên + Level trên đầu
  const barW = 54;
  const hpPct = Math.max(0, Math.min(1, hero.hp / hero.maxHp));
  ctx.globalAlpha = 1;
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(-barW / 2, -radius - 20, barW, 7);
  ctx.fillStyle = hero.team === 'blue' ? '#38bdf8' : '#f87171';
  if (isSelf) ctx.fillStyle = '#4ade80';
  ctx.fillRect(-barW / 2 + 1, -radius - 19, (barW - 2) * hpPct, 5);

  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 11px Segoe UI, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`Lv.${hero.level} ${hero.name}`, 0, -radius - 25);

  ctx.restore();
}
