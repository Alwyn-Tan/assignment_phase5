const fs = require("fs/promises");
const path = require("path");

const { exec, get, run } = require("../db/database");
const { hashPassword } = require("./auth-crypto");

const schemaFilePath = path.resolve(__dirname, "../../db/schema.sql");

const defaultUsers = [
  {
    email: "admin@futuredrinks.test",
    password: "Admin123!",
    displayName: "Admin User",
    isAdmin: 1,
  },
  {
    email: "user@futuredrinks.test",
    password: "User12345!",
    displayName: "Normal User",
    isAdmin: 0,
  },
];

async function ensureAuthTablesAndSeedUsers() {
  const schemaSql = await fs.readFile(schemaFilePath, "utf8");
  await exec(schemaSql);

  const row = await get("SELECT COUNT(*) AS count FROM users", []);
  const count = Number(row?.count) || 0;
  if (count > 0) {
    await run("DELETE FROM sessions WHERE expires_at <= ?", [Date.now()]);
    return;
  }

  for (const user of defaultUsers) {
    const passwordHash = await hashPassword(user.password);
    await run(
      `
        INSERT INTO users(email, password, display_name, is_admin)
        VALUES (?, ?, ?, ?)
      `,
      [user.email, passwordHash, user.displayName, user.isAdmin]
    );
  }
}

module.exports = {
  ensureAuthTablesAndSeedUsers,
};
