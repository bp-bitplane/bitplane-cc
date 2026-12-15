import { describe, expect, it } from "vitest";
import { recentGroup } from "./recent-row";

describe("recentGroup", () => {
  const now = new Date(2026, 11, 15, 14, 30).getTime();
  const at = (day: number, hour: number, minute = 0) =>
    new Date(2026, 11, day, hour, minute).getTime();

  it("puts the last 60 minutes in This hour, even across the clock hour", () => {
    expect(recentGroup(now, now)).toBe("hour");
    expect(recentGroup(at(15, 13, 31), now)).toBe("hour");
    expect(recentGroup(at(15, 13, 30), now)).toBe("today");
  });

  it("splits the rest by local calendar day", () => {
    expect(recentGroup(at(15, 0, 0), now)).toBe("today");
    expect(recentGroup(at(14, 23, 59), now)).toBe("yesterday");
    expect(recentGroup(at(14, 0, 0), now)).toBe("yesterday");
    expect(recentGroup(at(13, 23, 59), now)).toBe("week");
    expect(recentGroup(at(9, 0, 0), now)).toBe("week");
    expect(recentGroup(at(8, 23, 59), now)).toBe("older");
  });

  it("puts a session that never replied in No reply yet", () => {
    expect(recentGroup(0, now)).toBe("none");
  });

  it("counts an hour-old reply just after midnight as yesterday's", () => {
    const early = new Date(2026, 11, 15, 0, 30).getTime();
    expect(recentGroup(at(14, 23, 0), early)).toBe("yesterday");
  });
});
