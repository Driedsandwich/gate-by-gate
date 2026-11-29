import { bytes, hex } from './netlist.mjs';
import { selector } from './keccak.mjs';

const netlistSelector = selector('netlist(uint256)');
const evalSelector = selector('eval(uint256,bytes)');
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

function word(value) {
  const n = BigInt(value);
  if (n < 0n || n >= 2n ** 256n) throw new RangeError('Invalid ABI uint256');
  return n.toString(16).padStart(64, '0');
}

function decodeBytes(result) {
  const data = hex(bytes(result)).slice(2);
  function readWord(start) {
    if (start + 64 > data.length) throw new Error('Short ABI response');
    const n = Number(BigInt('0x' + data.slice(start, start + 64)));
    if (!Number.isSafeInteger(n)) throw new Error('ABI response exceeds safe size');
    return n;
  }
  const offset = readWord(0);
  if (offset < 32 || offset % 32 || offset > data.length / 2 - 32) throw new Error('Invalid ABI offset');
  const start = offset * 2 + 64;
  const length = readWord(offset * 2);
  if (length > (data.length - start) / 2) throw new Error('Invalid ABI bytes length');
  return bytes(data.slice(start, start + length * 2));
}

export class XLayerClient {
  #lastStart = 0;
  #queue = Promise.resolve();
  #requestId = 1;
  #url;

  constructor(url = 'https://rpc.xlayer.tech') {
    this.#url = url;
  }

  #rpc(method, params = []) {
    const run = async () => {
      for (let attempt = 0; ; attempt++) {
        const wait = 250 - (Date.now() - this.#lastStart);
        if (wait > 0) await sleep(wait);
        this.#lastStart = Date.now();
        let response;
        try {
          response = await fetch(this.#url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ jsonrpc: '2.0', id: this.#requestId++, method, params }),
            signal: AbortSignal.timeout(8000)
          });
        } catch (error) {
          if (attempt === 2) throw error;
          await sleep(500 * (attempt + 1));
          continue;
        }
        if ((response.status === 429 || response.status >= 500) && attempt < 2) {
          await sleep(1000 * (attempt + 1));
          continue;
        }
        if (!response.ok) throw new Error('HTTP ' + response.status);
        const body = await response.json();
        if (body.error) throw new Error(body.error.message);
        if (typeof body.result !== 'string') throw new Error('Missing RPC result');
        return body.result;
      }
    };
    const pending = this.#queue.then(run);
    this.#queue = pending.catch(() => {});
    return pending;
  }

  #call(to, data) {
    if (!/^0x[a-f\d]{40}$/i.test(to)) throw new TypeError('Invalid processor address');
    return this.#rpc('eth_call', [{ to, data }, 'latest']).then(decodeBytes);
  }

  async chainId() {
    return Number(await this.#rpc('eth_chainId'));
  }

  netlist(processor, id) {
    return this.#call(processor, netlistSelector + word(id));
  }

  eval(processor, id, packedInputs) {
    const input = bytes(packedInputs);
    const payload = hex(input).slice(2).padEnd(Math.ceil(input.length / 32) * 64, '0');
    return this.#call(processor, evalSelector + word(id) + word(64) + word(input.length) + payload);
  }
}
