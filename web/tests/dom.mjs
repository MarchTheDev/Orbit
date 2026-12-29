/** A document to mount a page in, and the few things jsdom leaves out. */
import { JSDOM } from 'jsdom';

const NAMES = ['HTMLElement', 'HTMLInputElement', 'Element', 'Node', 'KeyboardEvent', 'CustomEvent', 'MouseEvent', 'localStorage'];

export function openDom() {
  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', { pretendToBeVisual: true, url: 'http://localhost/' });
  const { window } = dom;
  window.Node.prototype.attachEvent = () => {};
  window.Node.prototype.detachEvent = () => {};
  for (const name of ['scrollIntoView', 'scrollTo', 'scrollBy']) window.Element.prototype[name] = () => {};
  const observer = class { observe() {} unobserve() {} disconnect() {} };
  window.ResizeObserver = observer;
  window.IntersectionObserver = observer;
  const values = {
    window,
    document: window.document,
    navigator: window.navigator,
    ResizeObserver: observer,
    IntersectionObserver: observer,
    requestAnimationFrame: window.requestAnimationFrame.bind(window),
    cancelAnimationFrame: window.cancelAnimationFrame.bind(window),
    IS_REACT_ACT_ENVIRONMENT: true,
    ...Object.fromEntries(NAMES.map((name) => [name, window[name]])),
  };
  const before = Object.keys(values).map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]);
  for (const [name, value] of Object.entries(values)) Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
  return {
    window,
    close() {
      window.close();
      for (const [name, descriptor] of before) {
        if (descriptor) Object.defineProperty(globalThis, name, descriptor);
        else delete globalThis[name];
      }
    },
  };
}

/** Counts what fails, and hands the count to the runner. */
export function checker() {
  let failures = 0;
  return {
    check(name, ok, detail = '') {
      if (!ok) failures += 1;
      console.log(`  ${ok ? 'ok   ' : 'FAIL '}${name}${!ok && detail ? `\n       ${detail}` : ''}`);
    },
    done() {
      globalThis.__orbitFailures = (globalThis.__orbitFailures ?? 0) + failures;
    },
  };
}
