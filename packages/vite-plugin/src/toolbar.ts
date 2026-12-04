import type { GuijamMessage } from '@guijam/contracts-ts';
import type { Tool, Widget, WidgetHost, WidgetModule } from '@guijam/overlay/host';
import { createElement, History, type IconNode, MousePointer, Pencil } from 'lucide';
import { LOGO_DATA_URL } from './logo.js';
import type { Shield } from './shield.js';
import { followTopLayer } from './top-layer.js';

export interface ToolbarChannel {
  send(event: 'gj:request', data: unknown): void;
  on(event: 'gj:response' | 'gj:event', listener: (data: GuijamMessage) => void): void;
}

const WIDGET_URL = '/@guijam/widget.js';
const REQUEST_TIMEOUT_MS = 20_000;
const TRACKER_TIMEOUT_MS = 65_000;
const TRACKER_POST_TIMEOUT_MS = 95_000;
const GENERATION_TIMEOUT_MS = 365_000;
const INSTALL_TIMEOUT_MS = 275_000;
const SPEECH_TIMEOUT_MS = 65_000;

export interface ToolSpec {
  tool: Tool;
  label: string;
  keys: string;
  icon: IconNode;
}

export const TOOLS: readonly ToolSpec[] = [
  { tool: 'select', label: 'Select object', keys: 'Alt+Shift+S', icon: MousePointer },
  { tool: 'draw', label: 'Draw', keys: 'Alt+Shift+D', icon: Pencil },
  { tool: 'history', label: 'History', keys: 'Alt+Shift+H', icon: History },
];

export const EXIT_HINT = 'Press Esc to exit';

export function tooltipFor(spec: ToolSpec, active: Tool | null): string {
  return active === spec.tool ? EXIT_HINT : `${spec.label} (${spec.keys})`;
}

const SHORTCUTS: Readonly<Record<string, Tool | 'toolbar'>> = {
  KeyS: 'select',
  KeyD: 'draw',
  KeyH: 'history',
  KeyM: 'toolbar',
};

export interface ShortcutKeys {
  altKey: boolean;
  shiftKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  code: string;
}

export function shortcutOf(keys: ShortcutKeys): Tool | 'toolbar' | null {
  if (!keys.altKey || !keys.shiftKey || keys.ctrlKey || keys.metaKey) return null;
  return SHORTCUTS[keys.code] ?? null;
}

const TOOLBAR_CSS = `
:host { all: initial; }
.toolbar {
  position: fixed; right: 20px; bottom: 20px; z-index: 2147483647;
  display: flex; align-items: center; gap: 4px;
  padding: 6px; border-radius: 12px; background: #1e1e1e;
  box-shadow: 0 2px 5px #00000026, 0 10px 24px #0000002e, 0 0 0.5px #00000014;
  font: 12px/1 Inter, system-ui, sans-serif;
}
.logo { width: 32px; height: 32px; border-radius: 8px; background: #fafafa; padding: 3px; box-sizing: border-box; }
.slot { position: relative; display: grid; }
.tool {
  width: 32px; height: 32px; display: grid; place-items: center; border: 0; border-radius: 8px;
  background: transparent; color: #fff; cursor: pointer; padding: 0;
}
.tool:hover { background: #383838; }
.tool[aria-pressed="true"] { background: #0d99ff; }
.tool:focus-visible { outline: 2px solid #0d99ff; outline-offset: 2px; }
.tool svg { width: 18px; height: 18px; }
.tool .key {
  display: none; padding: 1px 4px; border-radius: 4px; border: 1px solid #ffffffb3;
  font: 600 10px/1.2 Inter, system-ui, sans-serif; letter-spacing: 0.02em;
}
.tool[aria-pressed="true"] .icon { display: none; }
.tool[aria-pressed="true"] .key { display: block; }
.tip {
  position: absolute; bottom: calc(100% + 10px); left: 50%; transform: translateX(-50%);
  white-space: nowrap; padding: 5px 8px; border-radius: 6px; background: #1e1e1e; color: #fff;
  font: 500 11px/1.2 Inter, system-ui, sans-serif; box-shadow: 0 2px 8px #00000040;
  visibility: hidden; opacity: 0; transition: opacity 120ms ease; pointer-events: none;
}
.slot:hover .tip, .tool:focus-visible + .tip { visibility: visible; opacity: 1; }
`;

