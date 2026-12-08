# cv-dog: the scene

The flwrs side of the demo: a vision graph that watches one person and turns
their gestures into dog commands, and a scene that sends those commands to
the page as Server-Sent Events. Built and run by [`../install`](../install)
and [`../run`](../run); the page is described in [`../README.md`](../README.md).

## Install and run

```sh
./install                         # the newest flwrs release (a v<version> tag)
./install --ref main              # or a flwrs branch, tag or commit
./install --flwrs ~/src/flwrs     # or a local flwrs checkout, as it is (development)
./install --no-build              # or no build: the server and packages already in bin/ and packages/
./run                             # then open http://127.0.0.1:8078/
./run --video clip.mjpeg          # a looped MJPEG recording instead of the camera
./run --bind 0.0.0.0              # the page and the commands on every network (a screen elsewhere)
./run --rotate 90                 # a camera mounted sideways: its picture turned clockwise
./run --thermometer               # with the optional thermometer (../board/README.md)
```

Until flwrs has its first release, `./install` alone stops and asks for
`--ref` (`--ref main` builds the newest code). `FLWRS_REPO` clones flwrs from
somewhere else (a URL or a local path).

`./install` needs git, curl, python3 (3.8+), a C compiler, Rust at the
`rust-version` flwrs asks for, and Node.js 20.19+ with npm (the server's web
UI). It:

1. clones [flwrs](https://github.com/hyarthi/flwrs) into `.flwrs/` (or uses
   `--flwrs <path>`) and checks out the newest release, `--ref` otherwise.
   With no release yet and no `--ref`, it stops and says so;
2. builds the server (`bin/flwrs-app`) and packages the plugins the scene
   uses, listed in [`plugins.txt`](plugins.txt) (`packages/*.zip`), with
   `cargo trellis package`, each in its own target folder under `.build/`
   (`--plugins a,b` builds those instead, `--plugins all` every flwrs
   plugin; `--debug` makes debug builds, quicker to build);
3. downloads the models into `models/`, each pinned to a commit and checked
   against its SHA-256 ([`models.txt`](models.txt)): a mismatch stops it;
4. starts the server with [`config.toml`](config.toml) (all runtime data in
   `.data/`), installs the plugins (upgrading ones already there), creates the
   scene from [`scene.json`](scene.json) (an earlier `cv-dog` scene is
   deleted first), uploads the models, checks the scene has no problems, and
   stops the server.

**On a small machine** (a Raspberry Pi, say), building flwrs takes long and
needs Rust and Node.js there. Build on another machine for this one instead
(the same OS and CPU: for a 64-bit Raspberry Pi OS, `aarch64` Linux with a
glibc no newer than the Pi's; a Linux container on an Apple Silicon Mac does
it natively), put the server in `bin/flwrs-app` and the plugin packages
(`*-linux-aarch64.zip`) in `packages/`, and run `./install --no-build`
there: it checks the server runs, then does steps 3 and 4. It needs only
curl and python3.

**Profiles: the full demo, or a Raspberry Pi 3.** `./install --profile pi3`
(`-SceneProfile pi3` on Windows) sets the scene up for a Raspberry Pi 3 or a
board like it; the default, `full`, is the demo as described here, for a
laptop or anything faster. A profile is a file in `profiles/` whose `graph`
and `scene` are JSON merge patches over `graph.json` and `scene.json`; the
installer records the one it used in `.data/profile`, and `./run` follows
it (`CV_DOG_PROFILE` overrides it for `setup.py`). `pi3`:

- the hand models run only for a raised hand: each hand crop takes a person
  only while that wrist is above its elbow (the crop node's `keypoints`
  conditions, so it needs a flwrs that has them). Gestures must be made with
  the forearm raised, as the gesture table shows them. In the test clips this
  ran the hand models about a third as often, with the same commands;
- a narrower pose input (192 × 256, as tall as before) and at most two
  people's hands;
- the camera at 640 × 480, 15 fps.

On a Pi 3 (1.2 GHz once warm; a heatsink keeps it at 1.4) the full graph
manages about 1.5 frames a second with someone in view. At that rate a
gesture takes about 1.5–2 s to register (three readings, below), bark (quick
fist–palm switches) and run are out of reach, and walking is caught only
partly. Hold each gesture still for a couple of seconds.

Everything it makes is gitignored and stays in `cv-dog/`. Re-running it is
safe. `./run` starts the server, points the vision node at the camera (or
`--video`), sets the push sink's address (`--bind`: 127.0.0.1 unless told
otherwise; beyond loopback without auth, as the page can't send any),
enables the scene, serves the page on port 8078 at the same address, and on Ctrl+C
disables the scene and stops the server. The server's own UI is at
http://127.0.0.1:8077/ while it runs: the scene, its nodes' logs and the
graph's live view.

On macOS the first run asks for camera access for the terminal the server
was started from.

