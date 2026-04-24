const { withTransaction } = require("../../db/database");
const { createRandomToken } = require("../auth-crypto");
const { requireCheckoutConfig, requireWebhookConfig, getStripeClient } = require("../checkout-config");
const { createDigest, digestEquals } = require("../checkout-crypto");
const { mapOrderItemRow, mapOrderRow, requireMapped } = require("../mappers");
const { findProductsByIds } = require("../data/product-queries");
const {
  insertOrder,
  insertOrderItem,
  findOrderByCheckoutSessionId,
  findOrderByCheckoutSessionIdForUser,
  findOrderItemsByOrderIds,
  listOrdersForAdmin,
  listRecentOrdersByUserId,
  updateOrderCheckoutSession,
  updateOrderStatus,
  findStripeEventById,
  insertStripeEvent,
} = require("../data/order-queries");
const {
  ValidationError,
  NotFoundError,
  InternalServerError,
} = require("../errors/app-error");

function toAmountCents(value) {
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount < 0) {
    throw new ValidationError("Invalid product price.");
  }
  return Math.round(amount * 100);
}

function buildLineItemsSnapshot(requestedItems, productRows) {
  const productMap = new Map(productRows.map((row) => [Number(row.pid), row]));
  return requestedItems.map((item) => {
    const product = productMap.get(item.pid);
    if (!product) {
      throw new ValidationError(`Product #${item.pid} no longer exists.`);
    }

    const unitPriceCents = toAmountCents(product.price);
    const lineTotalCents = unitPriceCents * item.quantity;

    return {
      pid: item.pid,
      quantity: item.quantity,
      product_name: product.name,
      unit_price_cents: unitPriceCents,
      line_total_cents: lineTotalCents,
    };
  });
}

function buildDigestPayload(config, salt, items) {
  const totalAmountCents = items.reduce((sum, item) => sum + item.line_total_cents, 0);
  return {
    currency: config.currency,
    merchantEmail: config.merchantEmail,
    salt,
    totalAmountCents,
    items,
  };
}

async function hydrateOrders(orderRows) {
  const mappedOrders = orderRows.map((row) => requireMapped(row, mapOrderRow));
  const orderIds = mappedOrders.map((row) => row.order_id);
  const itemRows = await findOrderItemsByOrderIds(orderIds);
  const itemsByOrderId = new Map();

  for (const row of itemRows) {
    const mapped = requireMapped(row, mapOrderItemRow);
    const bucket = itemsByOrderId.get(mapped.order_id) || [];
    bucket.push(mapped);
    itemsByOrderId.set(mapped.order_id, bucket);
  }

  return mappedOrders.map((order) => ({
    ...order,
    items: itemsByOrderId.get(order.order_id) || [],
  }));
}

async function createCheckoutSession({ items, user }) {
  const config = requireCheckoutConfig();
  const stripe = getStripeClient();

  const requestedPids = items.map((item) => item.pid);
  const productRows = await findProductsByIds(requestedPids);
  if (productRows.length !== requestedPids.length) {
    const found = new Set(productRows.map((row) => Number(row.pid)));
    const missing = requestedPids.find((pid) => !found.has(pid));
    throw new ValidationError(`Product #${missing} no longer exists.`);
  }

  const lineItems = buildLineItemsSnapshot(items, productRows);
  const digestSalt = createRandomToken();
  const digestPayload = buildDigestPayload(config, digestSalt, lineItems);
  const digest = createDigest(config.digestSecret, digestPayload);

  const orderId = await withTransaction(async () => {
    const result = await insertOrder({
      userid: user.userid,
      userEmail: user.email,
      userDisplayName: user.display_name,
      currency: config.currency,
      merchantEmail: config.merchantEmail,
      digestSalt,
      digest,
      totalAmountCents: digestPayload.totalAmountCents,
      itemCount: lineItems.length,
    });

    const createdOrderId = result.lastID;
    for (const item of lineItems) {
      await insertOrderItem({
        orderId: createdOrderId,
        pid: item.pid,
        productName: item.product_name,
        quantity: item.quantity,
        unitPriceCents: item.unit_price_cents,
        lineTotalCents: item.line_total_cents,
      });
    }
    return createdOrderId;
  });

  try {
    const session = await stripe.checkout.sessions.create({
      mode: "payment",
      client_reference_id: String(orderId),
      customer_email: user.email,
      success_url: `${config.baseUrl}/checkout/success?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${config.baseUrl}/checkout/cancel?order_id=${orderId}`,
      metadata: {
        order_id: String(orderId),
        digest,
      },
      line_items: lineItems.map((item) => ({
        quantity: item.quantity,
        price_data: {
          currency: config.currency,
          unit_amount: item.unit_price_cents,
          product_data: {
            name: item.product_name,
            metadata: {
              pid: String(item.pid),
            },
          },
        },
      })),
    });

    await updateOrderCheckoutSession(orderId, {
      sessionId: session.id,
      paymentStatus: session.payment_status || "",
    });

    return {
      orderId,
      digest,
      checkoutUrl: session.url,
    };
  } catch (err) {
    await updateOrderStatus(orderId, {
      status: "checkout_failed",
      errorMessage: err && err.message ? String(err.message).slice(0, 400) : "Stripe checkout failed.",
    });
    throw new InternalServerError("Failed to create Stripe checkout session.");
  }
}

