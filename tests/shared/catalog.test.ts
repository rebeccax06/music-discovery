import { describe, expect, test } from "bun:test";
import { catalog, startingQualities } from "../../shared/catalog.ts";
import { MAX_QUALITIES } from "../../shared/limits.ts";
import { isQuality, qualityGroups } from "../../shared/qualities.ts";

describe("Each library song's starting picks", () => {
  test("name one offered quality from each group, leaving room to pick more", () => {
    for (const entry of catalog) {
      expect(entry.qualities.every(isQuality)).toBe(true);
      expect(entry.qualities.length).toBeLessThan(MAX_QUALITIES);
      for (const group of qualityGroups) {
        const fromGroup = entry.qualities.filter(label => group.qualities.some(quality => quality.label === label));
        expect({ song: entry.title, group: group.name, count: fromGroup.length }).toEqual({ song: entry.title, group: group.name, count: 1 });
      }
    }
  });

  test("are handed out as a fresh copy, and as nothing for a song outside the library", () => {
    const first = startingQualities("soundcloud:296089690");
    first.push("tense mood");
    expect(startingQualities("soundcloud:296089690")).toEqual(["no vocals", "steady groove", "lo-fi texture", "calm mood"]);
    expect(startingQualities("soundcloud:1")).toEqual([]);
  });
});
