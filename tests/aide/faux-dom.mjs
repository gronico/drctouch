// Faux document pour tester sous Node les scripts qui dessinent la page (cartes, Deck, Diagnostic, Son) :
// juste ce qu'ils utilisent, sans mise en page. Il compte les écritures, pour vérifier que redessiner
// les mêmes valeurs ne touche pas à la page. Le vrai navigateur reste testé par tests/e2e.
import { readFileSync } from "node:fs";
import vm from "node:vm";

const STATIC = new URL("../../internal/web/static/", import.meta.url);

export const writes = { n: 0 };

class Style {
  constructor() {
    const props = {};
    return new Proxy(this, {
      get: (_, k) => (k === "setProperty" ? (name, v) => { writes.n++; props[name] = String(v); } : k === "removeProperty" ? (name) => { writes.n++; delete props[name]; } : props[k] ?? ""),
      set: (_, k, v) => { writes.n++; props[k] = String(v); return true; },
    });
  }
}

export class Node {
  constructor(tag) {
    this.tagName = tag;
    this.childNodes = [];
    this.parentNode = null;
    this.attrs = {};
    this.dataset = {};
    this.style = new Style();
    this.listeners = {};
    this.data = ""; // texte d'un nœud texte
  }

  // Texte : comme dans un navigateur, l'écrire retire tous les enfants.
  get textContent() { return this.tagName === "#text" ? this.data : this.childNodes.map((n) => n.textContent).join(""); }
  set textContent(t) {
    writes.n++;
    if (this.tagName === "#text") { this.data = String(t); return; }
    for (const n of this.childNodes) n.parentNode = null;
    this.childNodes = [];
    if (String(t) !== "") this.childNodes.push(Object.assign(new Node("#text"), { data: String(t), parentNode: this }));
  }
  // Icônes fixes seulement (icons.js, son.js) : gardé tel quel, pas analysé.
  get innerHTML() { return this.html || ""; }
  set innerHTML(t) { writes.n++; this.html = String(t); }

  setAttribute(k, v) { writes.n++; this.attrs[k] = String(v); }
  getAttribute(k) { return Object.hasOwn(this.attrs, k) ? this.attrs[k] : null; }
  removeAttribute(k) { writes.n++; delete this.attrs[k]; }
  get className() { return this.attrs.class || ""; }
  set className(v) { this.setAttribute("class", v); }
  get title() { return this.attrs.title || ""; }
  set title(v) { this.setAttribute("title", v); }
  get hidden() { return !!this.isHidden; }
  set hidden(v) { if (!!v !== !!this.isHidden) writes.n++; this.isHidden = !!v; }

  // Ne compte que les vrais changements, comme le navigateur.
  get classList() {
    const all = () => this.className.split(" ").filter(Boolean);
    const toggle = (c, on = !all().includes(c)) => {
      const list = all(), had = list.includes(c);
      if (had !== !!on) this.className = (on ? [...list, c] : list.filter((x) => x !== c)).join(" ");
      return !!on;
    };
    return { contains: (c) => all().includes(c), toggle, add: (...cs) => cs.forEach((c) => toggle(c, true)), remove: (...cs) => cs.forEach((c) => toggle(c, false)) };
  }

  insert(nodes, at) {
    writes.n++;
    const list = nodes.map((n) => (n instanceof Node ? n : Object.assign(new Node("#text"), { data: String(n) })));
    for (const n of list) { if (n.parentNode) n.parentNode.childNodes = n.parentNode.childNodes.filter((x) => x !== n); n.parentNode = this; }
    this.childNodes.splice(at, 0, ...list);
  }
  get lastChild() { return this.childNodes.at(-1) || null; }
  append(...nodes) { this.insert(nodes, this.childNodes.length); }
  prepend(...nodes) { this.insert(nodes, 0); }
  insertBefore(n, ref) { this.insert([n], this.childNodes.indexOf(ref)); return n; }
  appendChild(n) { this.append(n); return n; }
  replaceChildren(...nodes) { for (const n of this.childNodes) n.parentNode = null; this.childNodes = []; this.insert(nodes, 0); }
  replaceWith(n) { const p = this.parentNode, at = p.childNodes.indexOf(this); this.remove(); p.insert([n], at); }
  remove() { if (!this.parentNode) return; writes.n++; this.parentNode.childNodes = this.parentNode.childNodes.filter((x) => x !== this); this.parentNode = null; }

  addEventListener(type, f) { (this.listeners[type] ||= []).push(f); }
  // Déclenche les écouteurs d'un événement.
  fire(type, ev = {}) { for (const f of this.listeners[type] || []) f({ type, preventDefault() {}, ...ev }); }

  // Descendants qui portent la classe, dans l'ordre de la page.
  all(cls) { return this.childNodes.flatMap((n) => [...(n.className.split(" ").includes(cls) ? [n] : []), ...n.all(cls)]); }
  one(cls) { return this.all(cls)[0]; }
}

// Document : $("#latency") et les autres éléments fixes de index.html existent, vides.
export function makeDocument() {
  const fixed = new Map();
  return {
    visibilityState: "visible", documentElement: new Node("html"), addEventListener() {},
    createElement: (tag) => new Node(tag),
    createElementNS: (_, tag) => new Node(tag),
    createTextNode: (t) => Object.assign(new Node("#text"), { data: String(t) }),
    querySelector: (s) => { if (!fixed.has(s)) fixed.set(s, new Node(s)); return fixed.get(s); },
  };
}

// Exécute des scripts de la page comme le navigateur (même portée), puis « tail », dont la valeur est
// rendue. globals : ce que les autres scripts fourniraient (app, send, …).
// setTimeout attend later() (runPage) ; setInterval ne tourne pas.
export function run(files, globals, tail) {
  const source = files.map((f) => readFileSync(new URL(f, STATIC), "utf8")).join("\n");
  return vm.runInContext(source + "\n" + tail, vm.createContext({ document: makeDocument(), console, Date, setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, clearInterval() {}, ...globals }));
}

// Page de DRCTouch avec le vrai app.js, sans PC au bout : files en plus de l'essentiel, tail comme
// pour run. frame() joue l'image suivante, later() les délais en attente, sent liste les messages
// envoyés au PC.
export function runPage(files, hello, tail, storage = { getItem: () => null, setItem() {}, removeItem() {} }) {
  const frames = [], sent = [], timers = new Map();
  let timerId = 0;
  const socket = { readyState: 1, send: (m) => sent.push(JSON.parse(m)), close() {} };
  const globals = {
    localStorage: storage, navigator: {}, location: { host: "pc" }, WebSocket: { OPEN: 1 },
    setTimeout: (f) => { timers.set(++timerId, f); return timerId; }, clearTimeout: (id) => timers.delete(id),
    requestAnimationFrame: (f) => frames.push(f), fetch: () => new Promise(() => {}), testHello: hello, testSocket: socket,
  };
  const page = run(["press-core.js", "values-core.js", "widgets-core.js", "dom.js", "icons.js", "app.js", "buttons.js", ...files], globals, `
// nav.js : les onglets ne sont pas testés ici.
function pages() { return (app.hello.layout && app.hello.layout.pages) || []; }
function buildTabs() {} function showPage() {} function pickPage() {} function updateAutoChip() {} function countLevel() {} const deck = { auto: true };
app.hello = testHello; app.ws = testSocket;
({ app, document, onMessage, render, renderChanges, updateWidgets, held, pending, ${tail} });`);
  const later = () => { const due = [...timers.values()]; timers.clear(); for (const f of due) f(); };
  return { ...page, sent, frames, frame: () => { for (const f of frames.splice(0)) f(); }, later };
}