**Windows:** `install.ps1` and `run.ps1` do the same, with the same options
in PowerShell style (`-Ref`, `-Flwrs`, `-Plugins`, `-DebugBuild`; `-Open`,
`-Video`). They need git, Python 3.8+ (`py -3`, `python3` or `python`; the
Microsoft Store stub isn't enough), Rust with the MSVC build tools, and
Node.js 20.19+. They are **untested on Windows** (flwrs itself has no
Windows CI yet), and are kept in step with the shell scripts by hand. One
difference: Windows has no way to send a console Ctrl+C to the server in its
own window, so on Ctrl+C `run.ps1` disables the scene (which shuts its nodes
down properly) and then ends the server process.

## Files

| File | What it is |
|---|---|
| `scene.json` | The scene: the vision node (`cv-source`) and the push sink (`http-push-sink`, SSE on `127.0.0.1:8090`, channels `dog` and `temp`), and the edge between them. `"@graph"`, `"@include:<file>"` and `"@json:<file>"` are filled in by `scene.py`. |
| `thermometer.json`, `thermometer/` | The optional thermometer: a remote serial source node (`serial-source-remote`, remote id `thermometer`) reading a GY-906-type infrared thermometer (`packet.json`, its out schema `out.json`), and its edge to the push sink (`mapping.lua`: each reading becomes a `temperature` message on channel `temp`). `./run --thermometer` adds them (with a token kept in `.data/thermometer.token`) and puts the hub on the `--bind` address, port 7400, where the plugin on the sensor's machine connects; `./run` without it removes them. |
| `graph.json` | The vision graph (below). |
| `dog.lua` | The rule that turns what the graph sees into commands. Every threshold is a named setting at its top. |
| `mapping.lua` | The edge's mapping: a rule event becomes the SSE message the page reads. |
| `models.txt` | The models: file, SHA-256, pinned URL, license, source. |
| `plugins.txt` | The flwrs plugins the scene uses: what the installer builds. |
| `config.toml` | The demo's flwrs server settings (ports 8077 and 8090, data in `.data/`). |
| `setup.py` | The REST calls the scripts make (Python 3, standard library only). |
| `scene.py` | Reads `scene.json` / `graph.json` with their includes, and a profile over them. |
| `profiles/` | Profiles for other kinds of machine (`pi3.json`): changes to the graph and the scene. |
| `tests/test_rule.py` | Tests of `dog.lua` on made-up frames. |

## The graph

On each frame, MoveNet MultiPose finds people and their 17 body keypoints;
a tracker gives each person a lasting id. For every tracked person, a crop
around each wrist (turned along the forearm) goes to MediaPipe's hand
landmark model, and the landmarks to its gesture embedder and classifier.
So a hand is always attached to the person whose wrist it's at, and the rule
only ever looks at its owner's hands. On an Apple M2 the graph runs at about
35 frames per second on the CPU (MoveNet about 15 ms, each hand about 7 ms).

## Commands

The page receives one SSE message per command, on channel `dog`, with the
command as the event name and this JSON as its data:

```json
{"command": "walk", "person": 3, "time": "2026-11-24T17:05:01.250Z", "direction": "right", "speed": 0.27}
```

`person` is the owner's track id, `time` the frame's capture time. A command
is sent when it happens, not repeated every frame.

| Command | When |
|---|---|
| `owner` | Someone became the owner: the first person in view, or after a cool-off. The dog greets them. |
| `owner_lost` | The owner left the frame. The dog sits for the 5 s cool-off; nobody is obeyed meanwhile. |
| `idle` | The cool-off ended and nobody is there. |
| `wag` | 👍 thumb up |
| `sit` | ✊ fist |
| `stand` | ✋ open palm |
| `play_dead` | 👎 thumb down |
| `jump` | ✌️ victory |
| `bark` | the hand opening and closing: fist ↔ palm three times within 2 s, each shown under 0.6 s |
| `beg` | both wrists above the shoulders |
| `turn` | ☝️ pointing up |
| `walk` / `run` | the owner moving sideways (`direction`: `left` / `right` as seen in the camera image, not the owner's own left and right; `speed`: frame widths per second) |
| `stop` | the owner stopped moving |

Every gesture and pose must hold for 0.5 s before the dog reacts (gait
changes 0.3 s), and fires once per hold. It must also be read on three
frames in a row, which only matters on a slow machine: at a frame or two a
second, two misread frames would otherwise already span the 0.5 s, so there a
gesture takes about 1.5–2 s. 🤟 "I love you" is free.

Directions stay as the camera image shows them. The page mirrors them by
default, so the dog walks the way the person walks on a mirrored screen
(its setting turns that off).

## Testing the rule

```sh
python3 scene/tests/test_rule.py
```

The tests run `dog.lua` through `flwrs-cv-source rule-test`: the plugin
runs the graph's rule node on frames written as JSON lines, exactly as it
runs in a node (same Lua sandbox, timers on the frames' clock), with no
camera and no models. They use the plugin binary `./install` built, or the
one `FLWRS_CV_SOURCE` names. They cover the owner (first person, leaving,
the cool-off, someone else's hands ignored), every gesture's 0.5 s hold and
once-per-hold, the three readings at a slow frame rate, bark, paws up,
and walking, running and stopping.

To try the whole graph on a recording without the server:

```sh
.build/target/cv_source/release/flwrs-cv-source debug \
  --settings <(python3 -c 'import json,sys; sys.path.insert(0,"scene"); import scene; print(json.dumps({"graph": scene.graph()}))') \
  --files models --video clip.mjpeg
```

## Models

| File | Model | License |
|---|---|---|
| `movenet_multi.onnx` | MoveNet MultiPose Lightning (Google), ONNX by [Xenova](https://huggingface.co/Xenova/movenet-multipose-lightning) | Apache-2.0 |
| `gesture_hand_lm.onnx`, `gesture_embedder.onnx`, `gesture_classifier.onnx` | MediaPipe Gesture Recognizer (Google), ONNX by [anira-project](https://huggingface.co/anira-project/mediapipe-gesture-recognizer) | Apache-2.0 |
