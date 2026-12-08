# cv-dog: the thermometer on an Android board

The optional weather (see [`../README.md`](../README.md)) needs a
thermometer: a GY-906-type infrared module (an MLX90614 behind a small
microcontroller) on a serial port. On the stand it's wired to the screen's
Android board (`/dev/ttyS1`, 9600 baud), so the flwrs plugin that reads it
runs there: the serial source from
[flwrs](https://github.com/hyarthi/flwrs/tree/main/plugins/serial_source),
as a remote node that connects to the demo's hub over the network. The
[flwrs kiosk app](../../kiosk) starts it and keeps it running (Android stops
programs started over ADB when the ADB session ends).

The same works for a sensor on any machine that reaches the demo: run the
plugin there with the arguments `thermometer.sh` gets (below).

## 1. Build the plugin for the board

In a flwrs checkout, a static build without Lua (it runs on Android and on
Linux boards alike; needs `rustup target add aarch64-unknown-linux-musl`):

```sh
CARGO_TARGET_AARCH64_UNKNOWN_LINUX_MUSL_LINKER=rust-lld \
  cargo build --release -p flwrs-serial-source --no-default-features \
  --target aarch64-unknown-linux-musl
# → target/aarch64-unknown-linux-musl/release/flwrs-serial-source
```

`./install` packages the scene's side, the `serial-source-remote` plugin
definition (`scene/plugins.txt`); it builds nothing to run.

## 2. Put it on the board

On the machine that runs the demo, with ADB to the board and the kiosk app
installed:

```sh
board/setup-thermometer --binary flwrs-serial-source --hub 192.168.50.1:7400 [-s <adb serial>]
```

`--hub` is the address `./run --bind` gets, port 7400. It copies the
plugin, the packet schema (`../scene/thermometer/packet.json`) and a start
script, `thermometer.sh` (with the thermometer node's token, from
`scene/setup.py thermometer-token`), to `/data/local/tmp/flwrs/` on the board,
and has the kiosk run it. The kiosk keeps it running across reboots and
restarts it 5 s after it ends. While the demo isn't running, or runs
without `--thermometer`, the hub turns it away. It ends then, and the
kiosk tries again. Its output is in the board's log:
`adb logcat -s FlwrsKiosk`.

`board/setup-thermometer --remove` stops it and removes the files.

## 3. Run the demo with it

```sh
./run --bind 192.168.50.1 --thermometer
```

The scene gets the thermometer node and its edge to the page (`./run`
without the option removes them), and the hub listens on the `--bind`
address, port 7400. In the flwrs UI the node shows as running once the
plugin has connected. The page's debug panel (`debug=1`) shows the last
reading and the weather (`climate`).
