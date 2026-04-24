const path = require("path");
const express = require("express");

const { projectRoot, publicDir } = require("./constants");
const {
  applySecurityHeaders,
  blockSensitivePaths,
} = require("./middleware/security");
const { ensureCsrfCookie } = require("./middleware/csrf");
const { errorHandler } = require("./middleware/error-handler");
const { createAppRouter } = require("./routes");
const { createStripeWebhookRouter } = require("./routes/checkout-routes");

function createApp() {
  const app = express();
  app.set("trust proxy", 1);

  app.use(applySecurityHeaders);
  app.use("/api/stripe", createStripeWebhookRouter());
  app.use(express.json({ limit: "64kb" }));
  app.use(express.urlencoded({ extended: true, limit: "64kb" }));
  app.use(ensureCsrfCookie);

  app.use("/uploads", express.static(path.join(projectRoot, "uploads")));

  app.use(blockSensitivePaths);
  app.use(createAppRouter());
  app.use(express.static(publicDir, { index: false }));
  app.use(errorHandler);

  return app;
}

module.exports = {
  createApp,
};
