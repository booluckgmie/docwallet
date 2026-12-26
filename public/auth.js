/* Google sign-in in the browser (Google Identity Services token flow). No password or secret is stored here. */
(function () {
  'use strict';
  var SCOPE = 'https://www.googleapis.com/auth/drive';
  var KEY = 'docwallet-token';
  var CONNECTED = 'docwallet-connected';
  var clientId = (window.DOCWALLET_CONFIG || {}).clientId;
  /* Visitors see sample data. Only a browser that has signed in opens on Google Drive. */
  var connected = false;
  try { connected = localStorage.getItem(CONNECTED) === '1'; } catch (e) { /* storage blocked */ }
  function remember(on) {
    try { if (on) localStorage.setItem(CONNECTED, '1'); else localStorage.removeItem(CONNECTED); } catch (e) { /* storage blocked */ }
  }
  function toSample() {
    remember(false);
    store(null);
    location.reload();
  }
  var token = null, waiting = null, client = null;
  try { token = JSON.parse(sessionStorage.getItem(KEY)); } catch (e) { /* storage blocked */ }

  function store(value) {
    token = value;
    try {
      if (value) sessionStorage.setItem(KEY, JSON.stringify(value)); else sessionStorage.removeItem(KEY);
    } catch (e) { /* storage blocked */ }
  }
  function valid() { return token && token.expires > Date.now() + 60000; }

  /* The popup is only allowed from a click, so show a button and wait for it. */
  function ask() {
    if (waiting) return waiting;
    var gate = document.getElementById('gate');
    var fail = function (m) { document.getElementById('gateerr').textContent = m; };
    waiting = new Promise(function (resolve) {
      var done = function (response) {
        if (response.error) return fail(response.error_description || response.error);
        if (!google.accounts.oauth2.hasGrantedAllScopes(response, SCOPE)) return fail('Tick the Google Drive permission to continue.');
        store({ value: response.access_token, expires: Date.now() + Number(response.expires_in) * 1000 });
        remember(true);
        gate.close();
        waiting = null;
        resolve(token.value);
      };
      document.getElementById('signin').onclick = function () {
        if (!(window.google && google.accounts)) return fail('Google sign-in has not loaded. Check your connection and try again.');
        fail('');
        client = client || google.accounts.oauth2.initTokenClient({
          client_id: clientId, scope: SCOPE, callback: done,
          error_callback: function (e) { fail(e.type === 'popup_closed' ? 'The sign-in window was closed.' : 'The sign-in window could not open.'); }
        });
        client.callback = done;
        /* Let a fresh tab choose which Google account to use. */
        client.requestAccessToken(token ? {} : { prompt: 'select_account' });
      };
      document.getElementById('sample').onclick = toSample;
      gate.oncancel = function (e) { e.preventDefault(); toSample(); };
      if (!gate.open) gate.showModal();
    });
    return waiting;
  }

  window.DocWalletAuth = {
    connected: connected,
    connect: function () { ask().then(function () { location.reload(); }); },
    getToken: function () { return valid() ? Promise.resolve(token.value) : ask(); },
    dropToken: function () { store(null); },
    signOut: function () {
      /* Forget the token only. Revoking it would also end the weekly email's permission. */
      toSample();
    }
  };
})();
