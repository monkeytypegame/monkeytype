import { io } from "socket.io-client";

import { isDevEnvironment } from "../../utils/env";
import { installSimulatedPing } from "./simulated-ping";

const socket = io(
  window.location.hostname === "localhost"
    ? "http://localhost:3005"
    : "https://tribe.monkeytype.com",
  {
    // socket: io("http://localhost:3000", {
    autoConnect: false,
    secure: true,
    reconnectionAttempts: 0,
    reconnection: false,
  },
);

if (isDevEnvironment()) installSimulatedPing(socket);

export default socket;
