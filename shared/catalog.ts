/**
 * The tracks a person can choose from without a link: a small checked library. People can also add
 * any SoundCloud track by pasting its link (web/tracks.ts).
 *
 * Each identity is the track number SoundCloud's own oEmbed endpoint returned for the track's page,
 * and `resolved` is the day it last did. The server accepts any track number in this form, and a
 * player address is built only from those digits, never from text a user supplied.
 */
export type CatalogTrack = {
  track: string;
  title: string;
  artist: string;
  page: string;
  /**
   * What a listener is likely to hear, one quality from each group: vocals, rhythm, sound, and feel.
   * The picker starts with these chosen so a person has an idea where to begin; they can change any.
   * These were chosen from each artist's style, not from a full listen, and are worth correcting.
   */
  qualities: readonly string[];
  resolved: string;
};

export const catalog: readonly CatalogTrack[] = [
  { track: "soundcloud:296089690", title: "Chill Day", artist: "LAKEY INSPIRED", page: "https://soundcloud.com/lakeyinspired/chill-day", qualities: ["no vocals", "steady groove", "lo-fi texture", "calm mood"], resolved: "2026-11-22" },
  { track: "soundcloud:322500042", title: "Better Days", artist: "LAKEY INSPIRED", page: "https://soundcloud.com/lakeyinspired/better-days", qualities: ["no vocals", "steady groove", "acoustic instruments", "uplifting mood"], resolved: "2026-11-22" },
  { track: "soundcloud:437080521", title: "Blue Boi", artist: "LAKEY INSPIRED", page: "https://soundcloud.com/lakeyinspired/blue-boi", qualities: ["no vocals", "soft drums", "warm bass", "calm mood"], resolved: "2026-11-22" },
  { track: "soundcloud:333808909", title: "Warm Nights", artist: "LAKEY INSPIRED", page: "https://soundcloud.com/lakeyinspired/warm-nights", qualities: ["no vocals", "soft drums", "warm bass", "calm mood"], resolved: "2026-11-22" },
  { track: "soundcloud:323695178", title: "The Process", artist: "LAKEY INSPIRED", page: "https://soundcloud.com/lakeyinspired/the-process", qualities: ["no vocals", "steady groove", "layered synths", "uplifting mood"], resolved: "2026-11-22" },
  { track: "soundcloud:354495827", title: "Me 2 (Feat. Julian Avila)", artist: "LAKEY INSPIRED", page: "https://soundcloud.com/lakeyinspired/me-2-feat-julian-avila", qualities: ["soft vocals", "steady groove", "warm bass", "calm mood"], resolved: "2026-11-22" },
  { track: "soundcloud:681078026", title: "Arcade", artist: "LAKEY INSPIRED", page: "https://soundcloud.com/lakeyinspired/arcade", qualities: ["no vocals", "steady groove", "layered synths", "uplifting mood"], resolved: "2026-11-22" },
  { track: "soundcloud:335567654", title: "In My Dreams", artist: "LAKEY INSPIRED", page: "https://soundcloud.com/lakeyinspired/in-my-dreams", qualities: ["no vocals", "slow tempo", "layered synths", "lots of reverb"], resolved: "2026-11-22" },
  { track: "soundcloud:344935245", title: "Days Like These", artist: "LAKEY INSPIRED", page: "https://soundcloud.com/lakeyinspired/days-like-these", qualities: ["no vocals", "steady groove", "acoustic instruments", "uplifting mood"], resolved: "2026-11-22" },
  { track: "soundcloud:190269240", title: "Tobu - Candyland [NCS Release]", artist: "NCS", page: "https://soundcloud.com/nocopyrightsounds/tobu-candyland-ncs-release", qualities: ["airy vocals", "driving beat", "layered synths", "uplifting mood"], resolved: "2026-11-22" },
  { track: "soundcloud:205462171", title: "DEAF KEV - Invincible [NCS Release]", artist: "NCS", page: "https://soundcloud.com/nocopyrightsounds/deaf-kev-invincible-ncs-release", qualities: ["no vocals", "driving beat", "layered synths", "gradual build"], resolved: "2026-11-22" },
  { track: "soundcloud:294880565", title: "Unknown Brain - Superhero (feat. Chris Linton) [NCS Release]", artist: "NCS", page: "https://soundcloud.com/nocopyrightsounds/unknown-brain-superhero-feat-chris-linton-ncs-release", qualities: ["powerful vocals", "driving beat", "layered synths", "uplifting mood"], resolved: "2026-11-22" },
  { track: "soundcloud:293", title: "Flickermood", artist: "Forss", page: "https://soundcloud.com/forss/flickermood", qualities: ["no vocals", "soft drums", "lo-fi texture", "sparse arrangement"], resolved: "2026-11-22" },
  { track: "soundcloud:295", title: "Journeyman", artist: "Forss", page: "https://soundcloud.com/forss/journeyman", qualities: ["no vocals", "steady groove", "layered synths", "sparse arrangement"], resolved: "2026-11-22" },
];

const byTrack = new Map(catalog.map(entry => [entry.track, entry]));

/** How a SoundCloud track is stored: its track number, at most twelve digits, with no leading zero. */
export const SOUNDCLOUD_TRACK = /^soundcloud:[1-9][0-9]{0,11}$/;

export function findTrack(track: string) {
  return byTrack.get(track) ?? null;
}

/** The address of SoundCloud's embedded player for a catalog track, in the form its Widget API documents. */
export function playerUrl(entry: { track: string }) {
  const number = entry.track.slice("soundcloud:".length);
  const source = encodeURIComponent(`https://api.soundcloud.com/tracks/${number}`);
  return `https://w.soundcloud.com/player/?url=${source}&auto_play=true&color=%236b47cf`
    + "&buying=false&sharing=false&download=false&show_playcount=false";
}

/** The qualities a song's picker starts with, or none for a track outside the library. */
export function startingQualities(track: string): string[] {
  return [...(findTrack(track)?.qualities ?? [])];
}
