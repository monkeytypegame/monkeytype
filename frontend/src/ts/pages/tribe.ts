import Page from "./page";
import { init } from "../tribe/tribe";
import { getClientState, isInARoom, resetPreloader } from "../states/tribe";
import { qsr } from "../utils/dom";
import { CLIENT_STATE } from "../tribe/types";
import tribeSocket from "../tribe/tribe-socket";

export const page = new Page({
  id: "tribe",
  element: qsr(".page.pageTribe"),
  path: "/tribe",
  afterHide: async () => {
    if (!isInARoom()) {
      tribeSocket.disconnect();
      resetPreloader();
    }
  },
  afterShow: async () => {
    if (getClientState() === CLIENT_STATE.DISCONNECTED) {
      void init();
    }
  },
});
