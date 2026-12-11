import Socket from "../socket";

function updateName(callback: (data: { name: string }) => void): void {
  Socket.on("user_update_name", callback);
}

export default {
  in: {
    updateName,
  },
  out: {},
};
