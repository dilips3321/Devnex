/* DEVNEX - login/register */
(function () {
  "use strict";
  const NS = (window.Devnex = window.Devnex || {});
  const { qs } = NS.dom;

  function setMsg(text, type) {
    const el = qs("#auth-msg");
    if (!el) return;
    el.textContent = text || "";
    el.className = "auth-msg" + (type ? " " + type : "");
  }

  function setBusy(form, busy) {
    const btn = form ? form.querySelector('button[type="submit"]') : null;
    if (btn) {
      btn.disabled = !!busy;
      btn.textContent = busy ? "Please wait..." : (form.id === "register-form" ? "Create account" : "Sign in");
    }
  }

  function redirectAfterAuth() {
    const params = new URLSearchParams(window.location.search);
    const next = params.get("next");
    let target = (NS.dom && NS.dom.basePath ? NS.dom.basePath() + "pages/dashboard.html" : "../pages/dashboard.html");
    if (next) {
      if (next.startsWith("/")) target = next;
      else if (next.startsWith("pages/") || next.startsWith("../") || next.startsWith("./")) target = next;
      else if (/^https?:/i.test(next)) { try { const u=new URL(next); if (u.origin===window.location.origin) target=u.pathname+u.search+u.hash; } catch(_){} }
    }
    window.location.href = target;
  }

  async function post(path, body) {
    if (!NS.api) throw new Error("API client not loaded.");
    const probe = await NS.api.probe(true);
    if (!probe.online) {
      throw new Error("Backend is offline. Start the Spring Boot server on port 8090 to sign in or register.");
    }
    if (path === "/auth/register") return NS.api.authRegister(body);
    if (path === "/auth/login") return NS.api.authLogin(body);
    return NS.api.post(path, body);
  }

  function syncProfile(user) {
    try {
      // store.js scopes profile per signed-in user (devnex.user_<id>.profile)
      const scoped = "devnex." + ((user && user.id) ? ("user_" + user.id + ".") : "") + "profile";
      const raw = localStorage.getItem(scoped);
      const profile = raw ? JSON.parse(raw) : {};
      if (user && user.name) profile.name = user.name;
      if (user && user.email) profile.email = user.email;
      if (user && user.email && !profile.handle) profile.handle = "@" + String(user.email).split("@")[0];
      localStorage.setItem(scoped, JSON.stringify(profile));
      // remove legacy unscoped profile to avoid leaking details between users
      localStorage.removeItem("devnex.profile");
    } catch (_) {}
  }

  async function handleLogin(e) {
    e.preventDefault();
    const form = e.currentTarget;
    const email = (qs("#login-email").value || "").trim();
    const password = qs("#login-password").value || "";
    const remember = !!(qs("#login-remember") && qs("#login-remember").checked);
    if (!email || !password) { setMsg("Email and password are required.", "error"); return; }
    setBusy(form, true);
    setMsg("Signing in...", "");
    try {
      const data = await post("/auth/login", { email, password });
      const user = data.user || data;
      NS.auth.saveSession(data, remember);
      syncProfile(user);
      setMsg("Signed in. Redirecting...", "success");
      setTimeout(redirectAfterAuth, 400);
    } catch (err) {
      setMsg(err.message || "Could not sign in.", "error");
    } finally {
      setBusy(form, false);
    }
  }

  async function handleRegister(e) {
    e.preventDefault();
    const form = e.currentTarget;
    const name = (qs("#register-name").value || "").trim();
    const email = (qs("#register-email").value || "").trim();
    const password = qs("#register-password").value || "";
    const confirm = qs("#register-confirm").value || "";
    if (!name || !email || !password) { setMsg("All fields are required.", "error"); return; }
    if (password.length < 6) { setMsg("Password must be at least 6 characters.", "error"); return; }
    if (password !== confirm) { setMsg("Passwords do not match.", "error"); return; }
    setBusy(form, true);
    setMsg("Creating account...", "");
    try {
      const data = await post("/auth/register", { name, email, password });
      const user = data.user || data;
      NS.auth.saveSession(data, true);
      syncProfile(user);
      setMsg("Account created. Redirecting...", "success");
      setTimeout(redirectAfterAuth, 500);
    } catch (err) {
      setMsg(err.message || "Could not create account.", "error");
    } finally {
      setBusy(form, false);
    }
  }

  function wire() {
    const login = qs("#login-form");
    const register = qs("#register-form");
    if (login) login.addEventListener("submit", handleLogin);
    if (register) register.addEventListener("submit", handleRegister);

    // if already signed in, nudge to dashboard
    const user = NS.auth.getUser();
    if (user && (login || register)) {
      setMsg("You are already signed in as " + (user.name || user.email) + ". You can continue to the dashboard.", "success");
    }
  }



  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", wire);
  else wire();
})();
