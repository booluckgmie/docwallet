/*
 * Google sign-in. With GOOGLE_CLIENT_SECRET on the server (persistent), the browser stays connected
 * through an encrypted cookie. Without it, the Google popup gives a token that lasts about an hour.
 */
(function () {
  'use strict';
  var SCOPE = 'https://www.googleapis.com/auth/drive';
  var KEY = 'docwallet-token';
  var CONNECTED = 'docwallet-connected';
  var config = window.DOCWALLET_CONFIG || {};
  var clientId = config.clientId;
  var persistent = !!config.persistent;
  var token = null, waiting = null, renewing = null, client = null, notice = '';

  function read(name) { try { return localStorage.getItem(name); } catch (e) { return null; } }
  function write(name, value) {
    try { if (value) localStorage.setItem(name, value); else localStorage.removeItem(name); } catch (e) { /* storage blocked */ }
  }
  /* Back from Google's sign-in page. */
  var params = new URLSearchParams(location.search);
  var result = params.get('signin');
  if (result) {
    if (result === 'ok') write(CONNECTED, '1');
    else {
      var why = (params.get('why') || '').replace(/[^a-z_]/gi, '');
      var help = {
        invalid_client: 'The client secret on the server does not match the client ID.',
        drive_not_allowed: 'Google Drive access was not allowed. Connect again and tick the Drive box.',
        no_state_cookie: 'The browser did not keep the sign-in cookie. Allow cookies for this site and connect again.',
        access_denied: 'Access was cancelled on the Google page.'
      }[why] || 'Connect again.';
      notice = help + ' (code: ' + (why || 'unknown') + ')';
    }
    history.replaceState(null, '', location.pathname);
  }
  /* Visitors see sample data. Only a browser that has signed in opens on Google Drive. */
  var connected = read(CONNECTED) === '1';
  /* Kept so that a refresh or a new tab stays connected while the token is valid. */
  try { token = JSON.parse(read(KEY)); } catch (e) { /* damaged */ }

  function store(value) {
    token = value;
    write(KEY, value && JSON.stringify(value));
  }
  function keep(response) {
    store({ value: response.access_token, expires: Date.now() + Number(response.expires_in) * 1000 });
    return token.value;
  }
  function valid() { return token && token.expires > Date.now() + 60000; }
  function login() { location.href = '/api/auth/login'; }
  function toSample() {
    write(CONNECTED, '');
    store(null);
    var done = function () { location.reload(); };
    if (persistent) fetch('/api/auth/logout', { method: 'POST' }).then(done, done); else done();
  }

  /* Shown when a click is needed: the popup is only allowed from one. */
  function ask() {
    if (waiting) return waiting;
    var gate = document.getElementById('gate');
    var fail = function (m) { document.getElementById('gateerr').textContent = m; };
    waiting = new Promise(function (resolve) {
      var done = function (response) {
        if (response.error) return fail(response.error_description || response.error);
        if (!google.accounts.oauth2.hasGrantedAllScopes(response, SCOPE)) return fail('Tick the Google Drive permission to continue.');
        keep(response);
        write(CONNECTED, '1');
        gate.close();
        waiting = null;
        resolve(token.value);
      };
      document.getElementById('signin').onclick = function () {
        if (persistent) return login();
        if (!(window.google && google.accounts)) return fail('Google sign-in has not loaded. Check your connection and try again.');
        fail('');
        client = client || google.accounts.oauth2.initTokenClient({
          client_id: clientId, scope: SCOPE, callback: done,
          error_callback: function (e) { fail(e.type === 'popup_closed' ? 'The sign-in window was closed.' : 'The sign-in window could not open.'); }
        });
        client.callback = done;
        /* Let a first sign-in choose which Google account to use. */
        client.requestAccessToken(connected ? {} : { prompt: 'select_account' });
      };
      document.getElementById('sample').onclick = toSample;
      gate.oncancel = function (e) { e.preventDefault(); toSample(); };
      if (!gate.open) gate.showModal();
    });
    return waiting;
  }

  function renew() {
    renewing = renewing || fetch('/api/auth/token', { method: 'POST' }).then(function (res) {
      if (res.status === 401) return ask();
      if (!res.ok) throw new Error('Could not reach Google sign-in. Try again.');
      return res.json().then(keep);
    }).finally(function () { renewing = null; });
    return renewing;
  }

  window.DocWalletAuth = {
    connected: connected,
    notice: notice,
    connect: function () { if (persistent) login(); else ask().then(function () { location.reload(); }); },
    getToken: function () {
      if (valid()) return Promise.resolve(token.value);
      return persistent ? renew() : ask();
    },
    dropToken: function () { store(null); },
    /* Forgets this browser only. Revoking Google's permission would also end the weekly email. */
    signOut: toSample
  };
})();
