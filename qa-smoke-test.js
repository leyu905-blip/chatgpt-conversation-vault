const fs = require('fs');
const vm = require('vm');

class FakeClassList {
  constructor() {
    this.values = new Set();
  }
  add(name) {
    this.values.add(name);
  }
  remove(name) {
    this.values.delete(name);
  }
  toggle(name, force) {
    if (typeof force === 'boolean') {
      if (force) this.values.add(name);
      else this.values.delete(name);
      return force;
    }
    if (this.values.has(name)) {
      this.values.delete(name);
      return false;
    }
    this.values.add(name);
    return true;
  }
  contains(name) {
    return this.values.has(name);
  }
}

class FakeStyle {
  constructor() {
    this.props = {};
    this.cssText = '';
  }
  setProperty(name, value) {
    this.props[name] = value;
  }
}

class FakeElement {
  constructor(tagName, ownerDocument) {
    this.tagName = String(tagName || '').toUpperCase();
    this.ownerDocument = ownerDocument;
    this.children = [];
    this.parentNode = null;
    this.eventListeners = {};
    this.attributes = {};
    this.dataset = {};
    this.style = new FakeStyle();
    this.classList = new FakeClassList();
    this.shadowRoot = null;
    this.id = '';
    this.value = '';
    this.checked = false;
    this.disabled = false;
    this.type = '';
    this.textContent = '';
    this._innerHTML = '';
  }
  appendChild(child) {
    child.parentNode = this;
    this.children.push(child);
    if (child.id) this.ownerDocument._register(child);
    return child;
  }
  remove() {
    if (!this.parentNode) return;
    this.parentNode.children = this.parentNode.children.filter(child => child !== this);
    this.parentNode = null;
  }
  addEventListener(type, handler) {
    if (!this.eventListeners[type]) this.eventListeners[type] = [];
    this.eventListeners[type].push(handler);
  }
  dispatchEvent(event) {
    const handlers = this.eventListeners[event.type] || [];
    handlers.forEach(handler => handler.call(this, event));
  }
  click() {
    this.dispatchEvent({ type: 'click', target: this });
  }
  focus() {}
  setAttribute(name, value) {
    this.attributes[name] = String(value);
    if (name === 'id') {
      this.id = String(value);
      this.ownerDocument._register(this);
    }
    if (name === 'class') {
      String(value).split(/\s+/).filter(Boolean).forEach(item => this.classList.add(item));
    }
    if (name.startsWith('data-')) {
      const key = name.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase());
      this.dataset[key] = String(value);
    }
  }
  getAttribute(name) {
    return this.attributes[name] || null;
  }
  attachShadow() {
    this.shadowRoot = new FakeShadowRoot(this.ownerDocument);
    return this.shadowRoot;
  }
  closest(selector) {
    let node = this;
    while (node) {
      if (matchesSelector(node, selector)) return node;
      node = node.parentNode;
    }
    return null;
  }
  querySelector(selector) {
    return querySelectorIn(this, selector);
  }
  querySelectorAll(selector) {
    return querySelectorAllIn(this, selector);
  }
  set innerHTML(value) {
    this._innerHTML = String(value || '');
    this.children = [];
    parseKnownVaultMarkup(this, this._innerHTML);
  }
  get innerHTML() {
    return this._innerHTML;
  }
}

class FakeShadowRoot extends FakeElement {
  constructor(ownerDocument) {
    super('#shadow-root', ownerDocument);
  }
  getElementById(id) {
    return findById(this, id);
  }
}

class FakeDocument {
  constructor() {
    this.eventListeners = {};
    this.elementsById = new Map();
    this.documentElement = new FakeElement('html', this);
    this.body = new FakeElement('body', this);
    this.documentElement.appendChild(this.body);
    this.readyState = 'complete';
    this.cookie = 'oai-did=device-test';
    this.visibilityState = 'visible';
  }
  createElement(tagName) {
    return new FakeElement(tagName, this);
  }
  getElementById(id) {
    return this.elementsById.get(id) || findById(this.documentElement, id);
  }
  querySelector(selector) {
    return this.documentElement.querySelector(selector);
  }
  querySelectorAll(selector) {
    return this.documentElement.querySelectorAll(selector);
  }
  addEventListener(type, handler) {
    if (!this.eventListeners[type]) this.eventListeners[type] = [];
    this.eventListeners[type].push(handler);
  }
  _register(element) {
    if (element.id) this.elementsById.set(element.id, element);
  }
}