function isWidgetModule(value: unknown): value is WidgetModule {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as { mount?: unknown }).mount === 'function'
  );
}

function timeoutFor(type: string): number {
  if (type === 'generate.request' || type === 'generate.attach') return GENERATION_TIMEOUT_MS;
  if (type === 'dependencies.install') return INSTALL_TIMEOUT_MS;
  if (type === 'tracker.post' || type === 'tracker.report') return TRACKER_POST_TIMEOUT_MS;
  if (type.startsWith('tracker.')) return TRACKER_TIMEOUT_MS;
  if (type === 'speech.transcribe') return SPEECH_TIMEOUT_MS;
  return REQUEST_TIMEOUT_MS;
}

const PAGE_KEY = 'guijam:page';
const JOBS_KEY = 'guijam:jobs';
const STYLE_KEY = 'guijam:style';
const HISTORY_KEY = 'guijam:history';
const TICKET_PARAM = 'guijam-ticket';
const PAGE_ID = /^[\w-]{1,100}$/;

function pageId(): string {
  try {
    const known = sessionStorage.getItem(PAGE_KEY);
    if (known && PAGE_ID.test(known)) return known;
    const fresh = crypto.randomUUID();
    sessionStorage.setItem(PAGE_KEY, fresh);
    return fresh;
  } catch {
    return crypto.randomUUID();
  }
}

function pageReloaded(): boolean {
  try {
    const [entry] = performance.getEntriesByType('navigation');
    return entry instanceof PerformanceNavigationTiming && entry.type === 'reload';
  } catch {
    return false;
  }
}

function hasSavedJobs(): boolean {
  try {
    return [JOBS_KEY, STYLE_KEY, HISTORY_KEY].some((key) => Boolean(sessionStorage.getItem(key)));
  } catch {
    return false;
  }
}

function linksTicket(): boolean {
  try {
    return new URL(window.location.href).searchParams.has(TICKET_PARAM);
  } catch {
    return false;
  }
}

function createRequester(hot: ToolbarChannel): WidgetHost['request'] {
  const page = pageId();
  const reloaded = pageReloaded();
  const load = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
  let next = 1;
  const waiting = new Map<string, (reply: GuijamMessage) => void>();
  hot.on('gj:response', (reply) => {
    const resolve = reply.id === undefined ? undefined : waiting.get(reply.id);
    if (resolve && reply.id !== undefined) {
      waiting.delete(reply.id);
      resolve(reply);
    }
  });
  return (message) =>
    new Promise((resolve) => {
      const id = `w${next++}`;
      const timer = setTimeout(() => {
        waiting.delete(id);
        resolve({
          type: 'error',
          id,
          payload: {
            code: 'DAEMON_UNAVAILABLE',
            message: 'The dev server did not answer.',
            action: 'Check the dev server terminal, then retry.',
          },
        });
      }, timeoutFor(message.type));
      waiting.set(id, (reply) => {
        clearTimeout(timer);
        resolve(reply);
      });
      hot.send('gj:request', { ...message, id, pageId: page, reloaded, load });
    });
}

