import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const clients = vi.hoisted(() => [] as string[]);
const unreachable = vi.hoisted(() => new Set<string>());
vi.mock("mongodb", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  MongoClient: class {
    private readonly uri: string;
    constructor(uri: string) {
      this.uri = uri;
      if (uri === "wrong") throw new Error("Invalid scheme");
      clients.push(uri);
    }
    connect = async (): Promise<void> => {
      if (unreachable.has(this.uri)) {
        throw new Error("Server selection timed out");
      }
    };
    close = async (): Promise<void> => undefined;
    db = (name: string): object => ({
      collection: () => `${this.uri}/${name}`,
    });
  },
}));

describe("connection of the admin panel", () => {
  beforeEach(() => {
    clients.length = 0;
    vi.resetModules();
    vi.stubEnv("DB_URI", "main");
    vi.stubEnv("DB_NAME", "monkeytype");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  const connect = async (
    dev: boolean,
    uri: string,
  ): Promise<typeof import("../../src/init/db")> => {
    vi.stubEnv("MODE", dev ? "dev" : "prod");
    vi.stubEnv("ADMIN_DB_URI", uri);
    const db =
      await vi.importActual<typeof import("../../src/init/db")>(
        "../../src/init/db",
      );
    await db.connect();
    expect(db.collection("users")).toBe("main/monkeytype");
    return db;
  };

  it("should use its own user", async () => {
    const db = await connect(false, "panel");
    expect(db.adminPanelCollection("a")).toBe("panel/monkeytype-admin-panel");
  });

  it("should only use the normal user in dev", async () => {
    const db = await connect(true, "");
    expect(db.adminPanelCollection("a")).toBe("main/monkeytype-admin-panel");
  });

  it("should connect later if it can't be reached at first", async () => {
    vi.useFakeTimers();
    unreachable.add("panel");
    const db = await connect(false, "panel");
    await vi.advanceTimersByTimeAsync(30_000);
    expect(() => db.adminPanelCollection("a")).toThrow("has no database");

    unreachable.clear();
    await vi.advanceTimersByTimeAsync(30_000);
    expect(db.adminPanelCollection("a")).toBe("panel/monkeytype-admin-panel");
    vi.useRealTimers();
  });

  it.each(["", "wrong"])(
    "should not stop the api if the setting is '%s'",
    async (uri) => {
      const db = await connect(false, uri);
      expect(clients).toEqual(["main"]);
      expect(() => db.adminPanelCollection("a")).toThrow("has no database");
    },
  );
});