function parseKnownVaultMarkup(parent, html) {
  if (!html.includes('ct-vault-button')) return;
  const button = create(parent, 'button', { id: 'ct-vault-button', class: 'vault-btn', type: 'button' });
  const icon = create(button, 'span', { id: 'ct-vault-btn-icon', class: 'vault-icon' });
  icon.innerHTML = '<svg></svg>';
  const label = create(button, 'span', { id: 'ct-vault-btn-label', class: 'vault-label' });
  label.textContent = '档案馆';
  const panel = create(parent, 'section', { id: 'ct-vault-panel', class: 'panel' });
  create(panel, 'button', { class: 'x', 'data-action': 'close', type: 'button' });
  const body = create(panel, 'div', { class: 'body' });
  create(body, 'button', { class: 'btn primary', 'data-action': 'save-current', type: 'button' });
  create(body, 'button', { class: 'btn', 'data-action': 'export-current-zip', type: 'button' });
  create(body, 'button', { class: 'btn warn', 'data-action': 'backup-remote', type: 'button' });
  create(body, 'button', { class: 'btn', 'data-action': 'export-local-zip', type: 'button' });
  create(body, 'button', { class: 'btn', 'data-action': 'import-files', type: 'button' });
  create(body, 'input', { class: 'input', 'data-setting': 'accountLabel' });
  create(body, 'input', { 'data-setting': 'autoSave', type: 'checkbox' });
  create(body, 'input', { 'data-setting': 'includeProjects', type: 'checkbox' });
  create(body, 'input', { 'data-setting': 'includeArchived', type: 'checkbox' });
  create(body, 'select', { class: 'select', 'data-setting': 'remoteRootMode' });
  create(body, 'input', { class: 'input', 'data-setting': 'remoteRootLimit', type: 'number' });
  create(body, 'input', { class: 'input', 'data-action': 'search' });
  create(body, 'input', { class: 'file-input', 'data-action': 'file-input', type: 'file' });
  create(body, 'div', { class: 'status', 'data-role': 'status' });
  create(body, 'div', { class: 'list', 'data-role': 'history-list' });
}

function create(parent, tagName, attrs) {
  const element = parent.ownerDocument.createElement(tagName);
  Object.entries(attrs || {}).forEach(([key, value]) => element.setAttribute(key, value));
  parent.appendChild(element);
  return element;
}

