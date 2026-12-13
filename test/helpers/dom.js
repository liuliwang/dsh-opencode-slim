// Simulated-DOM environment for interface (B-layer) tests.
//
// `node --test` runs each test file in its own process, so one happy-dom
// Window per file, exposed on globalThis, is exactly the "page realm" the
// client half sees in production: bare `document` / `window` references
// inside the factory resolve against these.
//
// React is driven through `act` (React ≥18.3 exports it; react-dom/test-utils
// act is the deprecated alias) with IS_REACT_ACT_ENVIRONMENT set, so renders
// and state updates settle deterministically without timing helpers.

import { Window } from 'happy-dom';
import { act } from 'react';
import { createRoot } from 'react-dom/client';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const win = new Window({ url: 'https://plugins.local/' });
const doc = win.document;

globalThis.window = win;
globalThis.document = doc;
globalThis.HTMLElement = win.HTMLElement;
globalThis.HTMLInputElement = win.HTMLInputElement;
globalThis.Event = win.Event;
globalThis.MouseEvent = win.MouseEvent;
globalThis.KeyboardEvent = win.KeyboardEvent;
globalThis.CustomEvent = win.CustomEvent;

export const dom = { window: win, document: doc };

/** Render an element into the document body; returns { container, unmount() }. */
export async function mount(element) {
  const container = doc.createElement('div');
  doc.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => {
    root.render(element);
  });
  return {
    container,
    async unmount() {
      await act(async () => {
        root.unmount();
      });
      container.remove();
    },
  };
}

// ── role / name queries ──────────────────────────────────────────────────────
// A deliberately small accessible-name + role lookup, enough for this plugin's
// own widgets (which we author, so the markup is known). Exact name match on
// trimmed text; aria-label / aria-labelledby win over text content.

const HEADING_TAGS = new Set(['H1', 'H2', 'H3', 'H4', 'H5', 'H6']);

function inputRole(el) {
  const type = (el.getAttribute('type') ?? 'text').toLowerCase();
  if (type === 'checkbox') return 'checkbox';
  if (type === 'radio') return 'radio';
  if (type === 'button' || type === 'submit') return 'button';
  return 'textbox';
}

function roleOf(el) {
  const explicit = el.getAttribute('role');
  if (explicit) return explicit;
  switch (el.tagName) {
    case 'BUTTON': return 'button';
    case 'A': return el.hasAttribute('href') ? 'link' : null;
    case 'INPUT': return inputRole(el);
    case 'TEXTAREA': return 'textbox';
    case 'SELECT': return 'combobox';
    case 'OPTION': return 'option';
    default: return HEADING_TAGS.has(el.tagName) ? 'heading' : null;
  }
}

function accessibleName(el) {
  const ariaLabel = el.getAttribute('aria-label');
  if (ariaLabel !== null && ariaLabel.trim() !== '') return ariaLabel.trim();
  const labelledby = el.getAttribute('aria-labelledby');
  if (labelledby) {
    const source = doc.getElementById(labelledby);
    if (source) return (source.textContent ?? '').trim();
  }
  return (el.textContent ?? '').trim();
}

export function getAllByRole(scope, role, { name } = {}) {
  const matches = [];
  for (const el of scope.querySelectorAll('*')) {
    if (roleOf(el) !== role) continue;
    if (name !== undefined && accessibleName(el) !== name) continue;
    matches.push(el);
  }
  return matches;
}

export function getByRole(scope, role, options) {
  const matches = getAllByRole(scope, role, options);
  if (matches.length === 1) return matches[0];
  const label = `role "${role}"${options?.name !== undefined ? ` and name "${options.name}"` : ''}`;
  throw new Error(
    matches.length === 0
      ? `getByRole: no element with ${label} inside <${scope.tagName.toLowerCase()}>`
      : `getByRole: ${matches.length} elements with ${label} inside <${scope.tagName.toLowerCase()}>; narrow the query`
  );
}

/** Dispatch a bubbling click through the simulated DOM (React handles it at the root). */
export async function click(element) {
  await act(async () => {
    element.dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true, composed: true }));
  });
}

/** Dispatch a bubbling mousedown (the plugin's outside-close signal). */
export async function mouseDown(element) {
  await act(async () => {
    element.dispatchEvent(new win.MouseEvent('mousedown', { bubbles: true, cancelable: true, composed: true }));
  });
}

/** Dispatch a bubbling, cancelable keydown (Esc, Enter, arrows, …). */
export async function press(element, key, { code } = {}) {
  await act(async () => {
    element.dispatchEvent(new win.KeyboardEvent('keydown', {
      key,
      code: code ?? key,
      bubbles: true,
      cancelable: true,
      composed: true,
    }));
  });
}

/** Dispatch a bubbling mouseover — React synthesizes onMouseEnter from it. */
export async function hover(element) {
  await act(async () => {
    element.dispatchEvent(new win.MouseEvent('mouseover', { bubbles: true, cancelable: true, composed: true }));
  });
}

// React's value tracking dedupes plain `.value = x` writes on controlled and
// newly mounted inputs; going through the native prototype setter plus a
// bubbling `input` event matches what a real keystroke produces. The setter
// is picked from the element's own prototype so textareas work the same way.
function nativeValueSetterFor(element) {
  const proto = element instanceof win.HTMLTextAreaElement
    ? win.HTMLTextAreaElement.prototype
    : win.HTMLInputElement.prototype;
  return Object.getOwnPropertyDescriptor(proto, 'value').set;
}

export async function type(element, text) {
  await act(async () => {
    nativeValueSetterFor(element).call(element, text);
    element.dispatchEvent(new win.Event('input', { bubbles: true }));
  });
}
