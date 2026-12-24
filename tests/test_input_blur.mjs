// Rời cửa sổ khi đang giữ phím/chuột thì phải tự nhả. Chạy: node tests/test_input_blur.mjs
import assert from 'node:assert/strict';

globalThis.window = Object.assign(new EventTarget(), { innerWidth: 800, innerHeight: 600 });
globalThis.document = { activeElement: null };
const { InputHandler } = await import('../public/js/input.js');

const canvas = new EventTarget();
const input = new InputHandler(canvas);
const fire = (target, type, props) => target.dispatchEvent(Object.assign(new Event(type), props));
const elements = new Array(16).fill(0);
elements[0] = 1;
const renderer = {
  screenToWorld: () => ({ x: 0, z: 0 }),
  camera: { updateMatrixWorld() {}, matrixWorld: { elements } },
};
const packet = () => input.buildInputPacket(renderer, 0, 0);

fire(window, 'keydown', { key: 'd', code: 'KeyD' });
fire(canvas, 'mousedown', { button: 0 });
assert.equal(packet().right, true);
assert.equal(packet().attack, true);

fire(window, 'blur');
assert.equal(packet().right, false, 'tướng không được đi tiếp');
assert.equal(packet().attack, false, 'tướng không được đánh tiếp');

fire(window, 'keydown', { key: 'd', code: 'KeyD' });
assert.equal(packet().right, true, 'quay lại bấm phím vẫn đi được');
console.log('OK');
