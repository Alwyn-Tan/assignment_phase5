const { PORT } = require("./constants");
const { InternalServerError } = require("./errors/app-error");

let stripeClient = null;
let stripeSecretKeyCache = null;

function normalizeBaseUrl(value) {
  const raw = String(value || "").trim();
  return raw.replace(/\/+$/, "");
}

function readCheckoutConfig() {
  return {
    baseUrl: normalizeBaseUrl(process.env.APP_BASE_URL || `http://localhost:${PORT}`),
    currency: String(process.env.STRIPE_CURRENCY || "usd").trim().toLowerCase(),
    merchantEmail: String(process.env.STRIPE_MERCHANT_EMAIL || "").trim().toLowerCase(),
    digestSecret: String(process.env.CHECKOUT_DIGEST_SECRET || "").trim(),
    stripeSecretKey: String(process.env.STRIPE_SECRET_KEY || "").trim(),
    stripeWebhookSecret: String(process.env.STRIPE_WEBHOOK_SECRET || "").trim(),
  };
}

function requireCheckoutConfig() {
  const config = readCheckoutConfig();
  if (!config.baseUrl || !/^https?:\/\//i.test(config.baseUrl)) {
    throw new InternalServerError("APP_BASE_URL is missing or invalid.");
  }
  if (!config.merchantEmail) {
    throw new InternalServerError("STRIPE_MERCHANT_EMAIL is not configured.");
  }
  if (!config.digestSecret) {
    throw new InternalServerError("CHECKOUT_DIGEST_SECRET is not configured.");
  }
  if (!config.stripeSecretKey) {
    throw new InternalServerError("STRIPE_SECRET_KEY is not configured.");
  }
  return config;
}

function requireWebhookConfig() {
  const config = requireCheckoutConfig();
  if (!config.stripeWebhookSecret) {
    throw new InternalServerError("STRIPE_WEBHOOK_SECRET is not configured.");
  }
  return config;
}

function getStripeClient() {
  const config = requireCheckoutConfig();
  if (!stripeClient || stripeSecretKeyCache !== config.stripeSecretKey) {
    const Stripe = require("stripe");
    stripeClient = new Stripe(config.stripeSecretKey);
    stripeSecretKeyCache = config.stripeSecretKey;
  }
  return stripeClient;
}

module.exports = {
  readCheckoutConfig,
  requireCheckoutConfig,
  requireWebhookConfig,
  getStripeClient,
};
