/* Estante · OpenRouter (v2.0): clave cifrada, modelos, conexión y traducción */
(function () {
  'use strict';
  const E = window.Estante;
  const DEFAULT_BASE = 'https://openrouter.ai/api/v1';
  const KEY_NAME = 'openrouter';
  const LANG = [
    ['es', 'Español'], ['en', 'Inglés'], ['fr', 'Francés'], ['de', 'Alemán'], ['it', 'Italiano'], ['pt', 'Portugués'],
    ['ca', 'Catalán'], ['gl', 'Gallego'], ['eu', 'Euskera'], ['nl', 'Neerlandés'], ['ru', 'Ruso'], ['uk', 'Ucraniano'],
    ['pl', 'Polaco'], ['sv', 'Sueco'], ['ar', 'Árabe'], ['tr', 'Turco'], ['zh', 'Chino simplificado'], ['ja', 'Japonés'],
    ['ko', 'Coreano'], ['hi', 'Hindi'], ['la', 'Latín'], ['el', 'Griego'], ['he', 'Hebreo'], ['ro', 'Rumano']
  ];
  const STYLES = [
    ['natural', 'Natural y fluido'],
    ['literary', 'Literario cuidado'],
    ['faithful', 'Fiel al original'],
    ['modern', 'Moderno y actual'],
    ['formal', 'Formal']
  ];
  let keyCache = null;        // la clave sólo vive en memoria mientras la app está abierta
  let keyAvailable = false;   // para saber si mostrar «Traducir» sin esperar a descifrar
  let models = null;          // lista de modelos (se consulta sin clave)
  let baseOverride = null;

  function native() { return !!(window.EstanteAndroid && typeof window.EstanteAndroid.secretSave === 'function'); }
  function bridge() { return window.EstanteAndroid; }
  function err(code, message, extra) {
    const e = new Error(message); e.code = code;
    if (extra) Object.keys(extra).forEach(function (k) { e[k] = extra[k]; });
    return e;
  }
  function b64(u8) { let s = ''; for (let i = 0; i < u8.length; i++) s += String.fromCharCode(u8[i]); return btoa(s); }
  function ub64(s) { const bin = atob(String(s || '')); const u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i); return u8; }

  E.OpenRouter = {
    LANG: LANG,
    STYLES: STYLES,
    get keyAvailable() { return keyAvailable; },
    base: function () { return baseOverride || DEFAULT_BASE; },
    setBase: function (u) { baseOverride = u || null; },
    langName: function (code) { const l = LANG.find(function (x) { return x[0] === code; }); return l ? l[1] : (code || 'Español'); },
    styleName: function (code) { const s = STYLES.find(function (x) { return x[0] === code; }); return s ? s[1] : 'Natural y fluido'; },

    /* ---------- clave: cifrada con Web Crypto (web) o Android Keystore (APK) ---------- */
    init: async function () {
      try {
        const b = await E.DB.kvGet('or_base', null);
        if (b) baseOverride = b;
      } catch (e) { /* nada */ }
      await this.getKey();
      return keyAvailable;
    },
    hasKey: async function () { await this.getKey(); return keyAvailable; },
    _webKey: async function (create) {
      if (!window.crypto || !crypto.subtle) throw err('crypto', 'Este navegador no permite guardar la clave cifrada (Web Crypto no disponible).');
      let handle = await E.DB.kvGet('or_key_handle', null);
      if (handle && handle.type === 'secret') return handle;
      if (!create) return null;
      handle = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
      await E.DB.kvSet('or_key_handle', handle);
      return handle;
    },
    saveKey: async function (value) {
      value = String(value || '').trim();
      if (!value) throw err('empty', 'Escribe la clave de OpenRouter.');
      if (/\s/.test(value)) throw err('bad', 'La clave no puede tener espacios.');
      if (native()) {
        let ok = false;
        try { ok = !!bridge().secretSave(KEY_NAME, value); } catch (e) { ok = false; }
        if (!ok) throw err('save', 'No se pudo guardar la clave en el almacén seguro del móvil.');
      } else {
        const key = await this._webKey(true);
        const iv = crypto.getRandomValues(new Uint8Array(12));
        const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, key, new TextEncoder().encode(value));
        await E.DB.kvSet('or_key_enc', { iv: b64(iv), ct: b64(new Uint8Array(ct)) });
      }
      keyCache = value; keyAvailable = true;
      return true;
    },
    getKey: async function () {
      if (keyCache) { keyAvailable = true; return keyCache; }
      try {
        if (native()) {
          const v = bridge().secretGet(KEY_NAME);
          keyCache = (v && String(v)) || null;
        } else {
          const rec = await E.DB.kvGet('or_key_enc', null);
          if (rec && rec.ct) {
            const handle = await this._webKey(false);
            if (handle) {
              const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: ub64(rec.iv) }, handle, ub64(rec.ct));
              keyCache = new TextDecoder().decode(pt);
            }
          }
        }
      } catch (e) { keyCache = null; }
      keyAvailable = !!keyCache;
      return keyCache;
    },
    deleteKey: async function () {
      try {
        if (native()) { if (bridge().secretDelete) bridge().secretDelete(KEY_NAME); }
        else { await E.DB.kvSet('or_key_enc', null); }
      } catch (e) { /* nada */ }
      keyCache = null; keyAvailable = false;
      return true;
    },

    /* ---------- ajustes (nunca incluyen la clave) ---------- */
    config: function () {
      const c = Object.assign({ model: '', target: 'es', style: 'natural', block: 2400, ctxPrev: 300, ctxNext: 200, retries: 2, glossary: '', freeRouter: false }, (E.S.settings && E.S.settings.openrouter) || {});
      delete c.apiKey;
      return c;
    },
    setConfig: function (patch) {
      const c = Object.assign(this.config(), patch || {});
      delete c.apiKey;
      E.S.settings.openrouter = c;
      return E.saveSettings();
    },

    /* ---------- modelos (consulta pública, sin clave) ---------- */
    listModels: async function (force) {
      if (models && !force) return models;
      let r;
      try { r = await fetch(this.base() + '/models', { credentials: 'omit' }); }
      catch (e) { throw err('network', 'No se pudo consultar la lista de modelos de OpenRouter. Comprueba la conexión.'); }
      if (!r.ok) throw err(String(r.status), 'OpenRouter respondió ' + r.status + ' al pedir los modelos.');
      const d = await r.json();
      const arr = (d && d.data) || [];
      models = arr.map(function (m) {
        const p = m.pricing || {};
        const num = function (v) { const n = parseFloat(v); return isNaN(n) ? 0 : n; };
        return {
          id: m.id, name: m.name || m.id, ctx: m.context_length || (m.top_provider && m.top_provider.context_length) || 0,
          prompt: num(p.prompt), completion: num(p.completion), free: num(p.prompt) === 0 && num(p.completion) === 0,
          created: m.created || 0
        };
      }).sort(function (a, b) { return (b.created || 0) - (a.created || 0); });
      return models;
    },
    cachedModels: function () { return models; },
    hasFreeRouter: function () { return !!(models && models.some(function (m) { return m.id === 'openrouter/free'; })); },
    modelInfo: function (id) { return (models || []).find(function (m) { return m.id === id; }) || null; },

    /* ---------- probar conexión ---------- */
    testConnection: async function () {
      const key = await this.getKey();
      if (!key) return { ok: false, code: 'no_key', message: 'No hay ninguna clave guardada. Escribe la clave y pulsa Guardar.' };
      let r;
      try { r = await fetch(this.base() + '/key', { headers: { Authorization: 'Bearer ' + key }, credentials: 'omit' }); }
      catch (e) { return { ok: false, code: 'network', message: 'No se pudo conectar con OpenRouter (sin conexión o el servidor no responde).' }; }
      if (r.status === 401) return { ok: false, code: '401', message: 'La clave no es válida (401). Revisa que la hayas copiado entera.' };
      if (r.status === 429) return { ok: false, code: '429', message: 'Límite de peticiones alcanzado (429). Espera un momento y vuelve a probar.' };
      if (!r.ok) return { ok: false, code: String(r.status), message: 'OpenRouter respondió ' + r.status + '.' };
      let info = {};
      try { const d = await r.json(); info = d.data || {}; } catch (e) { /* sin detalle */ }
      const parts = ['Conexión correcta: la clave es válida.'];
      if (info.limit != null) parts.push('Límite: ' + info.limit + ' créditos.');
      if (info.usage != null) parts.push('Uso: ' + info.usage + ' créditos.');
      if (info.label) parts.push('Etiqueta: ' + info.label + '.');
      const cfg = this.config();
      if (cfg.model && models && !models.some(function (m) { return m.id === cfg.model; })) parts.push('Aviso: el modelo «' + cfg.model + '» no aparece en la lista de modelos.');
      return { ok: true, message: parts.join(' '), info: info };
    },

    /* ---------- chat ---------- */
    chat: async function (messages, opts) {
      opts = opts || {};
      const key = await this.getKey();
      if (!key) throw err('no_key', 'No hay clave de OpenRouter guardada. Añádela en Perfil → OpenRouter.');
      const cfg = this.config();
      const model = opts.model || cfg.model;
      if (!model) throw err('no_model', 'No has elegido modelo. Elige uno en Perfil → OpenRouter.');
      const body = { model: model, messages: messages, temperature: opts.temperature == null ? 0.2 : opts.temperature };
      if (opts.maxTokens) body.max_tokens = opts.maxTokens;
      let r;
      try {
        r = await fetch(this.base() + '/chat/completions', {
          method: 'POST', credentials: 'omit',
          headers: { 'Authorization': 'Bearer ' + key, 'Content-Type': 'application/json', 'X-Title': 'Estante' },
          body: JSON.stringify(body)
        });
      } catch (e) { throw err('network', 'No se pudo conectar con OpenRouter (sin conexión o el servidor no responde).'); }
      if (r.status === 401) throw err('401', 'La clave de OpenRouter no es válida (401).');
      if (r.status === 402) throw err('402', 'OpenRouter no tiene saldo suficiente para este modelo (402).');
      if (r.status === 429) {
        let ra = parseInt(r.headers.get('retry-after') || '', 10);
        if (isNaN(ra) || ra < 0) ra = 0;
        throw err('429', 'Límite de peticiones de OpenRouter alcanzado (429).', { retryAfter: ra });
      }
      if (r.status === 404 || r.status === 400 || r.status === 503) {
        let t = '';
        try { t = await r.text(); } catch (e) { t = ''; }
        if (/not a valid model|no endpoints found|model.*(not found|does not exist)|not available/i.test(t)) throw err('model', 'El modelo «' + model + '» no está disponible ahora mismo en OpenRouter.');
        throw err(String(r.status), 'OpenRouter respondió ' + r.status + ' al traducir.');
      }
      if (!r.ok) throw err(String(r.status), 'OpenRouter respondió ' + r.status + ' al traducir.');
      let d;
      try { d = await r.json(); } catch (e) { throw err('bad', 'OpenRouter devolvió una respuesta que no se pudo leer.'); }
      if (d && d.error) throw err('api', (d.error.message || 'OpenRouter devolvió un error.'));
      const ch = d && d.choices && d.choices[0];
      const text = ch && ch.message ? ch.message.content : '';
      if (!text || !String(text).trim()) throw err('empty', 'OpenRouter devolvió una respuesta vacía.');
      return { text: String(text), usage: d.usage || null, model: d.model || model };
    },

    glossaryText: function () {
      const g = (this.config().glossary || '').trim();
      if (!g) return '';
      return '\n\nGlosario de términos (respeta estas correspondencias cuando aparezcan):\n' + g;
    },

    /* ---------- traducción breve (selección o párrafo) ---------- */
    translateText: async function (text, opts) {
      opts = opts || {};
      const cfg = this.config();
      const target = opts.target || cfg.target || 'es';
      const style = opts.style || cfg.style || 'natural';
      const sys = 'Eres un traductor literario profesional. Traduce el texto del usuario al ' + this.langName(target) + '. Estilo: ' + this.styleName(style) +
        '. Conserva el tono, los nombres propios y la puntuación. Devuelve únicamente la traducción, sin comentarios, sin comillas añadidas y sin el texto original.' + this.glossaryText();
      const user = String(text || '').trim();
      if (!user) throw err('empty', 'No hay texto que traducir.');
      const res = await this.chat([{ role: 'system', content: sys }, { role: 'user', content: user }], { maxTokens: Math.min(4000, Math.max(256, Math.ceil(user.length / 2))) });
      return res.text.trim();
    }
  };
})();
