# Changelog

## 1.7.2 – 2026-12-21
- **Videos no longer wait for the removed ad.** With SABR streaming, YouTube's server holds the video back for as long as the ad would have run. `content/page.js` now detects that stall (player buffering with nothing loaded for 1 s) and reloads the video with an extra `params` value in the player request, like uBlock Origin's quick fix (`oAEBogYBLg`, falling back to `eAFgAQ`). In tests, videos with ads started after about 4 s instead of about 15 s.

## 1.7.1 – 2026-12-21
- **Videos start right away again.** Without ads, YouTube holds the video back with a 17-second timer. `content/page.js` shortens that timer to 17 ms, like uBlock Origin's `nano-stb, [native code], 17000, 0.001`.

## 1.7.0 – 2026-12-20
- **YouTube ads are blocked properly again**, the way uBlock Origin Lite does it: `content/page.js` rewrites the player response (fetch and XHR of `/youtubei/v1/player`, the first page load and `JSON.parse`) so YouTube's player never schedules an ad. With #1 (no blocking of YouTube's own requests to Google ad hosts) this no longer triggers YouTube's ad-blocker wall.
- The switch is now called *Block YouTube ads* and is on by default.
- The "Skipping ad … · 16×" notice is gone. If an ad still slips through (e.g. stitched into the stream), it is skipped silently in the background.

## 1.6.1 – 2026-11-25
- Fix (by @hzllfeu, #1): YouTube videos could sit for ~30 seconds before starting, and YouTube's ad-blocker detection could block playback. The network rules for Google ad hosts (`doubleclick.net`, `googlesyndication.com`, `imasdk.googleapis.com`, …) now skip requests that come from youtube.com itself, because YouTube's player waits when those fail. On all other sites the rules work as before.

## 1.6.0 – 2026-11-25
- **YouTube video ads are now optional.** New switch *Skip YouTube ads* (off by default). YouTube's ad-blocker detection keeps changing; the recommended setup is [uBlock Origin Lite](https://github.com/uBlockOrigin/uBOL-home) for YouTube video ads and TubeShield for everything else (auto-pause, Shorts, home feed, ad networks on all sites).
- When the switch is off, TubeShield does not touch YouTube's player during ads at all.
- The custom rules no longer block YouTube's own ad addresses (`youtube.com/pagead/`, `/api/stats/ads`, `/get_midroll_info`) – blocking them triggered YouTube's detection.
- Banner and feed ads on YouTube are still hidden with *Block ads*.

## 1.5.2 – 2026-11-25
- YouTube: removing ad data from the player response (1.5.0) and the ad-blocker warning (1.5.1) is switched off again. YouTube detected it, warned and then blocked playback ("Something went wrong"). Ads are handled by muting, speeding up and skipping again; the hidden-warning CSS stays.

## 1.5.1 – 2026-11-25
- YouTube: the ad-blocker warning ("Video player will be blocked after 3 videos") is removed from the player data, the dialog is hidden if it still appears, and the video keeps playing. TubeShield never clicks "Allow YouTube ads".

## 1.5.0 – 2026-11-21
- **YouTube ads are removed before they load.** A new page script (`content/page.js`) strips the ad fields (`adPlacements`, `playerAds`, `adSlots`) from YouTube's player data, so the player never schedules the ad – no black wait, nothing to skip. Muting and skipping remain as a fallback for ads stitched into the video stream.

## 1.4.2 – 2026-11-21
- YouTube: ads that play in their own video element are now muted, sped up and skipped too. Before, only the main video was handled, so such an ad kept playing at normal speed with sound behind the hidden picture (about 10 seconds of black).

## 1.4.1 – 2026-11-21
- YouTube: while an ad is hidden, the player shows "Skipping ad …" with the time left and the current playback speed instead of a plain black picture.
- `scripts/build.sh` now removes the app copy in the build folder after building, so Safari never sees two TubeShield extensions.

## 1.4.0 – 2026-11-19
- **Filter lists update automatically.** Once a day TubeShield downloads the current list from GitHub and activates new rules right away – no reinstall needed. Rules that were removed from the lists are switched off where Safari supports it.
- A GitHub Action (`.github/workflows/filters.yml`) builds that list every night from EasyList, EasyPrivacy and EasyList Germany.
- New popup switch *Update filter lists automatically* (on by default) with the date of the current list.

## 1.3.2 – 2026-11-19
- The popup and the extension description are now available in **English and German**, following Safari's language (English for all other languages).

## 1.3.1 – 2026-11-19
- Hide Shorts: the "Shorts" entry now also disappears from the collapsed sidebar.
- First downloadable build on GitHub Releases (ad-hoc signed, Apple silicon + Intel, macOS 13 or later). New option `./scripts/build.sh --release`; the app version now comes from `manifest.json`.

## 1.3.0 – 2026-11-19
- New switch **Home page without recommendations:** the YouTube home page no longer shows a feed, only search and the sidebar.
- New switch **Hide Shorts:** Shorts disappear from the home page, search results (including the "Shorts" filter chip), the sidebar, channel pages ("Shorts" tab) and subscriptions. Direct Shorts links open as a regular video.
- Both switches are off by default and take effect immediately, without reloading.
- The popup shows at the bottom whether TubeShield is active on the current tab – and if not, where to allow access to youtube.com in Safari. Changed switches are sent straight to the open tab.

## 1.2.0 – 2026-11-18
- **All websites:** about 93,000 rules from EasyList, EasyPrivacy and EasyList Germany (previously 47).
- Rules split into two rule sets (`custom` + `filters`) so that the basic protection stays active even if Safari rejects the big list.
- New tool `tools/update-filters.py` for updating the lists.
- New build script `scripts/build.sh` (sync, build, sign, verify, install).

## 1.1.1 – 2026-11-18
- YouTube: the yellow ad progress bar, the controls and the ad markers in the timeline are hidden during ads – without a fade animation.

## 1.1.0 – 2026-11-18
- YouTube: for ads embedded directly in the video stream, TubeShield no longer jumps to the end (that would have skipped the actual video). Instead: muted + 16× speed.
- YouTube: the ad picture is invisible right away, not only after the next check cycle.
- YouTube: Premium upsell dialogs are detected (correct element names `yt-upsell-dialog-renderer`, `yt-mealbar-promo-renderer`), hidden and closed via "No thanks".

## 1.0.0 – 2026-11-18
- First version: network blocking, skipping YouTube ads, auto-pause block, popup with switches.
