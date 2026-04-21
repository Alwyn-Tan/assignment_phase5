const { csrfCookieName } = require("../constants");
const { createRandomToken } = require("../auth-crypto");
const { ValidationError } = require("../errors/app-error");

function parseCookieHeader(cookieHeader) {
  const result = {};
  if (typeof cookieHeader !== "string" || !cookieHeader.trim()) {
    return result;
  }

  for (const pair of cookieHeader.split(";")) {
    const [rawName, ...rawValueParts] = pair.split("=");
    const name = rawName ? rawName.trim() : "";
    const value = rawValueParts.join("=").trim();
    if (!name) {
      continue;
    }
    result[name] = decodeURIComponent(value);
  }

  return result;
}

function shouldUseSecureCookies(req) {
  return (
    process.env.NODE_ENV === "production" ||
    req.secure ||
    req.headers["x-forwarded-proto"] === "https"
  );
}

function setCsrfCookie(req, res, token) {
  res.cookie(csrfCookieName, token, {
    httpOnly: false,
    sameSite: "lax",
    secure: shouldUseSecureCookies(req),
    path: "/",
  });
}

function ensureCsrfCookie(req, res, next) {
  const cookies = parseCookieHeader(req.headers.cookie);
  const cookieToken = cookies[csrfCookieName];

  if (cookieToken && /^[a-f0-9]{64}$/i.test(cookieToken)) {
    req.csrfToken = cookieToken;
    next();
    return;
  }

  const csrfToken = createRandomToken();
  req.csrfToken = csrfToken;
  setCsrfCookie(req, res, csrfToken);
  next();
}

function readRequestCsrfToken(req) {
  const headerToken = typeof req.headers["x-csrf-token"] === "string"
    ? req.headers["x-csrf-token"].trim()
    : "";
  if (headerToken) {
    return headerToken;
  }

  if (req.body && typeof req.body === "object" && !Array.isArray(req.body)) {
    const bodyToken = typeof req.body.csrf_token === "string" ? req.body.csrf_token.trim() : "";
    if (bodyToken) {
      return bodyToken;
    }
  }

  return "";
}

function requireCsrf(req, res, next) {
  const cookieToken = req.csrfToken;
  const requestToken = readRequestCsrfToken(req);

  if (
    !cookieToken ||
    !/^[a-f0-9]{64}$/i.test(cookieToken) ||
    !requestToken ||
    !/^[a-f0-9]{64}$/i.test(requestToken) ||
    requestToken !== cookieToken
  ) {
    next(new ValidationError("Invalid CSRF token."));
    return;
  }

  if (req.body && typeof req.body === "object" && !Array.isArray(req.body)) {
    delete req.body.csrf_token;
  }

  next();
}

module.exports = {
  ensureCsrfCookie,
  requireCsrf,
};
