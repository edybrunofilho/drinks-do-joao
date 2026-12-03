#!/usr/bin/env node
/**
 * Servidor do cardápio Drinks do João.
 * Sem bibliotecas extras: só o Node.js.
 *
 * Para rodar no computador:
 *   node server.js
 * Depois abra http://localhost:3000
 *
 * IMPORTANTE: troque o ADMIN_PIN antes de publicar.
 * Você pode trocar no arquivo ou pela variável de ambiente ADMIN_PIN.
 */
'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { URL } = require('url');

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '0.0.0.0';
const ROOT = __dirname;

// TROQUE ESTE PIN antes de colocar o site na internet!
// PIN de teste temporário (escolhido pelo João): 1004
// TROQUE este valor (ou a variável ADMIN_PIN) antes de publicar o site.
const ADMIN_PIN = String(process.env.ADMIN_PIN || '1004');
const DEFAULT_PIN = '1004';

const DATA_DIR = path.join(ROOT, 'data');
const ORDERS_PATH = path.join(DATA_DIR, 'orders.json');
const GEOCACHE_PATH = path.join(DATA_DIR, 'geocache.json');
const ESTOQUE_PATH = path.join(DATA_DIR, 'estoque.json');
const RUAS_PATH = path.join(ROOT, 'ruas.json');
const {
  STORE_LAT, STORE_LON, STORE_ADDRESS, FEE_BANDS, MAX_DELIVERY_KM,
  MENU, ACAI_TAMANHOS, ACAI_ACOMPANHAMENTOS
} = require('./js/config.js');

function knownEstoqueIds() {
  const ids = new Set();
  for (const t of ACAI_TAMANHOS || []) if (t && t.id) ids.add(String(t.id));
  for (const a of ACAI_ACOMPANHAMENTOS || []) if (a && a.id) ids.add(String(a.id));
  for (const m of MENU || []) if (m && m.id) ids.add(String(m.id));
  return ids;
}

function readEstoque() {
  ensureStore();
  const raw = readJsonSafe(ESTOQUE_PATH, {});
  return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
}

function writeEstoque(obj) {
  writeJsonAtomic(ESTOQUE_PATH, obj);
}

function sanitizeEstoque(input) {
  const src = (input && input.estoque && typeof input.estoque === 'object') ? input.estoque : input;
  const allowed = knownEstoqueIds();
  const out = {};
  if (!src || typeof src !== 'object' || Array.isArray(src)) return out;
  for (const [k, v] of Object.entries(src)) {
    const id = String(k).slice(0, 80);
    if (!id || (allowed.size && !allowed.has(id))) continue;
    if (v === false) out[id] = false;
    else if (v === true) out[id] = true;
  }
  return out;
}


const STATUSES = ['Recebido', 'Em preparo', 'Saiu para entrega', 'Entregue', 'Cancelado'];
const PAY_STATUSES = ['Pendente', 'Pago'];
const PAY_METHODS = ['Pix', 'Cartão na entrega', 'Dinheiro'];
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.woff2': 'font/woff2',
};

function ensureStore() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(ORDERS_PATH)) fs.writeFileSync(ORDERS_PATH, '[]\n', 'utf8');
  if (!fs.existsSync(GEOCACHE_PATH)) fs.writeFileSync(GEOCACHE_PATH, '{}\n', 'utf8');
  if (!fs.existsSync(ESTOQUE_PATH)) fs.writeFileSync(ESTOQUE_PATH, '{}\n', 'utf8');
}

function readOrders() {
  ensureStore();
  try {
    const raw = fs.readFileSync(ORDERS_PATH, 'utf8');
    const data = JSON.parse(raw);
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

function writeOrders(orders) {
  ensureStore();
  const tmp = ORDERS_PATH + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(orders, null, 2) + '\n', 'utf8');
  fs.renameSync(tmp, ORDERS_PATH);
}

function readJsonSafe(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return fallback;
  }
}

function writeJsonAtomic(file, obj) {
  ensureStore();
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(obj, null, 2) + '\n', 'utf8');
  fs.renameSync(tmp, file);
}