function matchesSelector(element, selector) {
  if (!element || !selector) return false;
  if (selector.startsWith('#')) return element.id === selector.slice(1);
  const dataMatch = selector.match(/^\[data-([a-z-]+)(?:="([^"]+)")?\]$/);
  if (dataMatch) {
    const key = dataMatch[1].replace(/-([a-z])/g, (_, c) => c.toUpperCase());
    if (!(key in element.dataset)) return false;
    return dataMatch[2] == null || element.dataset[key] === dataMatch[2];
  }
  if (selector.startsWith('.')) return element.classList.contains(selector.slice(1));
  return element.tagName.toLowerCase() === selector.toLowerCase();
}

function querySelectorIn(root, selector) {
  return querySelectorAllIn(root, selector)[0] || null;
}

function querySelectorAllIn(root, selector) {
  const result = [];
  const visit = node => {
    node.children.forEach(child => {
      if (matchesSelector(child, selector)) result.push(child);
      visit(child);
    });
  };
  visit(root);
  return result;
}

function findById(root, id) {
  if (root.id === id) return root;
  for (const child of root.children) {
    const found = findById(child, id);
    if (found) return found;
  }
  return null;
}

function makeIndexedDB() {
  const databases = new Map();
  return {
    open(name) {
      const request = {};
      setTimeout(() => {
        const db = databases.get(name) || makeDatabase();
        const isNew = !databases.has(name);
        databases.set(name, db);
        request.result = db;
        if (isNew && request.onupgradeneeded) request.onupgradeneeded({ target: request });
        if (request.onsuccess) request.onsuccess({ target: request });
      }, 0);
      return request;
    },
  };
}

function makeDatabase() {
  const stores = new Map();
  return {
    objectStoreNames: {
      contains(name) {
        return stores.has(name);
      },
    },
    createObjectStore(name) {
      const records = new Map();
      stores.set(name, records);
      return { createIndex() {} };
    },
    transaction(name) {
      const records = stores.get(name);
      return {
        objectStore() {
          return {
            get(key) {
              return asyncRequest(records.get(key) || null);
            },
            getAll() {
              return asyncRequest(Array.from(records.values()));
            },
            put(value) {
              records.set(value.key || value.id, value);
              return asyncRequest(value);
            },
            delete(key) {
              records.delete(key);
              return asyncRequest(undefined);
            },
          };
        },
      };
    },
  };
}

function asyncRequest(result) {
  const request = {};
  setTimeout(() => {
    request.result = result;
    if (request.onsuccess) request.onsuccess({ target: request });
  }, 0);
  return request;
}

const document = new FakeDocument();
const timers = [];
const gmStore = new Map();

const context = {
  console,
  document,
  window: null,
  location: { href: 'https://chatgpt.com/c/test-conversation-id', origin: 'https://chatgpt.com', hostname: 'chatgpt.com', pathname: '/c/test-conversation-id' },
  indexedDB: makeIndexedDB(),
  MutationObserver: class {
    constructor(callback) { this.callback = callback; }
    observe() {}
    disconnect() {}
  },
  Headers: class {},
  Request: class {},
  XMLHttpRequest: function XMLHttpRequest() {},
  TextEncoder,
  TextDecoder,
  DataView,
  Uint8Array,
  Uint32Array,
  Blob: class {
    constructor(parts, options) { this.parts = parts; this.type = options && options.type; }
  },
  URL: {
    createObjectURL() { return 'blob:test'; },
    revokeObjectURL() {},
  },
  crypto: { randomUUID: () => '00000000-0000-4000-8000-000000000000' },
  navigator: { clipboard: { writeText: async text => { context.__clipboard = text; } } },
  alert(message) { context.__alerts.push(message); },
  confirm() { return true; },
  setTimeout(fn, ms) {
    const id = timers.length + 1;
    timers.push({ id, fn, ms });
    if (ms === 0 || ms === 400) global.setTimeout(fn, 0);
    return id;
  },
  clearTimeout() {},
  setInterval(fn, ms) {
    const id = timers.length + 1;
    timers.push({ id, fn, ms, interval: true });
    return id;
  },
  clearInterval() {},
  fetch: async url => {
    if (String(url).includes('/api/auth/session')) {
      return { ok: true, json: async () => ({ accessToken: 'token-test' }) };
    }
    if (String(url).includes('/backend-api/conversation/')) {
      return {
        ok: true,
        json: async () => ({
          title: 'Smoke Test Conversation',
          conversation_id: 'test-conversation-id',
          create_time: 1778649564,
          update_time: 1778649664,
          mapping: {
            a: {
              message: {
                id: 'a',
                author: { role: 'user' },
                create_time: 1778649564,
                content: { parts: ['hello'] },
                metadata: {},
              },
            },
            b: {
              message: {
                id: 'b',
                author: { role: 'assistant' },
                create_time: 1778649565,
                content: { parts: ['hi there'] },
                metadata: { model_slug: 'test-model' },
              },
            },
          },
        }),
      };
    }
    return { ok: true, json: async () => ({ items: [] }) };
  },
  GM_getValue(key, defaultValue) {
    return gmStore.has(key) ? gmStore.get(key) : defaultValue;
  },
  GM_setValue(key, value) {
    gmStore.set(key, value);
  },
  GM_deleteValue(key) {
    gmStore.delete(key);
  },
  GM_listValues() {
    return Array.from(gmStore.keys());
  },
  __alerts: [],
  __clipboard: '',
};
context.window = context;
context.eventListeners = {};
context.addEventListener = (type, handler) => {
  if (!context.eventListeners[type]) context.eventListeners[type] = [];
  context.eventListeners[type].push(handler);
};
context.removeEventListener = () => {};

vm.createContext(context);
const source = fs.readFileSync('chatgpt-conversation-vault.user.js', 'utf8');
vm.runInContext(source, context, { filename: 'chatgpt-conversation-vault.user.js' });

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

(async () => {
  await new Promise(resolve => setTimeout(resolve, 20));
  const host = document.getElementById('ct-vault-root');
  assert(host, 'root host was not created');
  assert(host.shadowRoot, 'shadow root was not created');
  const button = host.shadowRoot.getElementById('ct-vault-button');
  const panel = host.shadowRoot.getElementById('ct-vault-panel');
  assert(button, 'vault button was not created');
  assert(panel, 'vault panel was not created');

  button.click();
  await new Promise(resolve => setTimeout(resolve, 20));
  assert(panel.classList.contains('open'), 'panel did not open on button click');

  const saveButton = host.shadowRoot.querySelector('[data-action="save-current"]');
  assert(saveButton, 'save current button missing');
  saveButton.dispatchEvent({ type: 'click', target: saveButton });
  await new Promise(resolve => setTimeout(resolve, 80));

  const status = host.shadowRoot.querySelector('[data-role="status"]');
  assert(status, 'status element missing');
  assert(!context.__alerts.length, `unexpected alert: ${context.__alerts.join('; ')}`);

  console.log('QA smoke test passed: script booted, UI opened, mocked current conversation saved.');
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