function deriveCustomerEmail(session) {
  const fromDetails = session?.customer_details?.email;
  if (typeof fromDetails === "string" && fromDetails.trim()) {
    return fromDetails.trim().toLowerCase();
  }
  const fromCustomer = session?.customer_email;
  return typeof fromCustomer === "string" && fromCustomer.trim()
    ? fromCustomer.trim().toLowerCase()
    : null;
}

async function finalizeOrderFromSession(orderRow, session, eventId) {
  const config = requireCheckoutConfig();
  const [order] = await hydrateOrders([orderRow]);

  if (!order.items.length) {
    throw new InternalServerError("Order items are missing.");
  }

  const payload = buildDigestPayload(config, orderRow.digest_salt, order.items.map((item) => ({
    pid: item.pid,
    quantity: item.quantity,
    unit_price_cents: Math.round(item.unit_price * 100),
    line_total_cents: Math.round(item.line_total * 100),
  })));
  const regeneratedDigest = createDigest(config.digestSecret, payload);

  if (!digestEquals(orderRow.digest, regeneratedDigest)) {
    throw new ValidationError("Order digest verification failed.");
  }

  const sessionCurrency = typeof session.currency === "string" ? session.currency.toLowerCase() : "";
  if (sessionCurrency && sessionCurrency !== order.currency) {
    throw new ValidationError("Stripe currency mismatch.");
  }

  const amountTotal = Number(session.amount_total);
  if (Number.isSafeInteger(amountTotal) && amountTotal !== Math.round(order.total_amount * 100)) {
    throw new ValidationError("Stripe amount mismatch.");
  }

  const paymentStatus = typeof session.payment_status === "string"
    ? session.payment_status
    : "";
  const paymentIntentId = typeof session.payment_intent === "string"
    ? session.payment_intent
    : null;
  const customerEmail = deriveCustomerEmail(session);
  const paymentPayload = JSON.stringify(session);

  if (paymentStatus === "paid") {
    await updateOrderStatus(order.order_id, {
      status: "paid",
      paymentStatus,
      eventId,
      paymentIntentId,
      customerEmail,
      paymentPayload,
      errorMessage: null,
      paidAt: new Date().toISOString(),
    });
    return;
  }

  await updateOrderStatus(order.order_id, {
    status: "payment_failed",
    paymentStatus,
    eventId,
    paymentIntentId,
    customerEmail,
    paymentPayload,
    errorMessage: "Stripe session completed without a paid status.",
  });
}

