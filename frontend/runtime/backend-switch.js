/* THE BACKEND SWITCH (frontend/runtime/backend-switch.js), joined into the page by scripts/assemble.js after
 * config/backend.js.
 *
 * Every screen calls the backend with fetch(API.url …), API.url being the Apps Script address from Firestore config/api.
 * This wraps window.fetch once: a request to an Apps Script web app (script.google.com/macros/…) whose route is set to
 * "new" in window.SELLORA_BACKEND is sent to the new backend instead, with the same query string and the same body.
 * Anything else — every request while all routes are "apps-script", and every request to any other address — goes to
 * the original fetch untouched: same arguments, same object.
 *
 * routeKey() must name routes exactly as backend/src/core/router/route-key.ts does; a backend test reads this file
 * and checks both on the same requests. */
(function () {
  'use strict';
  /* The order Pricing-API/Code.gs doGet tests its parameters in. "x" = any value of ?x, "x:v" = ?x=v exactly. */
  var GET_ORDER = [
    'shoptest', 'propnames', 'mcfdiag', 'fuldiag', 'inv', 'ping', 'children',
    'ads:profiles', 'ads:ppcCreate', 'ads:ppcRange', 'ads:ppcStatus', 'ads:ppcFetch',
    'daily:sales', 'daily:recent', 'live:yoy', 'live:range', 'live:hist', 'live:months', 'imgs', 'parents',
    'shopify:skus', 'shopify:daily', 'shopify:orders', 'shopify:photos', 'shopify:cacheSync', 'shopify:orderIds',
    'shopSkuBuild', 'kwscout:run', 'kwscout:status', 'cache', 'cacheState', 'imgsku', 'piclinks',
    'limg:get', 'lfix:get', 'lfix:schema', 'lfix:history', 'lfix:content', 'lfix:cat', 'lfix:comp', 'lfeed:status', 'lfeed:log',
    'limg:history', 'limg:page', 'listing:audit', 'listing:keywords', 'listing:review', 'ai:ask',
    'listing:sqpAsk', 'listing:periods', 'listing:sqpGet', 'listing:basketAsk', 'listing:basketGet', 'listing:basketAll',
    'weekly:sales', 'weekly:keys', 'traffic:create', 'traffic:status', 'traffic:fetch', 'sales30:chunk', 'sales30',
    'research', 'dd', 'ba:check', 'ba:create', 'ba:poll', 'sales:cat', 'sales:chunk', 'age:create', 'age:poll',
    'lh:create', 'lh:poll', 'lh:content', 'agNow:ask', 'agNow:get', 'adState:build',
    'lh:aplusasin', 'lh:aplusdoc', 'lh:bsr', 'notify:approval', 'lh:aplus',
  ];
  /* The order doPost tests its body in (after ?creator=order, which is read from the address). */
  var POST_ORDER = [
    'mail:po', 'mail:report', 'lads:put', 'lads:drop', 'limg:patch', 'lfix:patch', 'lcreate:put', 'lfeed:send',
    'listing:review', 'ai:plan', 'ai:sales_insight', 'limg:upload', 'mcf:preview', 'mcf:create', 'mcf:status',
    'creator:report', 'shopify:fulfil',
  ];
  /* New Sellora's own POSTs named in the body; Apps Script never had them (the backend's POST_NEW). */
  var POST_NEW = ['ads:apply', 'ads:undo'];

  function pick(order, get) {
    for (var i = 0; i < order.length; i++) {
      var k = order[i], c = k.indexOf(':'), name = c < 0 ? k : k.slice(0, c), v = get(name);
      if (c < 0 ? truthy(v) : v === k.slice(c + 1)) return k;
    }
    return null;
  }
  function truthy(v) { return v !== undefined && v !== null && v !== '' && v !== false && v !== 0; }

  /* GET: query = URLSearchParams (or a plain object). POST: query + body (the parsed JSON object). */
  function routeKey(method, query, body) {
    var q = typeof query.get === 'function' ? function (n) { var v = query.get(n); return v === null ? undefined : v; }
      : function (n) { return query[n]; };
    var explicit = q('route');
    if (method === 'POST') {
      if (explicit) return explicit.indexOf('POST ') === 0 ? explicit : 'POST ' + explicit;
      if (q('creator') === 'order') return 'POST ?creator=order';
      var b = body || {};
      var inBody = function (n) { return b[n]; };
      var k = pick(POST_ORDER, inBody) || pick(POST_NEW, inBody);
      return k ? 'POST ' + k : 'POST unknown';
    }
    if (explicit) return explicit;
    var g = pick(GET_ORDER, q);
    if (g === 'cache') return 'cache=' + q('cache');
    return g || 'asin';
  }

  function targetOf(key) {
    var cfg = window.SELLORA_BACKEND || {}, routes = cfg.routes || {};
    var bare = key.indexOf('POST ') === 0 ? key.slice(5) : key;
    var t = routes[key] || routes[bare] || cfg['default'] || 'apps-script';
    return t === 'new' && cfg.newBackendUrl ? 'new' : 'apps-script';
  }

  function isAppsScript(u) {
    return /^script\.google(usercontent)?\.com$/.test(u.hostname) && /\/macros\//.test(u.pathname);
  }

  var original = window.fetch;
  if (typeof original !== 'function' || original.__selloraSwitch) return;

  function switched(input, init) {
    try {
      if (typeof input !== 'string' && !(input instanceof URL)) return original.apply(window, arguments);
      var u = new URL(String(input), window.location.href);
      if (!isAppsScript(u)) return original.apply(window, arguments);
      var method = String((init && init.method) || 'GET').toUpperCase();
      var body;
      if (method === 'POST') {
        if (!init || typeof init.body !== 'string') return original.apply(window, arguments);
        try { body = JSON.parse(init.body); } catch { return original.apply(window, arguments); }
      }
      if (targetOf(routeKey(method, u.searchParams, body)) !== 'new') return original.apply(window, arguments);
      var to = new URL(window.SELLORA_BACKEND.newBackendUrl);
      u.searchParams.forEach(function (v, k) { to.searchParams.set(k, v); });
      return original.call(window, to.toString(), init);
    } catch {
      return original.apply(window, arguments);
    }
  }
  switched.__selloraSwitch = true;
  window.fetch = switched;
  window.SELLORA_ROUTE_KEY = routeKey;   // for the console and the tests: SELLORA_ROUTE_KEY('GET', new URLSearchParams('lh=poll'))
})();
