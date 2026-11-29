import { hex } from './netlist.mjs';

// Keccak-256 uses legacy Keccak padding for Ethereum function selectors.
const MASK = (1n << 64n) - 1n;
const ROUND_CONSTANTS = [
  0x0000000000000001n, 0x0000000000008082n, 0x800000000000808an, 0x8000000080008000n,
  0x000000000000808bn, 0x0000000080000001n, 0x8000000080008081n, 0x8000000000008009n,
  0x000000000000008an, 0x0000000000000088n, 0x0000000080008009n, 0x000000008000000an,
  0x000000008000808bn, 0x800000000000008bn, 0x8000000000008089n, 0x8000000000008003n,
  0x8000000000008002n, 0x8000000000000080n, 0x000000000000800an, 0x800000008000000an,
  0x8000000080008081n, 0x8000000000008080n, 0x0000000080000001n, 0x8000000080008008n
];
const ROTATION = [0, 1, 62, 28, 27, 36, 44, 6, 55, 20, 3, 10, 43, 25, 39, 41, 45, 15, 21, 8, 18, 2, 61, 56, 14];

function rotateLeft(value, bits) {
  if (!bits) return value;
  const shift = BigInt(bits);
  return ((value << shift) | (value >> (64n - shift))) & MASK;
}

function permute(state) {
  for (const constant of ROUND_CONSTANTS) {
    const parity = new Array(5);
    const correction = new Array(5);
    for (let x = 0; x < 5; x++) {
      parity[x] = state[x] ^ state[x + 5] ^ state[x + 10] ^ state[x + 15] ^ state[x + 20];
    }
    for (let x = 0; x < 5; x++) {
      correction[x] = parity[(x + 4) % 5] ^ rotateLeft(parity[(x + 1) % 5], 1);
    }
    const rotated = new Array(25);
    for (let y = 0; y < 5; y++) {
      for (let x = 0; x < 5; x++) {
        const lane = x + 5 * y;
        rotated[y + 5 * ((2 * x + 3 * y) % 5)] = rotateLeft(state[lane] ^ correction[x], ROTATION[lane]);
      }
    }
    for (let y = 0; y < 5; y++) {
      const row = 5 * y;
      for (let x = 0; x < 5; x++) {
        state[x + row] = rotated[x + row] ^ (~rotated[(x + 1) % 5 + row] & rotated[(x + 2) % 5 + row]);
      }
    }
    state[0] ^= constant;
  }
}

function keccak256(data) {
  const rate = 136;
  const padded = new Uint8Array(Math.ceil((data.length + 1) / rate) * rate);
  padded.set(data);
  padded[data.length] = 0x01;
  padded[padded.length - 1] |= 0x80;
  const state = new Array(25).fill(0n);
  for (let offset = 0; offset < padded.length; offset += rate) {
    for (let i = 0; i < rate; i++) {
      state[i >> 3] ^= BigInt(padded[offset + i]) << BigInt((i & 7) * 8);
    }
    permute(state);
  }
  const output = new Uint8Array(32);
  for (let i = 0; i < output.length; i++) {
    output[i] = Number((state[i >> 3] >> BigInt((i & 7) * 8)) & 255n);
  }
  return output;
}

export function selector(signature) {
  const hash = keccak256(new TextEncoder().encode(signature));
  return hex(hash.subarray(0, 4));
}