function normName(s) {
  return String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\w\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

let ruasIndex = null;
function getRuasIndex() {
  if (ruasIndex) return ruasIndex;
  const data = readJsonSafe(RUAS_PATH, { ruas: [] });
  const byKey = new Map();
  for (const r of data.ruas || []) {
    byKey.set(normName(r.nome), r);
  }
  ruasIndex = byKey;
  return ruasIndex;
}

function haversineKm(lat1, lon1, lat2, lon2) {
  const R = 6371;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

function taxaPorKm(km) {
  const max = Number(MAX_DELIVERY_KM);
  if (!Number.isNaN(max) && km > max) {
    return { foraDaArea: true, taxa: null };
  }
  const bands = (FEE_BANDS || []).slice().sort((a, b) => {
    const aa = a.ateKm == null ? Infinity : Number(a.ateKm);
    const bb = b.ateKm == null ? Infinity : Number(b.ateKm);
    return aa - bb;
  });
  for (const b of bands) {
    if (b.ateKm == null || km <= Number(b.ateKm)) {
      return { foraDaArea: false, taxa: Number(b.valor) };
    }
  }
  return { foraDaArea: false, taxa: bands.length ? Number(bands[bands.length - 1].valor) : null };
}

function cacheGet(key) {
  const cache = readJsonSafe(GEOCACHE_PATH, {});
  return cache[key] || null;
}
function cacheSet(key, value) {
  const cache = readJsonSafe(GEOCACHE_PATH, {});
  cache[key] = Object.assign({ at: new Date().toISOString() }, value);
  writeJsonAtomic(GEOCACHE_PATH, cache);
}

async function fetchJson(url, timeoutMs) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: { 'User-Agent': 'DrinksDoJoao-cardapio/1.0 (local menu; educational)', Accept: 'application/json' },
    });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return await res.json();
  } finally {
    clearTimeout(t);
  }
}

async function geocodeStreet(nome) {
  const key = 'geo:' + normName(nome);
  const hit = cacheGet(key);
  if (hit && hit.lat != null && hit.lon != null) return { lat: hit.lat, lon: hit.lon, fonte: 'cache' };
  const q = encodeURIComponent(nome + ', Campo Grande, Mato Grosso do Sul, Brazil');
  const url = 'https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=br&q=' + q;
  const data = await fetchJson(url, 10000);
  const first = Array.isArray(data) ? data[0] : null;
  if (!first) return null;
  const rec = { lat: Number(first.lat), lon: Number(first.lon), fonte: 'nominatim' };
  cacheSet(key, rec);
  return rec;
}

async function osrmDistance(lat1, lon1, lat2, lon2) {
  const rnd = (n) => Number(n).toFixed(5);
  const key = `osrm:${rnd(lat1)},${rnd(lon1)}:${rnd(lat2)},${rnd(lon2)}`;
  const hit = cacheGet(key);
  if (hit && hit.distanceKm != null) return { distanceKm: hit.distanceKm, metodo: 'osrm', fonte: 'cache' };
  const url =
    'https://router.project-osrm.org/route/v1/driving/' +
    `${lon1},${lat1};${lon2},${lat2}?overview=false`;
  const data = await fetchJson(url, 8000);
  const meters = data && data.routes && data.routes[0] && data.routes[0].distance;
  if (data.code !== 'Ok' || meters == null) throw new Error('OSRM sem rota');
  const distanceKm = Math.round((meters / 1000) * 10) / 10;
  cacheSet(key, { distanceKm });
  return { distanceKm, metodo: 'osrm', fonte: 'osrm' };
}

