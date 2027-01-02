import { describe, expect, it } from "vitest";
import { Context } from "../../src/middlewares/context";
import { hidePrivateData } from "../../src/utils/private-data";

const as = (level: string): Context =>
  ({ admin: { level } }) as unknown as Context;

describe("hidePrivateData", () => {
  it.each([
    ["to a@b.co.", "to [hidden]."],
    ["mailto:a.b+c@d.example.com", "mailto:[hidden]"],
    ["/users?email=a%40b.co&x=1", "/users?email=[hidden]&x=1"],
    ["<A@B.CO>", "<[hidden]>"],
    ["from 203.0.113.9:443", "from [hidden]:443"],
    ["from 2001:db8::1", "from [hidden]"],
    ["ip:2001:db8::1", "ip:[hidden]"],
    ["2001:db8::1: spam", "[hidden]: spam"],
    ["client_ip:::1", "client_ip:[hidden]"],
    ["2001:db8:1:2:3:4:192.0.2.1", "[hidden]"],
    ["ip:::ffff:1.2.3.4, ok", "ip:[hidden], ok"],
    ["10:30:15: 1.2.3.4:80", "10:30:15: [hidden]:80"],
    ["at 10:30:15, v1.2.3", "at 10:30:15, v1.2.3"],
  ])("should hide what identifies a person in %s", (text, expected) => {
    expect(hidePrivateData(as("admin"), { text })).toEqual({ text: expected });
    expect(hidePrivateData(as("owner"), { text })).toEqual({ text });
  });

  it("should handle long texts quickly", () => {
    const start = performance.now();
    for (const part of ["a", "%40", "a@", "1.", "f:", "x:", "::", "a%40b."]) {
      hidePrivateData(as("admin"), part.repeat(20_000));
    }
    expect(performance.now() - start).toBeLessThan(1000);
  });
});
