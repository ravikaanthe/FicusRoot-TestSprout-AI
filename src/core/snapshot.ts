import type { Page } from '@playwright/test';
import { candidatesFor, rankOnPage, type ElementFacts, type RankedLocator } from './locators.js';
import { redact } from './redact.js';

export interface PageElement {
  role?: string;
  name?: string;
  tag: string;
  type?: string;
  best?: RankedLocator;
  alternatives: RankedLocator[];
}

export interface PageSnapshot {
  url: string;
  title: string;
  elements: PageElement[];
  /** Playwright's accessibility tree (YAML), truncated to keep AI context small. */
  ariaSnapshot: string;
  truncated: boolean;
}

const MAX_ARIA_CHARS = 6000;

/**
 * Collects facts about interactive and assertion-worthy elements in the page.
 * Runs inside the browser, so it must be self-contained (no outer variables).
 */
function collectFacts(maxElements: number): ElementFacts[] {
  const IMPLICIT: Record<string, (el: Element) => string | undefined> = {
    a: (el) => (el.hasAttribute('href') ? 'link' : undefined),
    button: () => 'button',
    select: (el) => ((el as HTMLSelectElement).multiple || (el as HTMLSelectElement).size > 1 ? 'listbox' : 'combobox'),
    textarea: () => 'textbox',
    h1: () => 'heading', h2: () => 'heading', h3: () => 'heading', h4: () => 'heading', h5: () => 'heading', h6: () => 'heading',
    img: (el) => (el.getAttribute('alt') ? 'img' : undefined),
    input: (el) => {
      const t = ((el as HTMLInputElement).type || 'text').toLowerCase();
      if (['button', 'submit', 'reset', 'image'].includes(t)) return 'button';
      if (t === 'checkbox') return 'checkbox';
      if (t === 'radio') return 'radio';
      if (t === 'number') return 'spinbutton';
      if (t === 'range') return 'slider';
      if (t === 'search') return 'searchbox';
      if (['text', 'email', 'tel', 'url'].includes(t)) return 'textbox';
      return undefined; // password, hidden, date… have no textbox role
    },
  };
  const clean = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();
  const isVisible = (el: Element) => {
    const r = (el as HTMLElement).getBoundingClientRect();
    const st = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && st.visibility !== 'hidden' && st.display !== 'none';
  };
  const labelOf = (el: Element): string => {
    const id = el.getAttribute('id');
    if (id) {
      const l = document.querySelector(`label[for="${CSS.escape(id)}"]`);
      if (l) return clean(l.textContent);
    }
    const wrap = el.closest('label');
    if (wrap) return clean(wrap.textContent);
    return '';
  };
  const nameOf = (el: Element, label: string): string => {
    const aria = el.getAttribute('aria-label');
    if (aria) return clean(aria);
    const by = el.getAttribute('aria-labelledby');
    if (by) return clean(by.split(/\s+/).map((i) => document.getElementById(i)?.textContent ?? '').join(' '));
    const tag = el.tagName.toLowerCase();
    if (tag === 'input') {
      const t = (el as HTMLInputElement).type;
      if (['button', 'submit', 'reset'].includes(t)) return clean((el as HTMLInputElement).value);
      if (t === 'image') return clean(el.getAttribute('alt'));
      return label || clean(el.getAttribute('title')) || clean(el.getAttribute('placeholder'));
    }
    if (tag === 'select' || tag === 'textarea') return label || clean(el.getAttribute('title'));
    if (tag === 'img') return clean(el.getAttribute('alt'));
    return clean((el as HTMLElement).innerText ?? el.textContent) || clean(el.getAttribute('title'));
  };

  const selector = 'a[href],button,input:not([type=hidden]),select,textarea,h1,h2,h3,[role],[data-testid],img[alt]';
  const out: ElementFacts[] = [];
  for (const el of Array.from(document.querySelectorAll(selector))) {
    if (out.length >= maxElements) break;
    if (!isVisible(el)) continue;
    const tag = el.tagName.toLowerCase();
    const label = ['input', 'select', 'textarea'].includes(tag) ? labelOf(el) : '';
    const role = el.getAttribute('role') ?? IMPLICIT[tag]?.(el);
    const name = nameOf(el, label);
    out.push({
      tag,
      role: role ?? undefined,
      name: name.slice(0, 120) || undefined,
      label: label || undefined,
      placeholder: el.getAttribute('placeholder') ?? undefined,
      testId: el.getAttribute('data-testid') ?? undefined,
      text: ['input', 'select', 'textarea', 'img'].includes(tag) ? undefined : clean((el as HTMLElement).innerText).slice(0, 120) || undefined,
      type: tag === 'input' ? (el as HTMLInputElement).type : undefined,
    });
  }
  return out;
}

export async function takeSnapshot(page: Page, maxElements = 60): Promise<PageSnapshot> {
  await page.waitForLoadState('domcontentloaded');
  const facts = await page.evaluate(collectFacts, maxElements);
  const elements: PageElement[] = [];
  for (const f of facts) {
    const ranked = await rankOnPage(page, candidatesFor(f));
    elements.push({
      role: f.role,
      name: f.name ? redact(f.name) : undefined,
      tag: f.tag,
      type: f.type,
      best: ranked[0],
      alternatives: ranked.slice(1, 3),
    });
  }
  const aria = await page
    .locator('body')
    .ariaSnapshot({ timeout: 5000 })
    .catch(() => '(accessibility snapshot unavailable)');
  const truncated = aria.length > MAX_ARIA_CHARS;
  return {
    url: page.url(),
    title: await page.title(),
    elements,
    ariaSnapshot: redact(truncated ? `${aria.slice(0, MAX_ARIA_CHARS)}\n… (truncated)` : aria),
    truncated,
  };
}