async function tryReconcileOrderFromStripe(orderRow) {
  if (!orderRow || orderRow.status === "paid" || !orderRow.stripe_checkout_session_id) {
    return orderRow;
  }

  const stripe = getStripeClient();
  const session = await stripe.checkout.sessions.retrieve(orderRow.stripe_checkout_session_id);
  if (!session || typeof session !== "object") {
    return orderRow;
  }

  const paymentStatus = typeof session.payment_status === "string"
    ? session.payment_status
    : "";
  const checkoutStatus = typeof session.status === "string"
    ? session.status
    : "";

  if (checkoutStatus === "complete" && paymentStatus === "paid") {
    await finalizeOrderFromSession(orderRow, session, null);
    return findOrderByCheckoutSessionId(orderRow.stripe_checkout_session_id);
  }

  if (checkoutStatus === "expired") {
    await updateOrderStatus(orderRow.order_id, {
      status: "payment_expired",
      paymentStatus,
      paymentIntentId: typeof session.payment_intent === "string" ? session.payment_intent : null,
      customerEmail: deriveCustomerEmail(session),
      paymentPayload: JSON.stringify(session),
      errorMessage: "Stripe checkout session expired before payment completed.",
    });
    return findOrderByCheckoutSessionId(orderRow.stripe_checkout_session_id);
  }

  return orderRow;
}

async function handleStripeWebhook(rawBody, signature) {
  const config = requireWebhookConfig();
  const stripe = getStripeClient();
  if (typeof signature !== "string" || !signature.trim()) {
    throw new ValidationError("Missing Stripe signature.");
  }

  let event;
  try {
    event = stripe.webhooks.constructEvent(rawBody, signature, config.stripeWebhookSecret);
  } catch (err) {
    throw new ValidationError("Invalid Stripe signature.");
  }

  const existing = await findStripeEventById(event.id);
  if (existing) {
    return { duplicate: true };
  }

  const session = event.data && event.data.object ? event.data.object : null;
  const sessionId = typeof session?.id === "string" ? session.id : null;
  const orderRow = sessionId ? await findOrderByCheckoutSessionId(sessionId) : null;

  if (event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded") {
    if (orderRow) {
      await finalizeOrderFromSession(orderRow, session, event.id);
    }
  } else if (event.type === "checkout.session.async_payment_failed") {
    if (orderRow) {
      await updateOrderStatus(orderRow.order_id, {
        status: "payment_failed",
        paymentStatus: typeof session?.payment_status === "string" ? session.payment_status : "",
        eventId: event.id,
        paymentIntentId: typeof session?.payment_intent === "string" ? session.payment_intent : null,
        customerEmail: deriveCustomerEmail(session),
        paymentPayload: JSON.stringify(session),
        errorMessage: "Stripe reported an asynchronous payment failure.",
      });
    }
  } else if (event.type === "checkout.session.expired") {
    if (orderRow) {
      await updateOrderStatus(orderRow.order_id, {
        status: "payment_expired",
        paymentStatus: typeof session?.payment_status === "string" ? session.payment_status : "",
        eventId: event.id,
        paymentIntentId: typeof session?.payment_intent === "string" ? session.payment_intent : null,
        customerEmail: deriveCustomerEmail(session),
        paymentPayload: JSON.stringify(session),
        errorMessage: "Stripe checkout session expired before payment completed.",
      });
    }
  }

  try {
    await insertStripeEvent({
      eventId: event.id,
      eventType: event.type,
      orderId: orderRow?.order_id || null,
      payload: JSON.stringify(event),
    });
  } catch (err) {
    const duplicate = await findStripeEventById(event.id);
    if (!duplicate) {
      throw err;
    }
  }

  return { received: true };
}

async function listAdminOrdersWithItems() {
  const rows = await listOrdersForAdmin();
  const refreshedRows = await Promise.all(rows.map((row) => tryReconcileOrderFromStripe(row)));
  return hydrateOrders(refreshedRows);
}

async function listRecentOrdersForUser(userid) {
  const rows = await listRecentOrdersByUserId(userid, 5);
  const refreshedRows = await Promise.all(rows.map((row) => tryReconcileOrderFromStripe(row)));
  return hydrateOrders(refreshedRows);
}

async function getCheckoutSessionStatus(sessionId, userid) {
  const row = await findOrderByCheckoutSessionIdForUser(sessionId, userid);
  if (!row) {
    throw new NotFoundError("Order not found.");
  }
  const reconciledRow = await tryReconcileOrderFromStripe(row);
  const [order] = await hydrateOrders([reconciledRow]);
  return order;
}

module.exports = {
  createCheckoutSession,
  handleStripeWebhook,
  listAdminOrdersWithItems,
  listRecentOrdersForUser,
  getCheckoutSessionStatus,
};
