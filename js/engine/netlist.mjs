// TAP-02 combinational NAND records. The course contains no LATCH or REF.
export function bytes(value) {
  if (value instanceof Uint8Array) return value;
  if (typeof value !== 'string') throw new TypeError('Expected Uint8Array or hex');
  const text = value.replace(/^0x/, '');
  if (!/^(?:[a-f\d]{2})*$/i.test(text)) throw new TypeError('Invalid hex bytes');
  return Uint8Array.from(text.match(/../g) ?? [], pair => Number.parseInt(pair, 16));
}

export function hex(data) {
  return '0x' + Array.from(data, byte => byte.toString(16).padStart(2, '0')).join('');
}

function checkPins(nIn, nOut) {
  if (!Number.isInteger(nIn) || nIn < 0 || nIn > 65536 ||
      !Number.isInteger(nOut) || nOut < 1 || nOut > 65536) {
    throw new RangeError('Invalid TAP-02 pin count');
  }
}

export function decodeNand(data, nIn, nOut) {
  checkPins(nIn, nOut);
  data = bytes(data);
  if (data.length % 7) throw new Error('Truncated or unsupported TAP-02 record');
  const nGates = data.length / 7;
  const nSignals = 2 + nIn + nGates;
  if (nGates < nOut || nSignals > 2 ** 24) throw new Error('Invalid TAP-02 signal count');
  const gates = [];
  for (let offset = 0; offset < data.length; offset += 7) {
    if (data[offset] !== 0) throw new Error('Only TAP-02 NAND records are supported');
    const read = at => data[at] * 65536 + data[at + 1] * 256 + data[at + 2];
    const pins = [read(offset + 1), read(offset + 4)];
    const signal = 2 + nIn + gates.length;
    if (pins.some(pin => pin >= signal)) throw new Error('NAND input refers to a future signal');
    gates.push(pins);
  }
  return { nIn, nOut, gates, outputs: Array.from({ length: nOut }, (_, i) => nSignals - nOut + i) };
}

export function encodeNand(gates, nIn, nOut) {
  checkPins(nIn, nOut);
  if (gates.length < nOut || 2 + nIn + gates.length > 2 ** 24) {
    throw new RangeError('Invalid TAP-02 signal count');
  }
  const data = new Uint8Array(gates.length * 7);
  gates.forEach((pins, index) => {
    if (pins.length !== 2) throw new Error('NAND requires two inputs');
    pins.forEach((pin, input) => {
      if (!Number.isInteger(pin) || pin < 0 || pin >= 2 + nIn + index) {
        throw new RangeError('Invalid NAND input signal');
      }
      const offset = index * 7 + 1 + input * 3;
      data.set([pin >>> 16, pin >>> 8 & 255, pin & 255], offset);
    });
  });
  return data;
}

export function pack(bits) {
  const data = new Uint8Array(Math.ceil(bits.length / 8));
  bits.forEach((bit, i) => { if (bit) data[i >> 3] |= 1 << (i & 7); });
  return data;
}

export function unpack(value, count) {
  const data = bytes(value);
  return Array.from({ length: count }, (_, i) => (data[i >> 3] ?? 0) >> (i & 7) & 1);
}

export function inputsFor(row, count) {
  return Array.from({ length: count }, (_, i) => row >> i & 1);
}

export function evaluate(circuit, inputBytes) {
  const signals = [0, 1, ...unpack(inputBytes, circuit.nIn)];
  for (const [a, b] of circuit.gates) signals.push(1 - (signals[a] & signals[b]));
  const outputBits = circuit.outputs.map(signal => signals[signal]);
  return { signals, outputBits, outputs: pack(outputBits) };
}
