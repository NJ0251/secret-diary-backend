import { afterAll } from "vitest";

import { sequelize } from "../../src/db/sequelize.js";

// Each test file gets its own module graph, and so its own connection pool.
afterAll(async () => {
  await sequelize.close();
});
