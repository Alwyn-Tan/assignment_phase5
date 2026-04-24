const crypto = require("crypto");

function toCanonicalLine(line) {
  return [
    String(line.pid),
    String(line.quantity),
    String(line.unit_price_cents),
    String(line.line_total_cents),
  ].join(":");
}

function buildDigestMessage({
  currency,
  merchantEmail,
  salt,
  totalAmountCents,
  items,
}) {
  const parts = [
    `currency=${String(currency).toLowerCase()}`,
    `merchant_email=${String(merchantEmail).toLowerCase()}`,
    `salt=${String(salt)}`,
    `total_amount_cents=${String(totalAmountCents)}`,
    `items=${items.map(toCanonicalLine).join(",")}`,
  ];
  return parts.join("|");
}

function createDigest(secret, payload) {
  const message = buildDigestMessage(payload);
  return crypto
    .createHmac("sha256", secret)
    .update(message, "utf8")
    .digest("hex");
}

function digestEquals(expected, actual) {
  if (
    typeof expected !== "string" ||
    typeof actual !== "string" ||
    !/^[a-f0-9]{64}$/i.test(expected) ||
    !/^[a-f0-9]{64}$/i.test(actual)
  ) {
    return false;
  }

  const left = Buffer.from(expected, "hex");
  const right = Buffer.from(actual, "hex");
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}

module.exports = {
  buildDigestMessage,
  createDigest,
  digestEquals,
};
