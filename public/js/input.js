export class InputHandler {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = {};
    this.mouseDown = false;
    this.mouseScreenX = canvas.width / 2;
    this.mouseScreenY = canvas.height / 2;
    this.pendingActions = { skillQ: false, skillE: false, skillR: false, flash: false };
    this.showScoreboard = false;

    window.addEventListener('keydown', (e) => {
      if (document.activeElement && document.activeElement.tagName === 'INPUT') return;
      const k = e.key.toLowerCase();
      this.keys[k] = true;
      if (k === 'q') this.pendingActions.skillQ = true;
      if (k === 'e') this.pendingActions.skillE = true;
      if (k === 'r') this.pendingActions.skillR = true;
      if (e.code === 'Space') {
        e.preventDefault();
        this.pendingActions.flash = true;
      }
      if (e.key === 'Tab') {
        e.preventDefault();
        this.showScoreboard = true;
      }
    });

    window.addEventListener('keyup', (e) => {
      const k = e.key.toLowerCase();
      this.keys[k] = false;
      if (e.key === 'Tab') this.showScoreboard = false;
    });

    canvas.addEventListener('mousemove', (e) => {
      const rect = canvas.getBoundingClientRect();
      this.mouseScreenX = e.clientX - rect.left;
      this.mouseScreenY = e.clientY - rect.top;
    });

    canvas.addEventListener('mousedown', (e) => {
      if (e.button === 0) this.mouseDown = true;
    });

    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) this.mouseDown = false;
    });
  }

  buildInputPacket(cameraX, cameraY, heroX, heroY) {
    const aimX = cameraX + this.mouseScreenX;
    const aimY = cameraY + this.mouseScreenY;
    const aimAngle = Math.atan2(aimY - heroY, aimX - heroX);

    const pkt = {
      up: Boolean(this.keys['w']),
      down: Boolean(this.keys['s']),
      left: Boolean(this.keys['a']),
      right: Boolean(this.keys['d']),
      attack: this.mouseDown,
      aimAngle,
      aimX,
      aimY,
      skillQ: this.pendingActions.skillQ,
      skillE: this.pendingActions.skillE,
      skillR: this.pendingActions.skillR,
      flash: this.pendingActions.flash,
    };

    this.pendingActions.skillQ = false;
    this.pendingActions.skillE = false;
    this.pendingActions.skillR = false;
    this.pendingActions.flash = false;
    return pkt;
  }
}
