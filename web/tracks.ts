import { reactive } from "vue/dist/vue.esm-bundler.js";
import { findTrack, SOUNDCLOUD_TRACK } from "../shared/catalog.ts";

/** What the app shows for a track: from the checked library, or looked up on SoundCloud. */
export type TrackInfo = { track: string; title: string; artist: string; page: string; qualities: readonly string[] };

const REMEMBERED = "sound-it-out-tracks";
const LOOKUP_MS = 10_000;
const MAX_TEXT = 200;

/**
 * Tracks outside the library, by track id: what SoundCloud said about each, or null when it found
 * nothing. Kept in the browser so a song is looked up once per device, not on every page.
 */
const known = reactive(new Map<string, TrackInfo | null>());
const looking = new Set<string>();
try {
  const saved = JSON.parse(localStorage.getItem(REMEMBERED) ?? "{}") as Record<string, TrackInfo>;
  for (const [track, info] of Object.entries(saved)) if (SOUNDCLOUD_TRACK.test(track) && valid(info)) known.set(track, info);
} catch {
  // Nothing remembered, or storage is unavailable: look each track up again.
}

function valid(info: unknown): info is TrackInfo {
  const entry = info as TrackInfo;
  return !!entry && typeof entry.title === "string" && typeof entry.artist === "string" && typeof entry.page === "string"
    && entry.page.startsWith("https://soundcloud.com/");
}

function remember(info: TrackInfo) {
  known.set(info.track, info);
  try {
    const saved = JSON.parse(localStorage.getItem(REMEMBERED) ?? "{}") as Record<string, TrackInfo>;
    saved[info.track] = info;
    localStorage.setItem(REMEMBERED, JSON.stringify(saved));
  } catch {
    // Remembering is a convenience; the track still shows.
  }
}

const text = (value: unknown) => (typeof value === "string" ? value.trim().slice(0, MAX_TEXT) : "");

/**
 * Asks SoundCloud's oEmbed endpoint about a track page or a track's API address. Returns the track
 * number its player would load, with the title and artist, or a reason it cannot be added.
 */
async function oembed(url: string): Promise<{ track: string; title: string; artist: string; artistPage: string } | string> {
  let response: Response;
  try {
    response = await fetch(`https://soundcloud.com/oembed?${new URLSearchParams({ format: "json", url })}`, {
      signal: AbortSignal.timeout(LOOKUP_MS),
    });
  } catch {
    return "Couldn’t reach SoundCloud. Try again.";
  }
  if (!response.ok) return "SoundCloud doesn’t know that link. Check it and try again.";
  let data: Record<string, unknown>;
  try {
    data = await response.json() as Record<string, unknown>;
  } catch {
    return "SoundCloud didn’t answer as expected. Try again.";
  }
  const player = typeof data.html === "string" ? data.html : "";
  const number = /api\.soundcloud\.com%2Ftracks%2F([1-9][0-9]{0,11})(?![0-9])/.exec(player)?.[1]
    ?? /api\.soundcloud\.com\/tracks\/([1-9][0-9]{0,11})(?![0-9])/.exec(player)?.[1];
  if (!number) {
    return /playlists/.test(player) ? "That’s a playlist. Paste a link to one song." : "That link isn’t a song SoundCloud can play here.";
  }
  const artist = text(data.author_name) || "SoundCloud";
  let title = text(data.title) || "Untitled";
  const suffix = ` by ${artist}`;
  if (title.endsWith(suffix) && title.length > suffix.length) title = title.slice(0, -suffix.length);
  const artistPage = text(data.author_url);
  return { track: `soundcloud:${number}`, title, artist, artistPage: artistPage.startsWith("https://soundcloud.com/") ? artistPage : "https://soundcloud.com/" };
}

async function lookUp(track: string) {
  if (looking.has(track)) return;
  looking.add(track);
  const result = await oembed(`https://api.soundcloud.com/tracks/${track.slice("soundcloud:".length)}`);
  looking.delete(track);
  if (typeof result === "string") {
    // A network failure may pass; only a definite "unknown" is final for this visit.
    if (!result.startsWith("Couldn’t reach")) known.set(track, null);
    return;
  }
  // Looked up by number, SoundCloud names the artist's page but not the song's.
  remember({ track, title: result.title, artist: result.artist, page: result.artistPage, qualities: [] });
}

/**
 * The track's details, read reactively: the library entry, what SoundCloud said, `undefined` while
 * it is being looked up, or null when there is no such track.
 */
export function trackInfo(track: string): TrackInfo | null | undefined {
  const entry = findTrack(track);
  if (entry) return entry;
  if (!SOUNDCLOUD_TRACK.test(track)) return null;
  if (known.has(track)) return known.get(track) ?? null;
  void lookUp(track);
  return undefined;
}

/** A track's name for a sentence or a label. */
export function trackName(track: string, joiner = " by ") {
  const info = trackInfo(track);
  if (info) return `${info.title}${joiner}${info.artist}`;
  return info === undefined ? "Looking up this song…" : "A song that is no longer available";
}

const PAGE_HOSTS = new Set(["soundcloud.com", "www.soundcloud.com", "m.soundcloud.com", "on.soundcloud.com"]);

/**
 * Turns a pasted SoundCloud link into a track the app can store and play. Only links on SoundCloud's
 * own hosts are sent to SoundCloud to look up. Returns the track, or a sentence saying what is wrong.
 */
export async function trackFromLink(pasted: string): Promise<TrackInfo | string> {
  let url: URL;
  try {
    url = new URL(pasted.trim());
  } catch {
    return "Paste a full link, like https://soundcloud.com/artist/song.";
  }
  if (url.protocol !== "https:" || !PAGE_HOSTS.has(url.hostname)) return "Paste a link from soundcloud.com.";
  if (url.pathname.split("/").filter(Boolean).length < (url.hostname === "on.soundcloud.com" ? 1 : 2)) {
    return "That’s a SoundCloud page, not a song. Paste a link to one song.";
  }
  if (/\/sets\//.test(url.pathname)) return "That’s a playlist. Paste a link to one song.";
  const page = `https://soundcloud.com${url.hostname === "on.soundcloud.com" ? "" : url.pathname.replace(/\/+$/, "")}`;
  const result = await oembed(url.hostname === "on.soundcloud.com" ? url.href : page);
  if (typeof result === "string") return result;
  const library = findTrack(result.track);
  if (library) return library;
  const info = { track: result.track, title: result.title, artist: result.artist, page: url.hostname === "on.soundcloud.com" ? result.artistPage : page, qualities: [] };
  remember(info);
  return info;
}