export function bootToolbar(hot: ToolbarChannel, shield: Shield, widgetUrl = WIDGET_URL): void {
  const hostElement = document.createElement('div');
  hostElement.id = 'guijam-root';
  document.documentElement.append(hostElement);
  const shadowRoot = hostElement.attachShadow({ mode: 'open' });
  shield.protect(hostElement, [new URL(widgetUrl, window.location.href).href]);
  followTopLayer(hostElement, shield.listen);
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(TOOLBAR_CSS);
  shadowRoot.adoptedStyleSheets = [sheet];

  const toolbar = document.createElement('div');
  toolbar.className = 'toolbar';
  toolbar.setAttribute('role', 'toolbar');
  toolbar.setAttribute('aria-label', 'GUIJam');
  const logo = document.createElement('img');
  logo.className = 'logo';
  logo.src = LOGO_DATA_URL;
  logo.alt = 'GUIJam';
  const buttons = TOOLS.map((spec) => {
    const slot = document.createElement('div');
    slot.className = 'slot';
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'tool';
    button.setAttribute('aria-label', spec.label);
    button.setAttribute('aria-pressed', 'false');
    button.setAttribute('aria-keyshortcuts', spec.keys);
    const icon = document.createElement('span');
    icon.className = 'icon';
    icon.append(createElement(spec.icon, { 'aria-hidden': 'true' }));
    const key = document.createElement('span');
    key.className = 'key';
    key.setAttribute('aria-hidden', 'true');
    key.textContent = 'Esc';
    button.append(icon, key);
    const tip = document.createElement('div');
    tip.className = 'tip';
    tip.id = `guijam-tip-${spec.tool}`;
    tip.setAttribute('role', 'tooltip');
    tip.textContent = tooltipFor(spec, null);
    button.setAttribute('aria-describedby', tip.id);
    slot.append(button, tip);
    return { spec, tool: spec.tool, button, tip, slot };
  });
  toolbar.append(logo, ...buttons.map(({ slot }) => slot));
  shadowRoot.append(toolbar);

  const request = createRequester(hot);
  const listeners = new Set<(message: GuijamMessage) => void>();
  hot.on('gj:event', (message) => {
    for (const listener of listeners) listener(message);
  });
  const onEvent: WidgetHost['onEvent'] = (listener) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  };
  let active: Tool | null = null;
  let widget: Promise<Widget> | undefined;

  const show = (tool: Tool | null) => {
    active = tool;
    for (const { spec, button, tip } of buttons) {
      const pressed = spec.tool === tool;
      button.setAttribute('aria-pressed', String(pressed));
      button.setAttribute('aria-keyshortcuts', pressed ? 'Escape' : spec.keys);
      tip.textContent = tooltipFor(spec, tool);
    }
  };

  const loadWidget = (): Promise<Widget> => {
    widget ??= import(
      /* @vite-ignore */ /* webpackIgnore: true */ /* turbopackIgnore: true */ widgetUrl
    ).then((module: unknown) => {
      if (!isWidgetModule(module)) throw new Error(`${widgetUrl} is not the GUIJam widget`);
      return module.mount({
        shadowRoot,
        hostElement,
        request,
        onEvent,
        onToolChange: show,
        intercept: shield.intercept,
      });
    });
    return widget;
  };

  const toggle = (tool: Tool) => {
    const next = active === tool ? null : tool;
    loadWidget().then(
      (loaded) => {
        loaded.setTool(next);
        show(next);
      },
      (error: unknown) => {
        widget = undefined;
        console.error('[guijam] the widget failed to load', error);
      },
    );
  };

  for (const { tool, button } of buttons) button.addEventListener('click', () => toggle(tool));

  if (hasSavedJobs() || linksTicket()) {
    loadWidget().catch((error: unknown) => {
      widget = undefined;
      console.error('[guijam] the widget failed to load', error);
    });
  }

  const typing = (target: EventTarget | null): boolean =>
    target instanceof HTMLElement &&
    (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));

  shield.intercept('keydown', (event) => {
    if (!(event instanceof KeyboardEvent)) return;
    const shortcut = shortcutOf(event);
    if (!shortcut || typing(event.composedPath()[0] ?? null)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (shortcut !== 'toolbar') {
      hostElement.hidden = false;
      toggle(shortcut);
      return;
    }
    hostElement.hidden = !hostElement.hidden;
    if (!hostElement.hidden || active === null || !widget) return;
    void widget.then((loaded) => {
      loaded.setTool(null);
      show(null);
    });
  });
}