async function calcularEntrega(rua) {
  const nome = String(rua || '').trim();
  if (!nome) {
    return { error: 'Informe a rua.' };
  }
  const found = getRuasIndex().get(normName(nome));
  let lat, lon, coordFonte;
  if (found && found.lat != null && found.lon != null) {
    lat = found.lat;
    lon = found.lon;
    coordFonte = 'ruas.json';
  } else {
    try {
      const g = await geocodeStreet(nome);
      if (!g) return { error: 'Não achei as coordenadas dessa rua.' };
      lat = g.lat;
      lon = g.lon;
      coordFonte = g.fonte;
    } catch (e) {
      return { error: 'Não consegui localizar essa rua agora. Tente de novo.' };
    }
  }
  let distanceKm, metodo, rotaFonte;
  try {
    const r = await osrmDistance(STORE_LAT, STORE_LON, lat, lon);
    distanceKm = r.distanceKm;
    metodo = 'osrm';
    rotaFonte = r.fonte;
  } catch (e) {
    distanceKm = Math.round(haversineKm(STORE_LAT, STORE_LON, lat, lon) * 1.3 * 10) / 10;
    metodo = 'estimado';
    rotaFonte = 'haversine*1.3';
  }
  const fee = taxaPorKm(distanceKm);
  return {
    rua: (found && found.nome) || nome,
    distanceKm,
    taxa: fee.taxa,
    foraDaArea: fee.foraDaArea,
    metodo,
    coordFonte,
    rotaFonte,
    loja: STORE_ADDRESS,
    nota: 'Taxa estimada pela rua. O número do endereço não entra no cálculo.',
    maxKm: MAX_DELIVERY_KM,
  };
}

function newCode(orders) {
  const used = new Set(orders.map((o) => o.code));
  for (let i = 0; i < 50; i++) {
    let s = 'DJ-';
    for (let j = 0; j < 4; j++) {
      s += CODE_CHARS[crypto.randomInt(CODE_CHARS.length)];
    }
    if (!used.has(s)) return s;
  }
  // muito improvável
  return 'DJ-' + Date.now().toString(36).toUpperCase().slice(-4);
}

function sendJson(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(body),
  });
  res.end(body);
}

function readBody(req, limit = 200000) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) {
        reject(Object.assign(new Error('too large'), { code: 413 }));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(Object.assign(new Error('invalid json'), { code: 400 }));
      }
    });
    req.on('error', reject);
  });
}

function getPin(req) {
  return (
    req.headers['x-admin-pin'] ||
    (String(req.headers.authorization || '').match(/^Bearer\s+(.+)$/i) || [])[1] ||
    ''
  ).trim();
}

