/* DEVNEX - auth session helper */
(function () {
  "use strict";
  const NS = (window.Devnex = window.Devnex || {});
  const KEY = "devnex.authUser";
  const TOKEN_KEY = "devnex.authToken";
  const OWNER_KEY = "devnex.ownerId";

  function read(key) {
    try { return localStorage.getItem(key) || sessionStorage.getItem(key) || ""; } catch (_) { return ""; }
  }
  function readJSON(key) {
    try { return JSON.parse(localStorage.getItem(key) || sessionStorage.getItem(key) || "null"); } catch (_) { return null; }
  }

  function getUser() { return readJSON(KEY); }
  function getToken() { return read(TOKEN_KEY); }
  function isSignedIn() { const u = getUser(); return !!(u && (u.id || u.email) && getToken()); }

  function saveSession(data, remember) {
    const user = data && data.user ? data.user : data;
    const token = data && data.token ? data.token : "";
    try {
      const raw = JSON.stringify(user || null);
      localStorage.setItem(KEY, raw);
      localStorage.setItem(TOKEN_KEY, token || "");
      localStorage.setItem(OWNER_KEY, (user && user.id) || "");
      if (!remember) {
        sessionStorage.setItem(KEY, raw);
        sessionStorage.setItem(TOKEN_KEY, token || "");
      } else {
        sessionStorage.removeItem(KEY);
        sessionStorage.removeItem(TOKEN_KEY);
      }
    } catch (_) {}
    return user;
  }

  function clear() {
    try { localStorage.removeItem(KEY); localStorage.removeItem(TOKEN_KEY); localStorage.removeItem(OWNER_KEY); } catch (_) {}
    try { sessionStorage.removeItem(KEY); sessionStorage.removeItem(TOKEN_KEY); } catch (_) {}
  }

  function ownerId() { return (getUser() && getUser().id) || read(OWNER_KEY) || ""; }

  async function logoutRemote() {
    const token = getToken();
    clear();
    if (token && NS.api && NS.api.probe) {
      try {
        const p = await NS.api.probe(false);
        if (p.online && NS.api.base()) {
          await fetch(NS.api.base() + "/auth/logout", { method: "POST", headers: { Authorization: "Bearer " + token } });
        }
      } catch (_) {}
    }
  }

  NS.auth = { getUser, getToken, isSignedIn, saveSession, clear, ownerId, logoutRemote, KEY, TOKEN_KEY };
})();
