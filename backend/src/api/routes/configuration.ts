import { configurationContract } from "@monkeytype/contracts/configuration";
import { initServer } from "@ts-rest/express";
import * as ConfigurationController from "../controllers/configuration";
import { onlyAvailableOnDev } from "../../middlewares/utility";
import { callController } from "../ts-rest-adapter";

const s = initServer();

export default s.router(configurationContract, {
  get: {
    handler: async (r) =>
      callController(ConfigurationController.getConfiguration)(r),
  },
  // For the local configure page. A normal login is enough for this, so it's not
  // available in production: the admin panel has its own endpoint.
  update: {
    middleware: [onlyAvailableOnDev()],
    handler: async (r) =>
      callController(ConfigurationController.updateConfiguration)(r),
  },
  getSchema: {
    handler: async (r) => callController(ConfigurationController.getSchema)(r),
  },
});