function pinOk(req) {
  const got = getPin(req);
  const a = Buffer.from(got);
  const b = Buffer.from(ADMIN_PIN);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function sanitizeCustomer(c) {
  c = c || {};
  const pick = (k, max) => String(c[k] || '').trim().slice(0, max);
  return {
    nome: pick('nome', 80),
    telefone: pick('telefone', 30),
    rua: pick('rua', 120),
    numero: pick('numero', 20),
    bairro: pick('bairro', 80),
    complemento: pick('complemento', 160),
  };
}

function sanitizeItems(items) {
  if (!Array.isArray(items)) return [];
  return items.slice(0, 50).map((it) => ({
    id: String(it.id || '').slice(0, 80),
    nome: String(it.nome || '').slice(0, 160),
    quantidade: Math.max(1, Math.min(99, Number(it.quantidade) || 1)),
    preco: it.preco == null || it.preco === '' ? null : Number(it.preco),
    detalhes: String(it.detalhes || '').slice(0, 300),
    consulte: Boolean(it.consulte || it.preco == null || it.preco === ''),
  }));
}

function validateOrder(body) {
  const items = sanitizeItems(body.items);
  if (!items.length) return 'Escolha pelo menos um item.';
  const customer = sanitizeCustomer(body.customer);
  if (!customer.nome) return 'Informe o nome.';
  if (!customer.telefone) return 'Informe o telefone.';
  if (!customer.rua) return 'Informe a rua.';
  if (!customer.numero) return 'Informe o número do endereço.';
  const method = String(body.paymentMethod || body.pagamento || '').trim();
  if (!PAY_METHODS.includes(method)) return 'Escolha a forma de pagamento.';
  let troco = String(body.troco || '').trim().slice(0, 30);
  if (method !== 'Dinheiro') troco = '';
  return { items, customer, method, troco };
}

function publicOrder(o) {
  return {
    code: o.code,
    createdAt: o.createdAt,
    status: o.status,
    paymentStatus: o.paymentStatus,
    paymentMethod: o.paymentMethod,
    troco: o.troco || '',
    customer: o.customer,
    items: o.items,
    subtotal: o.subtotal,
    hasConsulte: o.hasConsulte,
    entrega: o.entrega || null,
    whatsappSentAt: o.whatsappSentAt || null,
  };
}

async function handleApi(req, res, url) {
  const parts = url.pathname.replace(/\/+$/, '').split('/').filter(Boolean);

  if (req.method === 'GET' && url.pathname === '/api/health') {
    return sendJson(res, 200, { ok: true });
  }

  // GET /api/entrega?rua=...
  if (req.method === 'GET' && parts.length === 2 && parts[0] === 'api' && parts[1] === 'entrega') {
    const result = await calcularEntrega(url.searchParams.get('rua') || '');
    if (result.error) return sendJson(res, 400, result);
    return sendJson(res, 200, result);
  }

  // POST /api/orders
  if (req.method === 'POST' && parts.length === 2 && parts[0] === 'api' && parts[1] === 'orders') {
    const body = await readBody(req);
    const v = validateOrder(body);
    if (typeof v === 'string') return sendJson(res, 400, { error: v });
    const orders = readOrders();
    const code = newCode(orders);
    let subtotal = 0;
    let hasConsulte = false;
    for (const it of v.items) {
      if (it.consulte || it.preco == null || Number.isNaN(it.preco)) hasConsulte = true;
      if (it.preco != null && !Number.isNaN(it.preco)) subtotal += it.preco * it.quantidade;
    }
    let entrega = null;
    try {
      const calc = await calcularEntrega(v.customer.rua);
      if (!calc.error) entrega = calc;
    } catch (e) {
      entrega = null;
    }
    const order = {
      code,
      createdAt: new Date().toISOString(),
      status: 'Recebido',
      paymentStatus: 'Pendente',
      paymentMethod: v.method,
      troco: v.troco,
      customer: v.customer,
      items: v.items,
      subtotal: Math.round(subtotal * 100) / 100,
      hasConsulte,
      entrega,
      whatsappSentAt: null,
    };
    orders.push(order);
    writeOrders(orders);
    return sendJson(res, 201, publicOrder(order));
  }

  // GET /api/orders/:code
  if (req.method === 'GET' && parts.length === 3 && parts[0] === 'api' && parts[1] === 'orders') {
    const code = decodeURIComponent(parts[2]).toUpperCase();
    const order = readOrders().find((o) => o.code === code);
    if (!order) return sendJson(res, 404, { error: 'Pedido não encontrado.' });
    return sendJson(res, 200, publicOrder(order));
  }

  // POST /api/orders/:code/enviado
  if (req.method === 'POST' && parts.length === 4 && parts[0] === 'api' && parts[1] === 'orders' && parts[3] === 'enviado') {
    const code = decodeURIComponent(parts[2]).toUpperCase();
    const orders = readOrders();
    const order = orders.find((o) => o.code === code);
    if (!order) return sendJson(res, 404, { error: 'Pedido não encontrado.' });
    if (!order.whatsappSentAt) order.whatsappSentAt = new Date().toISOString();
    writeOrders(orders);
    return sendJson(res, 200, publicOrder(order));
  }

  // GET /api/admin/orders
  if (req.method === 'GET' && parts.length === 3 && parts[0] === 'api' && parts[1] === 'admin' && parts[2] === 'orders') {
    if (!pinOk(req)) return sendJson(res, 401, { error: 'PIN incorreto.' });
    let orders = readOrders().slice().sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
    const st = url.searchParams.get('status');
    if (st) orders = orders.filter((o) => o.status === st);
    return sendJson(res, 200, {
      orders: orders.map(publicOrder),
      mustChangePin: ADMIN_PIN === DEFAULT_PIN,
    });
  }

  // PATCH /api/admin/orders/:code
  if (req.method === 'PATCH' && parts.length === 4 && parts[0] === 'api' && parts[1] === 'admin' && parts[2] === 'orders') {
    if (!pinOk(req)) return sendJson(res, 401, { error: 'PIN incorreto.' });
    const code = decodeURIComponent(parts[3]).toUpperCase();
    const body = await readBody(req);
    const orders = readOrders();
    const order = orders.find((o) => o.code === code);
    if (!order) return sendJson(res, 404, { error: 'Pedido não encontrado.' });
    if (body.status) {
      if (!STATUSES.includes(body.status)) return sendJson(res, 400, { error: 'Status inválido.' });
      order.status = body.status;
    }
    if (body.paymentStatus) {
      if (!PAY_STATUSES.includes(body.paymentStatus)) return sendJson(res, 400, { error: 'Status de pagamento inválido.' });
      order.paymentStatus = body.paymentStatus;
    }
    order.updatedAt = new Date().toISOString();
    writeOrders(orders);
    return sendJson(res, 200, publicOrder(order));
  }

  // GET /api/estoque (público, só leitura)
  if (req.method === 'GET' && parts.length === 2 && parts[0] === 'api' && parts[1] === 'estoque') {
    return sendJson(res, 200, { estoque: readEstoque() });
  }

  // POST /api/estoque (admin, exige PIN)
  if (req.method === 'POST' && parts.length === 2 && parts[0] === 'api' && parts[1] === 'estoque') {
    if (!pinOk(req)) return sendJson(res, 401, { error: 'PIN incorreto.' });
    const body = await readBody(req);
    const estoque = sanitizeEstoque(body);
    writeEstoque(estoque);
    return sendJson(res, 200, { ok: true, estoque });
  }

  return sendJson(res, 404, { error: 'Rota não encontrada.' });
}

function isSafePath(rel) {
  const resolved = path.resolve(ROOT, rel);
  if (!resolved.startsWith(ROOT + path.sep) && resolved !== ROOT) return false;
  const blocked = path.normalize(rel).split(path.sep);
  if (blocked[0] === 'data' || blocked.includes('..')) return false;
  const base = path.basename(resolved);
  if (base === 'server.js' || base === 'package.json') return false;
  return true;
}

function serveStatic(req, res, url) {
  let rel = decodeURIComponent(url.pathname);
  if (rel === '/') rel = '/index.html';
  // pretty paths
  if (rel === '/admin') rel = '/admin.html';
  if (rel === '/acompanhar') rel = '/acompanhar.html';
  rel = rel.replace(/^\/+/, '');
  if (!isSafePath(rel)) {
    res.writeHead(403); return res.end('Forbidden');
  }
  const file = path.join(ROOT, rel);
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('Página não encontrada');
    }
    const ext = path.extname(file).toLowerCase();
    const type = MIME[ext] || 'application/octet-stream';
    const cache = ext === '.html' || ext === '.js' ? 'no-cache' : 'public, max-age=3600';
    res.writeHead(200, { 'Content-Type': type, 'Cache-Control': cache, 'Content-Length': st.size });
    fs.createReadStream(file).pipe(res);
  });
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://' + (req.headers.host || 'localhost'));
    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': 'Content-Type, X-Admin-Pin, Authorization',
        'Access-Control-Allow-Methods': 'GET,POST,PATCH,OPTIONS',
      });
      return res.end();
    }
    if (url.pathname.startsWith('/api/')) {
      return await handleApi(req, res, url);
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405); return res.end();
    }
    return serveStatic(req, res, url);
  } catch (err) {
    const code = err.code === 413 ? 413 : err.code === 400 ? 400 : 500;
    if (!res.headersSent) sendJson(res, code, { error: code === 500 ? 'Erro no servidor.' : err.message });
  }
});

ensureStore();
server.listen(PORT, HOST, () => {
  console.log('');
  console.log('  Drinks do João — cardápio no ar');
  console.log('  Abra:  http://localhost:' + PORT);
  console.log('  Admin: http://localhost:' + PORT + '/admin');
  if (ADMIN_PIN === DEFAULT_PIN) {
    console.warn('  AVISO: o PIN do admin ainda é o de teste 1004. Ele é temporário. Troque ADMIN_PIN no server.js antes de publicar.');
  }
  console.log('');
});
