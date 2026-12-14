/* AI Business Toolkit site kit: the assistant, menu and enquiry form on a generated site.
   Inlined into the page (no external script, so it works on any host), configured by
   window.AITK = { api, site, name }. Plain DOM, no dependencies, every text set with textContent. */
(function () {
  var C = window.AITK || {};
  if (!C.api || !C.site || window.__aitkKit) return;
  window.__aitkKit = true;
  var base = C.api.replace(/\/$/, '') + '/api/kit/' + C.site;
  var sid = (function () {
    try { var s = sessionStorage.getItem('aitk_sid'); if (!s) { s = Math.random().toString(36).slice(2) + Date.now().toString(36); sessionStorage.setItem('aitk_sid', s); } return s; }
    catch (e) { return 'anon'; }
  })();

  var css = '.aitk-btn{position:fixed;right:20px;bottom:20px;z-index:2147483000;display:flex;align-items:center;gap:8px;padding:13px 18px;border:0;border-radius:999px;background:var(--aitk-c,#0b6e4f);color:#fff;font:600 15px/1 system-ui,sans-serif;box-shadow:0 10px 30px rgba(0,0,0,.28);cursor:pointer}' +
    '.aitk-btn:hover{filter:brightness(.9)}.aitk-panel{position:fixed;right:20px;bottom:84px;z-index:2147483000;width:min(380px,calc(100vw - 32px));height:min(560px,calc(100vh - 120px));display:none;flex-direction:column;background:#fff;color:#111827;border-radius:18px;box-shadow:0 24px 60px rgba(15,23,42,.3);overflow:hidden;font:15px/1.45 system-ui,sans-serif}' +
    '.aitk-panel.open{display:flex}.aitk-head{padding:14px 16px;background:var(--aitk-c,#0b6e4f);color:#fff}.aitk-head b{display:block;font-size:16px}.aitk-head span{font-size:12.5px;opacity:.85}' +
    '.aitk-x{float:right;background:none;border:0;color:#fff;font-size:22px;line-height:1;cursor:pointer}.aitk-log{flex:1;overflow:auto;padding:14px;display:flex;flex-direction:column;gap:10px;background:#f8fafc}' +
    '.aitk-m{max-width:85%;padding:9px 12px;border-radius:14px;white-space:pre-wrap;word-wrap:break-word}.aitk-u{align-self:flex-end;background:var(--aitk-c,#0b6e4f);color:#fff;border-bottom-right-radius:4px}.aitk-a{align-self:flex-start;background:#fff;border:1px solid #e5e7eb;border-bottom-left-radius:4px}' +
    '.aitk-src{display:block;margin-top:4px;font-size:11px;color:#94a3b8}.aitk-chips{display:flex;flex-wrap:wrap;gap:6px;padding:8px 12px;border-top:1px solid #eef2f7;background:#fff}.aitk-chip{border:1px solid color-mix(in srgb,var(--aitk-c,#0b6e4f) 30%,#fff);background:color-mix(in srgb,var(--aitk-c,#0b6e4f) 9%,#fff);color:var(--aitk-c,#0b6e4f);border-radius:999px;padding:5px 10px;font-size:13px;cursor:pointer}' +
    '.aitk-in{display:flex;gap:8px;padding:10px 12px;border-top:1px solid #eef2f7;background:#fff}.aitk-in input{flex:1;border:1px solid #d1d5db;border-radius:10px;padding:9px 11px;font:inherit}.aitk-in button,.aitk-f button{border:0;border-radius:10px;background:var(--aitk-c,#0b6e4f);color:#fff;padding:0 14px;font:600 14px system-ui;cursor:pointer}' +
    '.aitk-menu{width:100%}.aitk-menu div{display:flex;justify-content:space-between;gap:10px;padding:6px 0;border-bottom:1px dashed #e5e7eb}.aitk-menu small{display:block;color:#6b7280}.aitk-menu i{font-style:normal;font-weight:600;white-space:nowrap}' +
    '.aitk-f{display:flex;flex-direction:column;gap:7px;width:100%}.aitk-f input,.aitk-f textarea{border:1px solid #d1d5db;border-radius:9px;padding:8px 10px;font:inherit}.aitk-f button{padding:9px}.aitk-hp{position:absolute;left:-9999px}';
  var st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);

  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function post(path, body) {
    return fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { d._status = r.status; return d; }); });
  }

  var btn = el('button', 'aitk-btn'); btn.type = 'button'; btn.setAttribute('aria-label', 'Chat with us');
  btn.appendChild(document.createTextNode('💬  Ask us'));
  var panel = el('div', 'aitk-panel'); panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-label', 'Chat with ' + (C.name || 'us'));
  var head = el('div', 'aitk-head'); var x = el('button', 'aitk-x', '×'); x.setAttribute('aria-label', 'Close');
  head.appendChild(x); head.appendChild(el('b', '', C.name || 'Ask us')); head.appendChild(el('span', '', 'Menu, prices, hours, location and offers'));
  var log = el('div', 'aitk-log'); log.setAttribute('aria-live', 'polite');
  var chips = el('div', 'aitk-chips');
  var form = el('form', 'aitk-in'); var inp = el('input'); inp.placeholder = 'Type your question'; inp.maxLength = 500; inp.setAttribute('aria-label', 'Your question');
  var send = el('button', '', 'Send'); send.type = 'submit'; form.appendChild(inp); form.appendChild(send);
  panel.appendChild(head); panel.appendChild(log); panel.appendChild(chips); panel.appendChild(form);
  document.body.appendChild(panel); document.body.appendChild(btn);

  var LABEL = { rules: 'instant answer', memory: 'remembered answer', ai: 'AI answer', fallback: 'basic answer' };
  function say(text, who, source) {
    var m = el('div', 'aitk-m ' + (who === 'u' ? 'aitk-u' : 'aitk-a'), text);
    if (source && LABEL[source]) m.appendChild(el('span', 'aitk-src', LABEL[source]));
    log.appendChild(m); log.scrollTop = log.scrollHeight; return m;
  }
  function showMenu() {
    fetch(base + '/menu').then(function (r) { return r.json(); }).then(function (d) {
      if (!d.offerings || !d.offerings.length) return;
      var box = el('div', 'aitk-m aitk-a aitk-menu');
      d.offerings.slice(0, 30).forEach(function (o) {
        var row = el('div'); var left = el('span', '', o.name); if (o.description) left.appendChild(el('small', '', o.description.length > 90 ? o.description.slice(0, 88).replace(/\s+\S*$/, '') + '…' : o.description));
        row.appendChild(left); row.appendChild(el('i', '', o.price || '')); box.appendChild(row);
      });
      log.appendChild(box); log.scrollTop = log.scrollHeight;
    }).catch(function () {});
  }
  function leadForm(prefill) {
    var f = el('form', 'aitk-m aitk-a aitk-f');
    f.appendChild(el('b', '', 'Leave your details and we will call you back'));
    var n = el('input'); n.placeholder = 'Your name'; n.maxLength = 100;
    var c = el('input'); c.placeholder = 'Phone or email'; c.required = true; c.maxLength = 120;
    var t = el('textarea'); t.placeholder = 'What do you need?'; t.rows = 2; t.maxLength = 1500; t.value = prefill || '';
    var hp = el('input', 'aitk-hp'); hp.tabIndex = -1; hp.autocomplete = 'off'; hp.name = 'website';
    var b = el('button', '', 'Send'); b.type = 'submit';
    [n, c, t, hp, b].forEach(function (e) { f.appendChild(e); });
    f.onsubmit = function (e) {
      e.preventDefault(); b.disabled = true;
      post('/enquiry', { name: n.value, contact: c.value, message: t.value, website: hp.value, via: 'assistant' }).then(function (d) {
        f.remove(); say(d.message || (d._status < 300 ? 'Thanks! We will get back to you soon.' : 'Sorry, that did not send. Please call us.'), 'a');
      }).catch(function () { b.disabled = false; });
    };
    log.appendChild(f); log.scrollTop = log.scrollHeight; n.focus();
  }
  var lastQ = '';
  function ask(q) {
    q = (q || '').trim(); if (!q) return;
    lastQ = q; say(q, 'u'); var wait = say('…', 'a'); send.disabled = true;
    post('/ask', { message: q, sessionId: sid }).then(function (d) {
      wait.remove();
      say(d.answer || d.message || 'Sorry, something went wrong.', 'a', d.source);
      if (d.showMenu) showMenu();
      if (d.suggestEnquiry) leadForm(lastQ);
    }).catch(function () { wait.textContent = 'The assistant is offline right now. Please use the contact form on this page.'; })
      .then(function () { send.disabled = false; inp.focus(); });
  }
  [['Menu & prices', 'Show me the menu with prices'], ['Opening hours', 'What are your opening hours?'], ['Location', 'Where are you located?'], ['Offers', 'Any offers right now?']]
    .forEach(function (c) { var b = el('button', 'aitk-chip', c[0]); b.type = 'button'; b.onclick = function () { ask(c[1]); }; chips.appendChild(b); });
  var lb = el('button', 'aitk-chip', 'Call me back'); lb.type = 'button'; lb.onclick = function () { leadForm(''); }; chips.appendChild(lb);

  var greeted = false;
  function toggle(open) {
    panel.classList.toggle('open', open); btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (open && !greeted) { greeted = true; say('Hi! Ask me about ' + (C.name || 'us') + ': the menu and prices, opening hours, location or offers.', 'a'); }
    if (open) inp.focus();
  }
  btn.onclick = function () { toggle(!panel.classList.contains('open')); };
  x.onclick = function () { toggle(false); btn.focus(); };
  form.onsubmit = function (e) { e.preventDefault(); var q = inp.value; inp.value = ''; ask(q); };
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && panel.classList.contains('open')) toggle(false); });
  if (C.assistant === false) { btn.style.display = 'none'; }

  // The generated contact form becomes real: enquiries reach the owner's dashboard.
  document.addEventListener('submit', function (e) {
    var f = e.target;
    if (!f || !f.matches || !f.matches('.contact-form')) return;
    e.preventDefault(); e.stopImmediatePropagation();
    var name = f.querySelector('input[type=text]'), mail = f.querySelector('input[type=email],input[type=tel]'), msg = f.querySelector('textarea');
    var b = f.querySelector('button'); if (b) b.disabled = true;
    post('/enquiry', { name: name && name.value, contact: mail && mail.value, message: msg && msg.value, via: 'form' }).then(function (d) {
      var done = el('p', '', d.message || (d._status < 300 ? 'Thanks! We will get back to you soon.' : 'Sorry, that did not send. Please call us.'));
      done.style.cssText = 'padding:14px;border-radius:10px;background:#ecfdf5;color:#065f46;font-weight:600';
      if (d._status < 300) f.replaceWith(done); else { f.appendChild(done); if (b) b.disabled = false; }
    }).catch(function () { if (b) b.disabled = false; });
  }, true);
})();
