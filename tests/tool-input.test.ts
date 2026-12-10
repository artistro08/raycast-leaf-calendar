import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  editedGuests,
  editedSpan,
  formatEventTime,
  newGuests,
  parseToolTime,
  spanForTool,
  toolRange,
} from "../src/lib/tool-input";
import { toIsoLocal } from "../src/lib/time";

const zone = process.env.TZ;

beforeEach(() => (process.env.TZ = "America/New_York"));
afterEach(() => (process.env.TZ = zone));

describe("parseToolTime", () => {
  it("reads a time without an offset as local and a date as local midnight", () => {
    expect(toIsoLocal(parseToolTime("2026-10-14T15:00:00", "start"))).toBe("2026-10-14T15:00:00-04:00");
    expect(toIsoLocal(parseToolTime(" 2026-10-14 ", "start"))).toBe("2026-10-14T00:00:00-04:00");
  });

  it("keeps a given offset", () => {
    expect(toIsoLocal(parseToolTime("2026-10-14T15:00:00Z", "start"))).toBe("2026-10-14T11:00:00-04:00");
  });

  it("refuses a day the month doesn't have instead of rolling it over", () => {
    expect(() => parseToolTime("2026-02-30", "start")).toThrow('The start "2026-02-30" isn\'t a date or time.');
    expect(() => parseToolTime("2026-04-31T09:00:00", "end")).toThrow("isn't a date or time");
    expect(toIsoLocal(parseToolTime("2028-02-29", "start"))).toBe("2028-02-29T00:00:00-05:00");
  });

  it("names the field when it can't read it", () => {
    expect(() => parseToolTime("next friday", "end")).toThrow('The end "next friday" isn\'t a date or time.');
  });
});

describe("toolRange", () => {
  const from = new Date("2026-10-14T00:00:00-04:00");
  const iso = ({ start, end }: { start: Date; end: Date }) => [toIsoLocal(start), toIsoLocal(end)];

  it("fills in the start and a number of days", () => {
    expect(iso(toolRange({}, from, 7))).toEqual(["2026-10-14T00:00:00-04:00", "2026-10-21T00:00:00-04:00"]);
  });

  it("includes the whole day of an end given as a date", () => {
    expect(iso(toolRange({ start: "2026-10-16", end: "2026-10-16" }, from, 7))).toEqual([
      "2026-10-16T00:00:00-04:00",
      "2026-10-17T00:00:00-04:00",
    ]);
  });

  it("refuses an end before the start", () => {
    expect(() => toolRange({ start: "2026-10-16T10:00:00", end: "2026-10-16T09:00:00" }, from, 7)).toThrow(
      "The end must be after the start.",
    );
  });
});

describe("spanForTool", () => {
  it("ends all-day events on their last day", () => {
    expect(spanForTool({ start: "2026-10-14", end: "2026-10-16", allDay: true })).toEqual({
      start: "2026-10-14",
      end: "2026-10-15",
    });
  });

  it("leaves timed events as they are", () => {
    const timed = { start: "2026-10-14T09:00:00-04:00", end: "2026-10-14T10:00:00-04:00", allDay: false };
    expect(spanForTool(timed)).toEqual({ start: timed.start, end: timed.end });
  });
});

describe("editedSpan", () => {
  const timed = { start: "2026-10-14T09:00:00-04:00", end: "2026-10-14T10:30:00-04:00", allDay: false };
  const allDay = { start: "2026-10-30", end: "2026-11-03", allDay: true };

  it("leaves the time alone when the edit doesn't touch it", () => {
    expect(editedSpan(timed, {})).toBeUndefined();
  });

  it("keeps the length when only the start moves", () => {
    expect(editedSpan(timed, { start: "2026-10-15T14:00:00" })).toEqual({
      start: "2026-10-15T14:00:00-04:00",
      end: "2026-10-15T15:30:00-04:00",
    });
  });

  it("keeps the number of days across a daylight saving change", () => {
    expect(editedSpan(allDay, { start: "2026-11-06" })).toEqual({ start: "2026-11-06", end: "2026-11-10" });
  });

  it("makes a timed event all-day on its own day", () => {
    expect(editedSpan(timed, { allDay: true })).toEqual({ start: "2026-10-14", end: "2026-10-15" });
  });

  it("doesn't add a day when an event ending at midnight turns all-day", () => {
    const late = { start: "2026-12-10T21:00:00-05:00", end: "2026-12-11T00:00:00-05:00", allDay: false };
    expect(editedSpan(late, { allDay: true })).toEqual({ start: "2026-12-10", end: "2026-12-11" });
    expect(editedSpan(late, { allDay: true, start: "2026-12-14" })).toEqual({ start: "2026-12-14", end: "2026-12-15" });
  });

  it("asks for times to make an all-day event timed", () => {
    expect(() => editedSpan(allDay, { allDay: false, start: "2026-10-30T09:00:00" })).toThrow(
      "Give a start and an end time",
    );
  });
});

describe("editedGuests and newGuests", () => {
  const current = ["ana@example.com", "Ben@example.com"];

  it("adds and removes without case or repeats", () => {
    expect(editedGuests(current, ["cy@example.com", "ANA@example.com"], ["ben@EXAMPLE.com"])).toEqual([
      "ana@example.com",
      "cy@example.com",
    ]);
  });

  it("says nothing changed when nothing did", () => {
    expect(editedGuests(current, ["ana@example.com"], ["nobody@example.com"])).toBeUndefined();
  });

  it("refuses a name in place of an email", () => {
    expect(() => editedGuests(current, ["Sam"])).toThrow('"Sam" isn\'t an email address.');
  });

  it("trims new guests and leaves out an empty list", () => {
    expect(newGuests([" sam@example.com ", "SAM@example.com"])).toEqual(["sam@example.com"]);
    expect(newGuests([])).toBeUndefined();
    expect(newGuests()).toBeUndefined();
  });
});

describe("formatEventTime", () => {
  const when = (start: string, end: string, allDay = false) =>
    formatEventTime({ start, end, allDay }, "en-US").replace(/\s/g, " ");

  it("shows the day with the times", () => {
    expect(when("2026-10-14T09:00:00-04:00", "2026-10-14T10:00:00-04:00")).toBe("Wed, Oct 14, 9:00 AM – 10:00 AM");
    expect(when("2026-10-14T22:00:00-04:00", "2026-10-15T01:00:00-04:00")).toBe(
      "Wed, Oct 14, 10:00 PM – Thu, Oct 15, 1:00 AM",
    );
  });

  it("shows all-day events by their days", () => {
    expect(when("2026-10-14", "2026-10-15", true)).toBe("Wed, Oct 14, all day");
    expect(when("2026-10-14", "2026-10-17", true)).toBe("Wed, Oct 14 – Fri, Oct 16, all day");
  });
});
