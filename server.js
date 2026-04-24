require("dotenv").config({ quiet: true });

const { PORT } = require("./src/server/constants");
const { ensureAuthTablesAndSeedUsers } = require("./src/server/bootstrap");
const { createApp } = require("./src/server/app");
const { ensureUploadDirs } = require("./src/server/image-service");

async function start() {
  await ensureUploadDirs();
  await ensureAuthTablesAndSeedUsers();
  const app = createApp();
  app.listen(PORT, () => {
    console.log(`Server running at http://localhost:${PORT}`);
  });
}

start().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
