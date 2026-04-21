(function initAuthUi(global) {
  const userNodes = Array.from(document.querySelectorAll("[data-auth-user]"));
  const guestOnlyNodes = Array.from(document.querySelectorAll("[data-auth-guest-only]"));
  const userOnlyNodes = Array.from(document.querySelectorAll("[data-auth-user-only]"));
  const adminOnlyNodes = Array.from(document.querySelectorAll("[data-auth-admin-only]"));
  const logoutNodes = Array.from(document.querySelectorAll("[data-auth-logout]"));
  const csrfNodes = Array.from(document.querySelectorAll("[data-csrf-token-input]"));

  function parseCookies() {
    const result = {};
    const raw = document.cookie || "";
    for (const pair of raw.split(";")) {
      const [rawName, ...valueParts] = pair.split("=");
      const name = rawName ? rawName.trim() : "";
      if (!name) {
        continue;
      }
      result[name] = decodeURIComponent(valueParts.join("=").trim());
    }
    return result;
  }

  function getCsrfToken() {
    const cookies = parseCookies();
    const token = cookies.fd_csrf || "";
    return /^[a-f0-9]{64}$/i.test(token) ? token : "";
  }

  function populateCsrfInputs() {
    const token = getCsrfToken();
    for (const node of csrfNodes) {
      node.value = token;
    }
    return token;
  }

  function showNodes(nodes, visible) {
    for (const node of nodes) {
      node.hidden = !visible;
    }
  }

  async function requestJson(url, options = {}) {
    const nextOptions = { ...options };
    const method = String(nextOptions.method || "GET").toUpperCase();
    const headers = { ...(nextOptions.headers || {}) };
    const csrfToken = populateCsrfInputs();

    if (["POST", "PUT", "PATCH", "DELETE"].includes(method) && csrfToken) {
      headers["X-CSRF-Token"] = csrfToken;

      if (nextOptions.body instanceof FormData) {
        if (!nextOptions.body.has("csrf_token")) {
          nextOptions.body.append("csrf_token", csrfToken);
        }
      } else if (typeof nextOptions.body === "string" && /application\/json/i.test(headers["Content-Type"] || headers["content-type"] || "")) {
        const parsed = JSON.parse(nextOptions.body);
        if (!Object.prototype.hasOwnProperty.call(parsed, "csrf_token")) {
          parsed.csrf_token = csrfToken;
        }
        nextOptions.body = JSON.stringify(parsed);
      } else if (nextOptions.body === undefined) {
        headers["Content-Type"] = "application/json";
        nextOptions.body = JSON.stringify({ csrf_token: csrfToken });
      }
    }

    nextOptions.headers = headers;

    const response = await fetch(url, nextOptions);
    let payload = null;
    try {
      payload = await response.json();
    } catch (err) {
      payload = null;
    }

    if (!response.ok) {
      throw new Error(payload && payload.error ? payload.error : "Request failed.");
    }

    return payload;
  }

  function applyAuthState(payload) {
    const authenticated = Boolean(payload && payload.authenticated);
    const user = payload && payload.user ? payload.user : null;
    const displayName = authenticated && user && user.display_name
      ? user.display_name
      : "guest";

    for (const node of userNodes) {
      node.textContent = displayName;
    }

    showNodes(guestOnlyNodes, !authenticated);
    showNodes(userOnlyNodes, authenticated);
    showNodes(adminOnlyNodes, Boolean(authenticated && user && user.is_admin));
    showNodes(logoutNodes, authenticated);
  }

  async function loadAuthState() {
    try {
      const payload = await requestJson("/api/auth/me");
      applyAuthState(payload);
      return payload;
    } catch (err) {
      applyAuthState({ authenticated: false, user: null });
      return { authenticated: false, user: null };
    }
  }

  for (const button of logoutNodes) {
    button.addEventListener("click", async () => {
      button.disabled = true;
      try {
        const payload = await requestJson("/api/auth/logout", { method: "POST" });
        window.location.href = payload.redirectTo || "/login";
      } catch (err) {
        button.disabled = false;
        window.alert(err.message);
      }
    });
  }

  global.authUi = Object.freeze({
    getCsrfToken,
    populateCsrfInputs,
    loadAuthState,
    requestJson,
  });

  populateCsrfInputs();
  loadAuthState();
})(window);
