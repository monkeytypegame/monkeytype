import { io } from "socket.io-client";

import { isDevEnvironment } from "../../utils/env";
import * as packedParser from "./protocol/parser";
import { installSimulatedPing } from "./simulated-ping";

const isLocalServer = window.location.hostname === "localhost";

export const tribeServerUrl = isLocalServer
  ? "http://localhost:3005"
  : "https://tribe.monkeytype.com";

const socket = io(tribeServerUrl, {
  // socket: io("http://localhost:3000", {
  autoConnect: false,
  secure: true,
  reconnectionAttempts: 0,
  reconnection: false,
  // the live server only talks binary, a local one JSON (packedPackets in
  // its config.ts)
  ...(isLocalServer ? {} : { parser: packedParser }),
});

if (isDevEnvironment()) installSimulatedPing(socket);

export default socket;
