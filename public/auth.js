/* Google sign-in in the browser (Google Identity Services token flow). No password or secret is stored here. */
(function () {
  'use strict';
  var SCOPE = 'https://www.googleapis.com/auth/drive';
  var KEY = 'docwallet-token';
  var CLIENT_KEY = 'docwallet-client-id';
  var config = window.DOCWALLET_CONFIG = window.DOCWALLET_CONFIG || {};
  /* A client ID set on the server wins; otherwise use the one pasted into the app on this device. */
  var local = null;
  try { local = localStorage.getItem(CLIENT_KEY); } catch (e) { /* storage blocked */ }
  if (!config.clientId && local) { config.clientId = local; config.localClient = true; }
  var clientId = config.clientId;
  function setClientId(id) {
    if (id) localStorage.setItem(CLIENT_KEY, id); else localStorage.removeItem(CLIENT_KEY);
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
      var forget = document.getElementById('forget');
      forget.hidden = !config.localClient;
      forget.onclick = function () { setClientId(''); };
      gate.oncancel = function (e) { e.preventDefault(); };
      if (!gate.open) gate.showModal();
    });
    return waiting;
  }

  window.DocWalletAuth = {
    setClientId: setClientId,
    getToken: function () { return valid() ? Promise.resolve(token.value) : ask(); },
    dropToken: function () { store(null); },
    signOut: function () {
      /* Forget the token only. Revoking it would also end the weekly email's permission. */
      store(null);
      location.reload();
    }
  };
})();
