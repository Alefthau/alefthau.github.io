/* Estante · arranque y navegación */
(function () {
  'use strict';
  const E = window.Estante;
  E.scale = 1;

  function fit() {
    const w = window.innerWidth || 390, h = window.innerHeight || 844;
    const k = Math.min(w, 430) / 390;
    E.scale = k;
    const app = document.getElementById('app');
    const left = Math.max(0, (w - 390 * k) / 2);
    app.style.transform = 'translateX(' + left.toFixed(2) + 'px) scale(' + k.toFixed(4) + ')';
    app.style.height = Math.round(h / k) + 'px';
  }
  E.fit = fit;

  /* ---------- router ---------- */
  const Router = E.Router = {
    stack: [],
    cur: null,
    go: function (name, params, opts) {
      if (!E.Screens[name]) return;
      opts = opts || {};
      const desc = { name: name, params: params || {} };
      if (opts.replace && this.stack.length) this.stack[this.stack.length - 1] = desc; else this.stack.push(desc);
      this.render(desc);
      try { history.pushState({ est: this.stack.length }, ''); } catch (e) { /* nada */ }
    },
    back: function () {
      if (this.stack.length <= 1) { this.tab('library'); return; }
      this.stack.pop();
      this.render(this.stack[this.stack.length - 1]);
    },
    refresh: function () {
      if (this.stack.length) this.render(this.stack[this.stack.length - 1]);
    },
    tab: function (name) {
      const ok = { folders: 1, library: 1, journal: 1, notes: 1 };
      if (!ok[name]) return;
      this.stack = [{ name: name, params: {} }];
      this.render(this.stack[0]);
      try { history.pushState({ est: 1 }, ''); } catch (e) { /* nada */ }
    },
    render: function (desc) {
      const def = E.Screens[desc.name];
      if (!def) return;
      const stage = document.getElementById('stage');
      const old = this.cur;
      this.cur = null;
      if (old) {
        try { if (old.destroy) old.destroy(); } catch (e) { console.warn(e); }
        old.el.remove();
      }
      const scr = document.createElement('div');
      scr.className = 'screen';
      stage.appendChild(scr);
      let inst = {};
      try { inst = def.render(scr, desc.params || {}) || {}; } catch (err) {
        console.error(err);
        scr.innerHTML = '<div class="readerr"><div class="icwrap">' + E.ic('bookopen') + '</div><h2 class="serif">Algo ha fallado</h2><p>' + E.esc(err && err.message ? err.message : 'Error inesperado') + '</p><button class="btn btn-primary" style="margin-top:16px" onclick="Estante.Router.tab(\'library\')">Volver a la librería</button></div>';
      }
      if (this.stack.length && this.stack[this.stack.length - 1] === desc) {
        this.cur = { el: scr, destroy: inst.destroy || null, desc: desc };
      } else {
        try { if (inst.destroy) inst.destroy(); } catch (e) { /* nada */ }
        scr.remove();
      }
    }
  };

  window.addEventListener('popstate', function () {
    if (Router.stack.length > 1) Router.back();
  });

  /* ---------- botón atrás de Android (WebView de la app nativa) ----------
     La app Android despacha `estante:back` en window. Si aquí se atiende
     (hoja abierta o pantalla anterior), se llama a preventDefault() para que
     el WebView sepa que NO debe cerrar la app. En la versión web no se usa. */
  function closeSheetIfAny() {
    const scr = E.screen && E.screen();
    if (!scr) return false;
    const sheet = scr.querySelector('.sheet');
    if (!sheet) return false;
    const btn = sheet.querySelector('[data-close]');
    if (btn) btn.click();
    else { const scrim = scr.querySelector('.scrim'); if (scrim) scrim.click(); }
    return true;
  }
  function backStep() {
    if (closeSheetIfAny()) return true;
    if (Router.stack.length > 1) { Router.back(); return true; }
    return false;
  }
  window.__estanteBack = backStep;
  window.addEventListener('estante:back', function (e) {
    if (backStep() && e && e.cancelable) e.preventDefault();
  });

  /* ---------- reloj de la barra de estado ---------- */
  function tick() {
    const now = Date.now(), t = E.fmtTime(now);
    document.querySelectorAll('[data-clock]').forEach(function (n) { n.textContent = t; });
    document.querySelectorAll('[data-date]').forEach(function (n) { n.textContent = E.fmtDayMonth(now); });
    const nm = ((E.S && E.S.settings && E.S.settings.profile && E.S.settings.profile.name) || '').trim();
    document.querySelectorAll('[data-greet]').forEach(function (n) { n.textContent = E.greetLine(nm); });
  }

  /* ---------- service worker ---------- */
  function registerSW() {
    if (!('serviceWorker' in navigator)) return;
    if (!/^https?:$/.test(location.protocol)) return;
    if (isAndroidApp()) return; /* en el APK los archivos ya viven en local: el SW sólo estorbaría al actualizar */
    navigator.serviceWorker.register('sw.js').catch(function (e) { console.warn('SW', e); });
  }

  /* La app Android añade «EstanteAndroid/2.0» al user-agent del WebView */
  function isAndroidApp() { return /EstanteAndroid\//.test(navigator.userAgent || ''); }

  async function boot() {
    fit();
    window.addEventListener('resize', fit);
    window.addEventListener('orientationchange', function () { setTimeout(fit, 120); });
    try {
      const mm = window.matchMedia('(display-mode: standalone)');
      if (mm.matches || window.navigator.standalone) document.body.classList.add('standalone');
      if (mm.addEventListener) mm.addEventListener('change', function (e) { document.body.classList.toggle('standalone', e.matches); });
    } catch (e) { /* nada */ }
    if (isAndroidApp()) document.body.classList.add('standalone'); /* la barra de estado la pone Android */
    setInterval(tick, 20000);

    const bootEl = document.getElementById('boot');
    try {
      await E.loadAll();
    } catch (e) {
      console.error('DB', e);
      if (bootEl) bootEl.innerHTML = '<div class="boot-msg">No se pudo abrir el almacenamiento del navegador. Si estás en una ventana privada, prueba en una normal.</div>';
      return;
    }
    const seeded = await E.DB.kvGet('seeded', false).catch(function () { return true; });
    /* siembra inicial o, en instalaciones anteriores, cambio de las muestras cortas por las novelas completas */
    let seedChanged = false;
    try { seedChanged = await E.Seed.run(); } catch (e) { console.warn('seed', e); }
    if (!seeded || seedChanged) {
      try { await E.loadAll(); } catch (e) { /* nada */ }
    }
    /* v2.0: OpenRouter (clave cifrada y ajustes) y traducciones que quedaron a medias */
    try { if (E.OpenRouter && E.OpenRouter.init) await E.OpenRouter.init(); } catch (e) { console.warn('OpenRouter', e); }
    try { if (E.Translations && E.Translations.resumePending) E.Translations.resumePending(); } catch (e) { console.warn('Traducciones', e); }
    Router.tab('library');
    tick();
    if (bootEl) { bootEl.classList.add('gone'); setTimeout(function () { bootEl.remove(); }, 320); }
    registerSW();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
