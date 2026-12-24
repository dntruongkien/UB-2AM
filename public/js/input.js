export class InputHandler {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = {};
    this.mouseDown = false;
    this.mouseScreenX = window.innerWidth / 2;
    this.mouseScreenY = window.innerHeight / 2;
    this.pendingActions = { skillQ: false, skillE: false, skillR: false, flash: false };
    this.showScoreboard = false;
    this.onZoom = null;
    this.onUpgradeSkill = null;
    this.paused = false;
    this.keybinds = {
      skillQ: 'KeyQ',
      skillE: 'KeyE',
      skillR: 'KeyR',
      flash: 'Space',
    };

    window.addEventListener('keydown', (e) => {
      if (this.paused) return;
      if (document.activeElement && document.activeElement.tagName === 'INPUT') return;
      const k = e.key.toLowerCase();
      const c = e.code;
      if (
        (e.ctrlKey && (c === this.keybinds.skillQ || c === this.keybinds.skillE || c === this.keybinds.skillR)) ||
        k === '1' || k === '2' || k === '3'
      ) {
        e.preventDefault();
        const mapKey = (c === this.keybinds.skillQ || k === '1') ? 'Q' : ((c === this.keybinds.skillE || k === '2') ? 'E' : 'R');
        if (this.onUpgradeSkill) this.onUpgradeSkill(mapKey);
        return;
      }
      this.keys[k] = true;
      if (c === this.keybinds.skillQ) {
        e.preventDefault();
        this.pendingActions.skillQ = true;
      }
      if (c === this.keybinds.skillE) {
        e.preventDefault();
        this.pendingActions.skillE = true;
      }
      if (c === this.keybinds.skillR) {
        e.preventDefault();
        this.pendingActions.skillR = true;
      }
      if (c === this.keybinds.flash) {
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

    // Rời cửa sổ (Alt+Tab, đổi tab) thì keyup/mouseup tới nơi khác: tự nhả hết,
    // nếu không tướng cứ đi hoặc đánh mãi.
    window.addEventListener('blur', () => this.releaseAll());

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

    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      if (this.onZoom) this.onZoom(e.deltaY > 0 ? 0.08 : -0.08);
    }, { passive: false });
  }

  setKeybinds(binds) {
    if (!binds) return;
    this.keybinds = {
      skillQ: binds.skillQ || 'KeyQ',
      skillE: binds.skillE || 'KeyE',
      skillR: binds.skillR || 'KeyR',
      flash: binds.flash || 'Space',
    };
  }

  releaseAll() {
    this.keys = {};
    this.mouseDown = false;
    this.showScoreboard = false;
  }

  setPaused(paused) {
    this.paused = Boolean(paused);
    if (this.paused) this.releaseAll();
  }

  buildInputPacket(renderer, heroX, heroY) {
    const worldPt = renderer.screenToWorld(this.mouseScreenX, this.mouseScreenY);
    const aimX = worldPt.x;
    const aimY = worldPt.z;
    const aimAngle = Math.atan2(aimY - heroY, aimX - heroX);
    // Read the camera basis so keyboard movement follows the visible screen
    // orientation, even if the team or camera direction changes.
    renderer.camera.updateMatrixWorld(true);
    const cameraBasis = renderer.camera.matrixWorld.elements;
    const screenRightWorldX = cameraBasis[0];
    const screenUpMapY = cameraBasis[6];
    const screenRightIsPositiveX = screenRightWorldX >= 0;
    const screenUpIsPositiveMapY = screenUpMapY >= 0;

    const pkt = {
      up: Boolean(this.keys[screenUpIsPositiveMapY ? 's' : 'w']),
      down: Boolean(this.keys[screenUpIsPositiveMapY ? 'w' : 's']),
      left: Boolean(this.keys[screenRightIsPositiveX ? 'a' : 'd']),
      right: Boolean(this.keys[screenRightIsPositiveX ? 'd' : 'a']),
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
