// Defaults for the page. Query parameters override them, e.g.
//   index.html?sink=http://127.0.0.1:8090&channel=dog&debug=1
window.CVDOG_CONFIG = {
  // The flwrs HTTP push sink: base URL (with its base_path, if any). By
  // default port 8090 on the machine that served this page (127.0.0.1 for a
  // page opened from a file).
  sink: `http://${location.hostname || '127.0.0.1'}:8090`, // hostname keeps IPv6 brackets
  // The channel the scene publishes the dog's commands to.
  channel: 'dog',
  // Full stream URL; overrides sink + channel when set.
  stream: '',
  // Drop commands that arrive more than this late (ms; 0 = keep all),
  // judged against the other commands, so the clocks needn't agree.
  stale_ms: 3000,
  // Walk / run as in a mirror: the dog goes the way the person goes from
  // their own point of view, as a front-facing webcam shows them mirrored.
  // false: as the camera's picture shows it.
  mirror: true,
  // Show a short caption when the dog's owner changes or leaves.
  captions: true,
  // Show the gestures the dog knows along the bottom of the screen, each
  // lighting up when the dog does it.
  hints: true,
  // The line above them: how to make the gestures (found on the stand).
  hint_note: '👍 👎 at waist height · other hand signs at shoulder height · hold each for a moment',
  // The weather, from the scene's thermometer (./run --thermometer): below
  // cold_below °C the background turns light blue and the dog's breath
  // shows; above hot_above it turns reddish orange and the dog pants. A
  // change counts once the readings have held for climate_hold_ms. Without
  // a thermometer nothing arrives and nothing changes; false: don't listen.
  climate: true,
  temp_channel: 'temp',
  cold_below: 10,
  hot_above: 30,
  climate_hold_ms: 1000,
  // Show the debug panel at start.
  debug: false,
  // Always use the text dog, even if the purchased art is there.
  ascii: false,
  // Where the purchased art's Spriter file is, relative to this page.
  rig: 'assets/dog/spriter_file_and_body_parts/alsation.scml',
};
