import Socket from "../socket";

export default {
  out: {
    /** joins (or creates) a fixed dev room: the user's, or agents' tests' */
    room: (roomId: "dev" | "claude" = "dev") => Socket.emit("dev_room", roomId),
  },
};
