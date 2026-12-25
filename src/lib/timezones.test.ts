import { describe, expect, it } from "vitest";
import {
  TIMEZONE_OPTIONS,
  TIMEZONE_VALUES,
  isValidTimeZone,
  isSupportedTimeZone,
  timezoneOptionGroups,
} from "./timezones";

describe("timezone options", () => {
  it("keeps India first and covers every major region", () => {
    expect(TIMEZONE_OPTIONS[0]).toMatchObject({ value: "Asia/Kolkata" });
    expect(TIMEZONE_OPTIONS.length).toBeGreaterThanOrEqual(40);
    expect(new Set(TIMEZONE_VALUES).size).toBe(TIMEZONE_VALUES.length);
    for (const zone of [
      "Asia/Kolkata",
      "Asia/Tokyo",
      "Asia/Seoul",
      "Asia/Hong_Kong",
      "Asia/Bangkok",
      "Asia/Jakarta",
      "Asia/Karachi",
      "Asia/Dhaka",
      "Asia/Kathmandu",
      "Asia/Colombo",
      "Asia/Dubai",
      "Europe/London",
      "Africa/Cairo",
      "Africa/Lagos",
      "Africa/Johannesburg",
      "Africa/Nairobi",
      "America/Toronto",
      "America/Vancouver",
      "America/Chicago",
      "America/Denver",
      "America/Mexico_City",
      "America/Sao_Paulo",
      "America/Buenos_Aires",
      "Australia/Sydney",
      "Australia/Brisbane",
      "Australia/Perth",
      "Pacific/Auckland",
    ]) {
      expect(TIMEZONE_VALUES).toContain(zone);
    }
  });

  it("contains only valid IANA zones and groups them for selects", () => {
    for (const zone of TIMEZONE_VALUES) {
      expect(isValidTimeZone(zone), zone).toBe(true);
    }
    const groups = timezoneOptionGroups();
    expect(groups.length).toBeGreaterThan(5);
    expect(groups.flatMap((group) => group.options).map((option) => option.value)).toEqual(
      TIMEZONE_VALUES,
    );
    expect(timezoneOptionGroups([{ value: "Asia/Kolkata", label: "India" }])).toEqual(groups);
    expect(timezoneOptionGroups([{ value: "Pacific/Chatham", label: "Chatham (detected)" }])).toEqual(
      [...groups, { group: "Detected", options: [{ value: "Pacific/Chatham", label: "Chatham (detected)" }] }],
    );
  });

  it("accepts curated zones and any stored valid IANA zone", () => {
    expect(isSupportedTimeZone("Asia/Kolkata")).toBe(true);
    expect(isSupportedTimeZone("Europe/Stockholm")).toBe(true);
    expect(isSupportedTimeZone("Pacific/Chatham")).toBe(true);
    expect(isSupportedTimeZone("Not/AZone")).toBe(false);
    expect(isSupportedTimeZone("")).toBe(false);
  });
});
