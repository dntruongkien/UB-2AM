// Bộ sinh số ngẫu nhiên cho xúc xắc 7xbet.
//
// Dùng crypto.getRandomValues (CSPRNG của trình duyệt/hệ điều hành) thay cho
// Math.random (thuật toán xorshift128+ của V8: phân bố đều nhưng đoán được
// chuỗi số tiếp theo nếu biết vài giá trị trước đó).
// Mỗi viên xúc xắc được tung độc lập, không có trọng số hay "cầu" sắp đặt.

const UINT32_RANGE = 0x1_0000_0000; // 2^32

function cryptoSource() {
  const c = globalThis.crypto;
  return c && typeof c.getRandomValues === 'function' ? c : null;
}

/** Một số nguyên 32-bit không dấu lấy từ CSPRNG. */
export function secureUint32() {
  const c = cryptoSource();
  if (c) {
    const buf = new Uint32Array(1);
    c.getRandomValues(buf);
    return buf[0];
  }
  // Trình duyệt quá cũ không có Web Crypto: đành dùng Math.random.
  return Math.floor(Math.random() * UINT32_RANGE);
}

/**
 * Số nguyên đều trong [0, n). Dùng "rejection sampling": loại bỏ phần dư ở
 * cuối dải 2^32 để mọi kết quả có xác suất đúng bằng nhau (không bị lệch modulo).
 */
export function randomInt(n, source = secureUint32) {
  if (!Number.isInteger(n) || n <= 0 || n > UINT32_RANGE) {
    throw new RangeError(`randomInt: n không hợp lệ (${n})`);
  }
  const limit = UINT32_RANGE - (UINT32_RANGE % n);
  let x;
  do {
    x = source();
  } while (x >= limit);
  return x % n;
}

/** Một viên xúc xắc 1..6, mỗi mặt đúng 1/6. */
export function rollDie(source) {
  return 1 + randomInt(6, source);
}

/** Ba viên xúc xắc độc lập. */
export function rollThreeDice(source) {
  return [rollDie(source), rollDie(source), rollDie(source)];
}

/** Kết quả theo luật hiện tại của bàn: tổng >= 11 là TÀI, còn lại là XỈU. */
export function judgeDice(dice) {
  const sum = dice[0] + dice[1] + dice[2];
  const isTriple = dice[0] === dice[1] && dice[1] === dice[2];
  return { sum, result: sum >= 11 ? 'tai' : 'xiu', isTriple };
}
