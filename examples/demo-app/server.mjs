#!/usr/bin/env node
/**
 * FicusRoot demo shop: a tiny app to practise on, with no dependencies.
 *
 *   node examples/demo-app/server.mjs          → v1 on http://localhost:5179
 *   node examples/demo-app/server.mjs --v2     → v2 ("the new release")
 *   node examples/demo-app/server.mjs --port 6000
 *
 * v2 changes some labels the way a real release would (for the self-healing demo)
 * and contains ONE deliberate real bug: the cart total is wrong. Healing must not "fix" that.
 * The bug: the cart page counts the first item twice (one $29.99 Backpack shows $59.98).
 *
 * Keep explanations like these in server-side comments only. Everything inside the page
 * templates below is sent to the browser, and AI tools read page scripts: a comment there
 * would give the answer away and spoil a fair demo.
 */
import http from 'node:http';
import { fileURLToPath } from 'node:url';

const PRODUCTS = [
  { id: 'backpack', name: 'Backpack', price: 29.99, blurb: 'Carries everything, even your test laptop.' },
  { id: 'bike-light', name: 'Bike Light', price: 9.99, blurb: 'Bright enough for night-time test runs.' },
  { id: 'tshirt', name: 'T-Shirt', price: 15.99, blurb: 'Soft cotton with a tiny ficus leaf.' },
];

/** Everything that differs between releases lives here. */
const COPY = {
  v1: { login: 'Log in', add: (n) => `Add ${n} to cart`, cartLink: 'Cart', cartTitle: 'Your cart', checkout: 'Checkout', remove: (n) => `Remove ${n}`, addId: (id) => `add-${id}` },
  v2: { login: 'Sign in', add: (n) => `Add ${n} to bag`, cartLink: 'Bag', cartTitle: 'Your bag', checkout: 'Proceed to checkout', remove: (n) => `Remove ${n}`, addId: (id) => `add-to-bag-${id}` },
};

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

