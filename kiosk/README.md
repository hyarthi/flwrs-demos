# flwrs kiosk

A minimal Android app that shows one web page full screen, for a screen
that only shows a demo (such as [`../cv-dog`](../cv-dog) on a stand). It
uses the system WebView, so the page needs a WebView recent enough for it
(the cv-dog page: Chromium 80 or newer).

- full screen: no status or navigation bar, the screen kept on;
- set as the **home app**, it starts at boot, and Home brings it back
  (it also tries to open itself at boot when it isn't, which some firmwares
  don't allow);
- Back is ignored; links stay in the app;
- while the page can't be loaded (the machine serving it still booting, say),
  a dark screen saying what it waits for, and another try every 5 seconds;
- its cache is cleared when it starts and when the URL is set, so a changed
  page shows without fiddling;
- sound may start without a tap (`mediaPlaybackRequiresUserGesture` off);
- it can keep a program running beside the page (a **helper**), such as a
  flwrs plugin reading a sensor on the device (`../cv-dog/board`), restarted
  5 s after it ends;
- the page's console messages and the app's own go to the log, tag
  `FlwrsKiosk`, and the WebView can be inspected from a desktop Chrome
  (`chrome://inspect`).

Android 6.0 (API 23) or newer.

## Build

```sh
./build.sh        # → dist/flwrs-kiosk.apk
```

It needs the Android SDK (`ANDROID_HOME`, or `~/Library/Android/sdk`) with a
build-tools release and any recent `android-*` platform, and a JDK; no
Gradle. The first build makes a signing key in `.keystore/` (gitignored):
keep it, since an update must be signed with the same key (or uninstall
first).

## Install and set up

With ADB to the device (over the network: `adb connect <address>:5555`):

```sh
adb install -r dist/flwrs-kiosk.apk
adb shell am start -n io.flwrs.kiosk/.KioskActivity -e url 'http://<host>:8078/?mirror=0'
adb shell input keyevent KEYCODE_HOME
```

The URL is remembered; the same command changes it. A helper is set the same
way, and remembered too: `-e helper '<shell command>'` (run with
`/system/bin/sh -c`; it runs as the app, so its files must be readable by
it, e.g. mode 755 under `/data/local/tmp/<folder>/`). `-e helper ''` stops
it. The last line opens
Android's "select a Home app" dialog: choose **flwrs kiosk**, then
**Always**. From then on it's what the device shows.

To give the screen back: Settings → Apps → flwrs kiosk → Clear defaults
(Settings: `adb shell am start -a android.settings.SETTINGS`), or
`adb uninstall io.flwrs.kiosk`.
