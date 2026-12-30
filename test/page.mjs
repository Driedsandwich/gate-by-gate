import { setImmediate } from 'node:timers/promises';

// Only the DOM operations used by the pages. Run their real event handlers offline.
class Element extends EventTarget {
  constructor(tag) {
    super();
    this.tag = tag;
  }
  children = [];
  dataset = {};
  style = { setProperty() {} };
  attributes = new Map();
  setAttribute(name, value) { this.attributes.set(name, String(value)); }
  getAttribute(name) { return this.attributes.get(name); }
  removeAttribute(name) { this.attributes.delete(name); }
  append(...nodes) { this.children.push(...nodes); }
  prepend(...nodes) { this.children.unshift(...nodes); }
  replaceChildren(...nodes) { this.children = nodes; }
  get lastElementChild() { return this.children.at(-1); }
  querySelectorAll(tag) {
    return this.children.flatMap(child => child.tag === tag ? [child] : child.querySelectorAll?.(tag) ?? []);
  }
  querySelector() { return new Element(); }
}

let page = 0;
export async function openPage(t, name, data, search = '', progress = {}) {
  const nodes = new Map();
  const at = id => {
    if (!nodes.has(id)) nodes.set(id, new Element());
    return nodes.get(id);
  };
  at('build-grid').querySelector = selector => at(selector.slice(1));
  const saved = new Map([['gate-school:progress', JSON.stringify(progress)]]);
  const globals = {
    navigator: {},
    document: Object.assign(new Element(), {
      documentElement: new Element(), getElementById: at,
      createElement: tag => new Element(tag), createElementNS: (_, tag) => new Element(tag)
    }),
    location: { search },
    localStorage: { getItem: key => saved.get(key) ?? null, setItem: (key, value) => saved.set(key, value) }
  };
  for (const [name, value] of Object.entries(globals)) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { configurable: true, value });
    t.after(() => previous ? Object.defineProperty(globalThis, name, previous) : delete globalThis[name]);
  }
  t.mock.method(globalThis, 'fetch', async () => Response.json(data));
  await import('../js/' + name + '.mjs?page=' + ++page);
  await setImmediate();
  return { at, saved };
}
