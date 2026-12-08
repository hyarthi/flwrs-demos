# cv-dog: a dog that obeys gestures

![The cartoon dog on its stage, wagging its tail after picking its owner](docs/hero.webp)

A camera watches you; [flwrs](https://github.com/hyarthi/flwrs) recognises your hand gestures and body poses with its vision source plugin and sends the dog commands; this page plays them.

<!-- Video: add the demo video here once it's recorded. -->

![The dog sitting, giving a paw, jumping and barking](docs/tricks.webp)

The deployment is self-contained: the scene, the model graph, its rules, the configuration and the run scripts are in this folder. `./install` builds flwrs and the plugins it needs on your machine and downloads the models; the only optional extra is the dog art below.

## Gestures

The dog obeys one person: the first to enter the picture. When that person leaves, the dog sits for 5 seconds, then follows someone else in view (or waits for the next person to come in). It reacts about half a second after a gesture is recognised and held.

| You do | The dog |
|---|---|
| 👍 thumb up | wags its tail |
| ✊ fist | sits |
| ✋ open palm | stands up |
| 🙌 both arms raised | paws up (begs) |
| ✊↔✋ open and close your hand twice | barks |
| 👎 thumb down | plays dead |
| ✌️ victory sign | jumps |
| ☝️ point your index finger up | turns around |
| walk across the picture | walks or runs alongside, at your pace |
| (you're the new owner) | wags its tail |
| (the owner leaves) | sits for 5 s |

## Run it

The full runbook (the flwrs binary, plugin packages, models, starting the scene) is in [`scene/README.md`](scene/README.md). In short: `./install` once, then `./run`, which starts the scene and serves this page at <http://127.0.0.1:8078/>. On a Raspberry Pi 3, install with `--profile pi3`: a lighter setup of the same scene, where gestures are made with the forearm raised and held a little longer. To show the dog on a screen on another machine (a kiosk display, say), `./run --bind 0.0.0.0` (or the address of the network the screen is on) serves the page and the commands there too, and the screen opens `http://<this machine>:8078/`. There's no login, so do this on a private network only. A camera mounted sideways (for a portrait screen) needs `--rotate 90` (or `270`): the pose model only finds people standing upright in the picture.

The page is static, so it also works on its own: from any static server (for example `python3 -m http.server` in this folder, then <http://127.0.0.1:8000/>), or straight from the file. Opened from the file (`file://`), browsers don't let it read the art's files, so you get the text dog.

It listens to the scene's HTTP push sink (Server-Sent Events) at `http://<the page's host>:8090/subscribe/dog` by default (`127.0.0.1` for a page opened from a file). Change it in [`config.js`](config.js) or with query parameters:

| Parameter | Default | |
|---|---|---|
| `sink` | `http://<the page's host>:8090` | The push sink's base URL (with its `base_path`, if any). |
| `channel` | `dog` | The channel the scene publishes to. |
| `stream` | | A full stream URL, instead of `sink` + `channel`. |
| `stale_ms` | `3000` | Commands that arrive later than this are ignored; `0` keeps all. Judged against the other commands, not this machine's clock, so the two machines' clocks don't need to agree (see `time` below). |
| `mirror` | on | The dog walks the way you walk as in a mirror, which suits a front-facing webcam. `mirror=0`: as the camera's picture shows it. |
| `captions` | on | A short caption when the owner changes ("Following person #3") or leaves ("Owner left, waiting 5 s"). |
| `debug` | off | Show the debug panel at start. |
| `ascii` | off | Always use the text dog. |
| `climate` | on | Listen to the thermometer (below). `climate=0`: don't. |
| `temp_channel` | `temp` | The thermometer's channel. |
| `cold_below`, `hot_above` | `10`, `30` | The temperatures (°C) that make it cold or hot. |
| `climate_hold_ms` | `1000` | How long the readings must stay past one before the weather changes. |

For example `index.html?sink=http://192.168.1.20:8090&debug=1`. The sink must allow the page's origin (`allowed_origins`; a page opened from a file has the origin `null`).

**Without a camera:** the keyboard sends the same commands. Press <kbd>H</kbd> for the list, <kbd>G</kbd> for the debug panel (connection, recent commands, the dog's state, the owner).

| Key | Command | Key | Command |
|---|---|---|---|
| <kbd>W</kbd> | wag | <kbd>J</kbd> | jump |
| <kbd>S</kbd> | sit | <kbd>T</kbd> | turn around |
| <kbd>A</kbd> | stand up | <kbd>←</kbd> <kbd>→</kbd> | walk (with <kbd>⇧</kbd>: run) |
| <kbd>B</kbd> | paws up | <kbd>Space</kbd> | stop |
| <kbd>K</kbd> | bark | <kbd>O</kbd> / <kbd>L</kbd> | owner found / lost |
| <kbd>D</kbd> | play dead | <kbd>I</kbd> | idle |
| <kbd>1</kbd> / <kbd>2</kbd> / <kbd>3</kbd> | pretend 5 / 20 / 35 °C | <kbd>0</kbd> | the thermometer again |

## The weather (optional)

With a thermometer in the scene (`./run --thermometer`; the sensor and its
plugin are set up as [`board/README.md`](board/README.md) says), the dog
feels the temperature. The readings come on channel `temp`, and the page
sorts them into cold (below 10 °C), hot (above 30 °C) or neither. A change
counts only once the readings have stayed there for a second, so a hand
passing the sensor changes nothing.

- **Cold:** the background fades to light blue, and the dog's breath shows
  as little clouds from its nose.
- **Hot:** the background fades to reddish orange, and the dog pants: jaw
  going, tongue out.
- **In between:** the background fades back, and the breath and panting
  stop. The same happens when readings stop coming for 10 s.

The reading used is `object_c`, what the infrared sensor looks at: hold
something cold or warm in front of it (an ice pack, a mug of tea) to try
it. Without a thermometer nothing arrives and nothing changes. The text dog
shows the background only.

## The dog's art

The animated dog is **"2d animated dog game sprite"** (an Alsatian) by Robert Brooks, [Game Developer Studio](https://www.gamedeveloperstudio.com/graphics/viewgraphic.php?page-name=2d-animated-dog-game-sprite&item=1u5w2l2h2g209h5r4a). It is **not included** in this repository and not covered by its MIT license: its license doesn't allow redistributing it.

To use it, buy it there and unpack it so that this file exists:

```
cv-dog/assets/dog/spriter_file_and_body_parts/alsation.scml
```

(`assets/dog/` is git-ignored.) The page plays the pack's Spriter rig from its body-part images, so the dog stays sharp at any size. Without the pack, it draws a text dog instead, with the same behaviour.

![The same bark, with the art and with the text dog](docs/with-without.webp)

![The text dog sitting, giving a paw and playing dead](docs/text-dog.webp)

The art's license doesn't require a credit; naming it here is a courtesy. The screenshots above show this page, not the pack's files.

## Commands (for scene authors)

Each Server-Sent Event's data is a JSON object, as the sink's `raw` format or inside its `json` envelope (`{id, event, content_type, data, encoding?}`); the `event:` name doesn't matter.

```json
{"command": "walk", "person": 3, "time": 1764000000000, "direction": "left", "speed": 0.2}
```

- `command`: `idle`, `wag`, `sit`, `stand`, `beg`, `bark`, `play_dead`, `jump`, `walk`, `run`, `stop`, `turn`, `owner`, `owner_lost`.
- `person`: the owner's track id (for `owner_lost`, the person who left; shown in the debug panel and the `owner` caption).
- `time`: when it was recognised (epoch ms or s, or an ISO 8601 string), by the clock of the machine running the scene. The page doesn't compare it with its own clock (a stand offline may have the two hours apart): it learns their difference from the commands themselves, the smallest gap seen on a connection, and drops a command that arrives more than `stale_ms` later than that, so a backlog after a hiccup doesn't make the dog act late. Slow drift is allowed for, and when one of the clocks is set (every command looks late for 10 s), the page takes the new difference. The debug panel shows the difference it sees (`clocks`).
- `walk` / `run`: `direction` (`left` / `right`, in the picture) and `speed` (picture widths per second).

How the dog behaves: sitting, begging and standing up go through the rig's own transitions (`to_sit`, `from_sit`); one-off actions (bark, jump, wag, beg) finish before the next command starts, and only the latest waiting command is kept; `owner_lost` and `stop` cut in at the end of the current animation; playing dead lasts 4 s, then the dog gets up; walking stops at the edge of the stage; a change of direction turns the dog around first.

## Files

| File | |
|---|---|
| `index.html`, `style.css`, `config.js` | The page and its defaults. |
| `js/spriter.js` | A small Spriter (`.scml`) player: bones, timelines, z-order, pivots, curves and spin, drawn on a canvas. |
| `js/rigdog.js` | Draws the rig on the stage. |
| `js/ascii.js` | The text dog (our own art). |
| `js/dog.js` | The dog's behaviour: commands → animations. |
| `js/feed.js` | The Server-Sent Events client (reconnects; ignores stale commands). |
| `js/climate.js` | The weather: readings → cold / normal / hot, the background's colours, breath clouds, panting. |
| `js/main.js` | Wiring, keyboard and debug panel. |
| `scene/` | The flwrs scene: see [`scene/README.md`](scene/README.md). |
| `board/` | Setting up the optional thermometer on an Android board: see [`board/README.md`](board/README.md). |