function layout(version, title, body, { header = true } = {}) {
  const c = COPY[version];
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} · Ficus Shop</title>
<style>
  :root { --green:#2f6b3a; --green-2:#e8f2ea; --ink:#1d2420; --muted:#5d6a61; --line:#dfe6e1; }
  * { box-sizing: border-box; }
  body { margin:0; font: 16px/1.5 system-ui, -apple-system, "Segoe UI", sans-serif; color: var(--ink); background:#f7faf8; }
  header { background: var(--green); color:#fff; padding: 12px 24px; display:flex; align-items:center; gap:16px; }
  header .brand { font-weight:700; font-size:18px; margin-right:auto; }
  header a, header button { color:#fff; font: inherit; }
  header button { background:transparent; border:1px solid #fff8; border-radius:6px; padding:4px 10px; cursor:pointer; }
  .badge { background:#fff; color:var(--green); border-radius:999px; padding:0 8px; font-weight:700; margin-left:4px; }
  main { max-width: 860px; margin: 32px auto; padding: 0 16px; }
  .card { background:#fff; border:1px solid var(--line); border-radius:12px; padding:20px; }
  .grid { display:grid; grid-template-columns: repeat(auto-fill, minmax(230px, 1fr)); gap:16px; }
  h1 { margin: 0 0 16px; }
  h2 { margin: 0 0 4px; font-size: 18px; }
  .price { font-weight:700; color: var(--green); }
  .muted { color: var(--muted); }
  label { display:block; font-weight:600; margin: 12px 0 4px; }
  input { width:100%; padding:10px; border:1px solid var(--line); border-radius:8px; font: inherit; }
  .btn { background: var(--green); color:#fff; border:0; border-radius:8px; padding:10px 16px; font: inherit; font-weight:600; cursor:pointer; margin-top:16px; }
  .btn.secondary { background: var(--green-2); color: var(--green); }
  .alert { background:#fdecec; color:#8a1c1c; border-radius:8px; padding:10px; margin-top:12px; }
  table { width:100%; border-collapse: collapse; }
  td, th { text-align:left; padding:10px 6px; border-bottom:1px solid var(--line); }
  .total { font-size: 20px; font-weight: 700; margin-top: 16px; }
  .version { position: fixed; bottom: 8px; right: 12px; font-size: 12px; color: var(--muted); }
</style>
<script>
  const store = {
    get user() { return localStorage.getItem('ficus-user'); },
    set user(v) { v ? localStorage.setItem('ficus-user', v) : localStorage.removeItem('ficus-user'); },
    get cart() { try { return JSON.parse(localStorage.getItem('ficus-cart') || '[]'); } catch { return []; } },
    set cart(v) { localStorage.setItem('ficus-cart', JSON.stringify(v)); },
  };
  const PRODUCTS = ${JSON.stringify(PRODUCTS)};
  const VERSION = ${JSON.stringify(version)};
  function renderBadge() { const b = document.querySelector('[data-testid="cart-count"]'); if (b) b.textContent = String(store.cart.length); }
  if (${header} && !store.user) location.replace('/');
</script>
</head>
<body>
${
  header
    ? `<header>
  <span class="brand">🌿 Ficus Shop</span>
  <a href="/products">Products</a>
  <a href="/cart">${c.cartLink}</a><span class="badge" data-testid="cart-count" aria-label="Items in ${c.cartLink.toLowerCase()}">0</span>
  <button type="button" id="logout">Log out</button>
</header>`
    : ''
}
<main>
${body}
</main>
<div class="version">demo ${version}</div>
<script>
  document.getElementById('logout')?.addEventListener('click', () => { store.user = null; store.cart = []; location.assign('/'); });
  renderBadge();
</script>
</body>
</html>`;
}

const pages = {
  '/': (v) =>
    layout(
      v,
      'Log in',
      `<div class="card" style="max-width:420px;margin:40px auto">
  <h1>Welcome to Ficus Shop</h1>
  <p class="muted">Demo account: <strong>demo</strong> / <strong>demo123</strong></p>
  <form id="login" novalidate>
    <label for="username">Username</label>
    <input id="username" name="username" autocomplete="username">
    <label for="password">Password</label>
    <input id="password" name="password" type="password" autocomplete="current-password">
    <button class="btn" type="submit">${COPY[v].login}</button>
    <div id="error" class="alert" role="alert" hidden>Wrong username or password.</div>
  </form>
</div>
<script>
  if (store.user) location.replace('/products');
  document.getElementById('login').addEventListener('submit', (e) => {
    e.preventDefault();
    const u = document.getElementById('username').value.trim();
    const p = document.getElementById('password').value;
    if (u === 'demo' && p === 'demo123') { store.user = u; setTimeout(() => location.assign('/products'), 150); }
    else document.getElementById('error').hidden = false;
  });
</script>`,
      { header: false },
    ),

  '/products': (v) =>
    layout(
      v,
      'Products',
      `<h1>Products</h1>
<div class="grid">
${PRODUCTS.map(
  (p) => `  <section class="card" aria-labelledby="p-${p.id}">
    <h2 id="p-${p.id}">${esc(p.name)}</h2>
    <p class="muted">${esc(p.blurb)}</p>
    <div class="price">$${p.price.toFixed(2)}</div>
    <button class="btn" type="button" data-id="${p.id}" data-testid="${COPY[v].addId(p.id)}" aria-label="${esc(COPY[v].add(p.name))}">Add</button>
  </section>`,
).join('\n')}
</div>
<script>
  document.querySelectorAll('button[data-id]').forEach((b) => b.addEventListener('click', () => {
    const cart = store.cart; cart.push(b.dataset.id); store.cart = cart; renderBadge();
    b.textContent = 'Added ✓'; setTimeout(() => (b.textContent = 'Add'), 1200);
  }));
</script>`,
    ),

  '/cart': (v) =>
    layout(
      v,
      COPY[v].cartTitle,
      `<h1>${COPY[v].cartTitle}</h1>
<div class="card">
  <p id="empty" class="muted" hidden>Your ${COPY[v].cartLink.toLowerCase()} is empty.</p>
  <table id="items" aria-label="${COPY[v].cartTitle}"><thead><tr><th>Item</th><th>Price</th><th></th></tr></thead><tbody></tbody></table>
  <div class="total" data-testid="cart-total"></div>
  <button class="btn" type="button" id="go">${COPY[v].checkout}</button>
</div>
<script>
  function render() {
    const cart = store.cart;
    const body = document.querySelector('#items tbody');
    body.innerHTML = '';
    cart.forEach((id, i) => {
      const p = PRODUCTS.find((x) => x.id === id); if (!p) return;
      const tr = document.createElement('tr');
      tr.innerHTML = '<td>' + p.name + '</td><td>$' + p.price.toFixed(2) + '</td><td></td>';
      const rm = document.createElement('button'); rm.type = 'button'; rm.className = 'btn secondary'; rm.style.marginTop = '0';
      rm.textContent = 'Remove'; rm.setAttribute('aria-label', ${JSON.stringify(COPY[v].remove('{name}'))}.replace('{name}', p.name));
      rm.addEventListener('click', () => { const c = store.cart; c.splice(i, 1); store.cart = c; render(); renderBadge(); });
      tr.lastChild.appendChild(rm); body.appendChild(tr);
    });
    let total = cart.reduce((s, id) => s + (PRODUCTS.find((x) => x.id === id)?.price ?? 0), 0);
    if (VERSION === 'v2' && cart.length) total += PRODUCTS.find((x) => x.id === cart[0])?.price ?? 0;
    document.querySelector('[data-testid="cart-total"]').textContent = 'Total: $' + total.toFixed(2);
    document.getElementById('empty').hidden = cart.length > 0;
    document.getElementById('items').hidden = cart.length === 0;
    document.getElementById('go').disabled = cart.length === 0;
  }
  render();
  document.getElementById('go').addEventListener('click', () => location.assign('/checkout'));
</script>`,
    ),

  '/checkout': (v) =>
    layout(
      v,
      'Checkout',
      `<h1>Checkout</h1>
<form class="card" id="checkout" novalidate style="max-width:480px">
  <label for="first">First name</label><input id="first" autocomplete="given-name">
  <label for="last">Last name</label><input id="last" autocomplete="family-name">
  <label for="zip">Postal code</label><input id="zip" autocomplete="postal-code">
  <button class="btn" type="submit">Place order</button>
  <div id="error" class="alert" role="alert" hidden>Please fill in all fields.</div>
</form>
<script>
  document.getElementById('checkout').addEventListener('submit', (e) => {
    e.preventDefault();
    const ok = ['first', 'last', 'zip'].every((id) => document.getElementById(id).value.trim());
    if (!ok) { document.getElementById('error').hidden = false; return; }
    store.cart = []; location.assign('/complete');
  });
</script>`,
    ),

  '/complete': (v) =>
    layout(
      v,
      'Order complete',
      `<div class="card" style="text-align:center">
  <h1>Thank you for your order!</h1>
  <p>Your order number is <strong>FR-1001</strong>.</p>
  <a class="btn" href="/products" style="display:inline-block;text-decoration:none">Continue shopping</a>
</div>`,
    ),
};

/** Starts the demo app. Resolves with its URL. Tries the next port if the chosen one is busy. */
export function startDemo({ version = 'v1', port = 5179, host = '127.0.0.1', tries = 10, onShutdown } = {}) {
  if (!COPY[version]) throw new Error(`Unknown demo version "${version}" (use v1 or v2)`);
  const server = http.createServer((req, res) => {
    const path = new URL(req.url ?? '/', 'http://x').pathname.replace(/\/+$/, '') || '/';
    if (path === '/__version') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ app: 'ficus-demo-shop', version }));
      return;
    }
    // "ficusroot demo --restart" stops a shop started earlier, e.g. in a terminal the user can't find.
    // The custom header makes a browser ask first (CORS preflight), which this server never allows,
    // so only a local program can stop the shop, not a web page.
    if (path === '/__shutdown' && req.method === 'POST' && req.headers['x-ficusroot'] === 'restart') {
      res.writeHead(200, { 'content-type': 'application/json', connection: 'close' });
      res.end(JSON.stringify({ app: 'ficus-demo-shop', version, stopping: true }));
      setTimeout(() => {
        server.close(() => onShutdown?.());
        server.closeAllConnections?.();
      }, 0);
      return;
    }
    const page = pages[path];
    if (!page) {
      res.writeHead(404, { 'content-type': 'text/html; charset=utf-8' });
      res.end(layout(version, 'Not found', '<h1>Page not found</h1><p><a href="/products">Back to products</a></p>', { header: false }));
      return;
    }
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
    res.end(page(version));
  });
  return new Promise((resolvePromise, reject) => {
    let attempt = 0;
    const listen = (p) => {
      server.once('error', (err) => {
        if (err.code === 'EADDRINUSE' && ++attempt < tries) listen(p + 1);
        else reject(err);
      });
      server.listen(p, host, () => {
        const addr = server.address();
        resolvePromise({ url: `http://localhost:${addr.port}`, port: addr.port, version, close: () => new Promise((r) => server.close(() => r())) });
      });
    };
    listen(port);
  });
}

// Run directly: node examples/demo-app/server.mjs [--v2] [--port N]
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const args = process.argv.slice(2);
  const version = args.includes('--v2') || process.env.DEMO_VERSION === 'v2' ? 'v2' : 'v1';
  const portIdx = args.indexOf('--port');
  const port = Number(portIdx >= 0 ? args[portIdx + 1] : process.env.DEMO_PORT ?? 5179);
  startDemo({ version, port, onShutdown: () => console.log('\n  Stopped: another "ficusroot demo --restart" took over this port.\n') }).then(({ url }) => {
    console.log(`\n  Ficus Shop demo (${version}) is running at ${url}\n  Login: demo / demo123   ·   Press Ctrl+C to stop\n`);
  });
}
