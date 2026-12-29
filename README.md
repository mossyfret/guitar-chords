# Chord practice

A static web app for working through 34 guitar songs in order, with 24 bonus songs along the way. Plain HTML, CSS and JavaScript, with no build step.

## How songs unlock

A song opens when every change in the songs before it has been rated 😎 or better. Bonus songs sit straight after the path song that teaches the last chord they need, and open when that song is cleared. The app works out the place. Later path songs open early by the same rule. Neither changes what comes next on the path. The rules are in `js/songs.js`.

## Run it

```
python3 -m http.server 8000
```

Open http://localhost:8000. Opening `index.html` directly doesn't work, because browsers block modules and data loading from files.

## Test it

Needs Node 20 or later.

```
npm install
npx playwright install chromium
npm test
```

The tests read each drawn chord box back off the screen and compare it with `data/chords.json`. They also check the notes each shape sounds, and that no screen scrolls sideways at 390px.

## Add or change a song

Edit `data/songs.json`:

| Field | Meaning |
|---|---|
| `number` | Place in the order |
| `title`, `artist` | |
| `capo` | Fret number, or 0 for none |
| `chords` | Shapes relative to the capo |
| `changes` | Pairs of chords that follow each other in the song |
| `verified` | `yes`, `simplified` (needs a `note`) or `no` (locked in the app) |
| `strum` | Eight slots for 1 & 2 & 3 & 4 &: `D` down, `U` up, `-` nothing. Six slots for 6/8 |
| `strumBasis` | `chart` (timing published), `order` (strokes published, timing estimated) or `starter` (plain beats) |
| `bpm` | Tempo of the recording, counted to match the strumming pattern |
| `source` | Links to the charts checked |
| `bonus` | `true` for a bonus song. Give it the next number and only chords the path already teaches |
| `form` | Optional chord order. `sections` hold `[chord, beats]` pairs, counted at the song's `bpm`. `basis` is `chart` (lengths published) or `ear` (lengths worked out) |
| `note`, `style` | Optional |

Don't enter new chords. The app works them out from song order. Never add lyrics or copied tabs.

If a chord isn't in `data/chords.json`, add it to `scripts/build-chords.js` and run `npm run build:chords`. Use `FROM_DB` for a chords-db shape or `BY_HAND` for your own. A name ending in brackets, such as `G (planted)`, is a song-specific shape and shows as “G”.

After any change to the app or its data, run `npm run build:sw`, then `npm test`. Phones with the app installed only pick up a change when `sw.js` changes.

The tests expect exactly 58 songs and list the new chords for each one, so update `test/data.test.js` when you change the list.

## Host it free on GitHub Pages

1. Put these files in a public GitHub repository.
2. Open **Settings > Pages**.
3. Under **Source**, choose **Deploy from a branch**, then `main` and `/ (root)`. Save.
4. After a minute or two, open `https://mossyfret.github.io/guitar-chords/` on your phone.

Pages serves over HTTPS, which installing to a phone requires.

## Install it on Android

Open the site in Chrome, then choose **⋮ > Add to Home screen > Install**. It then works without a connection. When a new version is ready, the app offers a **Reload** button.

## Today

A 15-minute session, fixed for the day: four drills on your weakest changes, four on the current song's new chords, then five minutes playing the song.

## Drills

- **Strum along:** the song's strumming pattern, one bar per chord, with the current chord and stroke lit.
- **Quick switches:** one strum, switch, repeat.

After 60 seconds, rate it with one of five faces.

- 😎 or better on every change in a song unlocks the next song. Fmaj7 can stand in for F.
- 🤩 three times in a row completes a change. Completing every change completes the song.

Ratings belong to the change, so they count in every song that uses it.

## Put it together

Songs with a `form` show their chord order on the song screen. Once every change is 😎, a play-along opens with three steps: one strum a bar, the full pattern slowly, then song speed. It counts you into each change and never holds up the path.

## Your progress

Progress stays in your phone's browser and is never uploaded. Clearing browser data deletes it. The app reminds you to export a copy after every 20 ratings.

## Licences

`vendor/` holds [svguitar](https://github.com/omnibrain/svguitar) 2.11.1 and [chords-db](https://github.com/tombatossals/chords-db) 0.5.1, both MIT. Their licences are alongside them.
