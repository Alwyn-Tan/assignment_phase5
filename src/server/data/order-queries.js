const { all, get, run } = require("../../db/database");

const selectOrderColumns = `
  SELECT
    order_id,
    userid,
    user_email,
    user_display_name,
    currency,
    merchant_email,
    digest_salt,
    digest,
    total_amount_cents,
    item_count,
    status,
    stripe_checkout_session_id,
    stripe_payment_intent_id,
    stripe_payment_status,
    stripe_event_id,
    customer_email,
    payment_payload,
    error_message,
    created_at,
    updated_at,
    paid_at
  FROM orders
`;

const selectOrderItemColumns = `
  SELECT
    order_item_id,
    order_id,
    pid,
    product_name,
    quantity,
    unit_price_cents,
    line_total_cents,
    created_at
  FROM order_items
`;

async function insertOrder({
  userid,
  userEmail,
  userDisplayName,
  currency,
  merchantEmail,
  digestSalt,
  digest,
  totalAmountCents,
  itemCount,
}) {
  return run(
    `
      INSERT INTO orders(
        userid,
        user_email,
        user_display_name,
        currency,
        merchant_email,
        digest_salt,
        digest,
        total_amount_cents,
        item_count
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `,
    [
      userid,
      userEmail,
      userDisplayName,
      currency,
      merchantEmail,
      digestSalt,
      digest,
      totalAmountCents,
      itemCount,
    ]
  );
}

async function insertOrderItem({
  orderId,
  pid,
  productName,
  quantity,
  unitPriceCents,
  lineTotalCents,
}) {
  return run(
    `
      INSERT INTO order_items(
        order_id,
        pid,
        product_name,
        quantity,
        unit_price_cents,
        line_total_cents
      )
      VALUES (?, ?, ?, ?, ?, ?)
    `,
    [orderId, pid, productName, quantity, unitPriceCents, lineTotalCents]
  );
}

async function findOrderById(orderId) {
  return get(`${selectOrderColumns} WHERE order_id = ?`, [orderId]);
}

async function findOrderByCheckoutSessionId(sessionId) {
  return get(`${selectOrderColumns} WHERE stripe_checkout_session_id = ?`, [sessionId]);
}

async function findOrderByCheckoutSessionIdForUser(sessionId, userid) {
  return get(
    `${selectOrderColumns} WHERE stripe_checkout_session_id = ? AND userid = ?`,
    [sessionId, userid]
  );
}

async function findOrderItemsByOrderIds(orderIds) {
  if (!Array.isArray(orderIds) || !orderIds.length) {
    return [];
  }

  const placeholders = orderIds.map(() => "?").join(", ");
  return all(
    `${selectOrderItemColumns} WHERE order_id IN (${placeholders}) ORDER BY order_id DESC, order_item_id ASC`,
    orderIds
  );
}

async function listOrdersForAdmin(limit = 100) {
  return all(
    `${selectOrderColumns} ORDER BY order_id DESC LIMIT ?`,
    [limit]
  );
}

async function listRecentOrdersByUserId(userid, limit = 5) {
  return all(
    `${selectOrderColumns} WHERE userid = ? ORDER BY order_id DESC LIMIT ?`,
    [userid, limit]
  );
}

async function updateOrderCheckoutSession(orderId, { sessionId, paymentStatus }) {
  return run(
    `
      UPDATE orders
      SET stripe_checkout_session_id = ?,
          stripe_payment_status = ?,
          updated_at = CURRENT_TIMESTAMP,
          error_message = NULL
      WHERE order_id = ?
    `,
    [sessionId, paymentStatus || null, orderId]
  );
}

async function updateOrderStatus(orderId, {
  status,
  paymentStatus = null,
  eventId = null,
  paymentIntentId = null,
  customerEmail = null,
  paymentPayload = null,
  errorMessage = null,
  paidAt = null,
}) {
  return run(
    `
      UPDATE orders
      SET status = ?,
          stripe_payment_status = ?,
          stripe_event_id = ?,
          stripe_payment_intent_id = ?,
          customer_email = ?,
          payment_payload = ?,
          error_message = ?,
          paid_at = ?,
          updated_at = CURRENT_TIMESTAMP
      WHERE order_id = ?
    `,
    [
      status,
      paymentStatus,
      eventId,
      paymentIntentId,
      customerEmail,
      paymentPayload,
      errorMessage,
      paidAt,
      orderId,
    ]
  );
}

async function findStripeEventById(eventId) {
  return get(
    `
      SELECT event_id, event_type, order_id, payload, processed_at
      FROM stripe_events
      WHERE event_id = ?
    `,
    [eventId]
  );
}

async function insertStripeEvent({ eventId, eventType, orderId, payload }) {
  return run(
    `
      INSERT INTO stripe_events(event_id, event_type, order_id, payload)
      VALUES (?, ?, ?, ?)
    `,
    [eventId, eventType, orderId, payload]
  );
}

module.exports = {
  insertOrder,
  insertOrderItem,
  findOrderById,
  findOrderByCheckoutSessionId,
  findOrderByCheckoutSessionIdForUser,
  findOrderItemsByOrderIds,
  listOrdersForAdmin,
  listRecentOrdersByUserId,
  updateOrderCheckoutSession,
  updateOrderStatus,
  findStripeEventById,
  insertStripeEvent,
};
