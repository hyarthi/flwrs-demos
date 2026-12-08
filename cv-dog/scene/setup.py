#!/usr/bin/env python3
"""Talks to the demo's flwrs server over its REST API (standard library only).

    setup.py wait                    wait until the server answers
    setup.py plugins <dir>           install (or upgrade) every package ZIP in <dir>
    setup.py scene <models dir>      (re)create the cv-dog scene from scene.json,
                                     upload its files, and check it has no problems
    setup.py enable | disable        enable or disable the scene
    setup.py status                  the scene's state and its nodes'
    setup.py input-camera [deg]      the vision node reads the camera (scene.json's input)
    setup.py input-video <file> [deg]  ... or loops an MJPEG recording
                                     deg: turn the picture 0, 90, 180 or 270
                                     degrees clockwise (a camera mounted sideways)
    setup.py listen <address>        the push sink listens on <address>:8090
                                     (beyond loopback: without auth)
    setup.py thermometer on | off    add (or remove) the optional thermometer:
                                     a remote serial source node, its readings
                                     to the page on channel "temp"
    setup.py thermometer-token       the thermometer's token (made once, kept
                                     in .data/thermometer.token)
    setup.py config <file> [<host>]  write the server's config to <file>: scene/
                                     config.toml, with the hub on <host>:7400
                                     for the thermometer when <host> is given

The profile (scene.py): $CV_DOG_PROFILE, else the one the installer recorded
in .data/profile, else "full".
The server: $FLWRS_API, else http://127.0.0.1:8077/api (scene/config.toml).
Re-running is safe: plugins are upgraded in place, and an existing scene
named like this one is deleted and created again.
"""

import json
import os
import pathlib
import sys
import time
import urllib.error
import urllib.request
import uuid

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import scene as scene_files  # noqa: E402

API = os.environ.get("FLWRS_API", "http://127.0.0.1:8077/api")
PROFILE_FILE = HERE.parent / ".data" / "profile"


def profile():
    name = os.environ.get("CV_DOG_PROFILE")
    if not name and PROFILE_FILE.is_file():
        name = PROFILE_FILE.read_text().strip()
    return name or scene_files.FULL


def scene_spec():
    return scene_files.scene(profile())


class ApiError(Exception):
    def __init__(self, status, body):
        super().__init__(f"{status}: {body}")
        self.status = status
        self.body = body


def call(method, path, body=None, raw=None, content_type=None, timeout=120):
    data, headers = None, {"Accept": "application/json"}
    if body is not None:
        data = json.dumps(body).encode()
        headers["Content-Type"] = "application/json"
    elif raw is not None:
        data = raw
        headers["Content-Type"] = content_type or "application/octet-stream"
    req = urllib.request.Request(API + path, data=data, method=method, headers=headers)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as res:
            text = res.read().decode() or "null"
            return json.loads(text) if text.strip() else None
    except urllib.error.HTTPError as e:
        text = e.read().decode()
        try:
            text = json.loads(text)
        except ValueError:
            pass
        raise ApiError(e.code, text) from None


def wait(seconds=60):
    deadline = time.time() + seconds
    while True:
        try:
            call("GET", "/server/info", timeout=2)
            return
        except (OSError, ApiError):
            if time.time() > deadline:
                sys.exit(f"the flwrs server at {API} didn't answer within {seconds} s")
            time.sleep(0.3)


def multipart(field, path):
    boundary = uuid.uuid4().hex
    head = (
        f"--{boundary}\r\ncontent-disposition: form-data; name=\"{field}\"; "
        f"filename=\"{path.name}\"\r\ncontent-type: application/zip\r\n\r\n"
    ).encode()
    tail = f"\r\n--{boundary}--\r\n".encode()
    return head + path.read_bytes() + tail, f"multipart/form-data; boundary={boundary}"


def plugins(folder):
    zips = sorted(pathlib.Path(folder).glob("*.zip"))
    if not zips:
        sys.exit(f"no plugin packages (*.zip) in {folder}")
    for z in zips:
        body, ctype = multipart("file", z)
        try:
            call("POST", "/plugins", raw=body, content_type=ctype)
            print(f"  installed {z.name}")
        except ApiError as e:
            if e.status != 409:
                sys.exit(f"installing {z.name}: {e}")
            # Already installed: upgrade it in place.
            call("PUT", f"/plugins/by-id/{plugin_id_of(z)}", raw=body, content_type=ctype)
            print(f"  upgraded {z.name}")


def plugin_id_of(zip_path):
    import zipfile

    with zipfile.ZipFile(zip_path) as z:
        return json.loads(z.read("manifest.json"))["id"]


def scenes():
    return call("GET", "/scenes?limit=1000").get("scenes", [])


def find_scene(name):
    return next((s for s in scenes() if s.get("name") == name), None)


def build_scene(models):
    spec = scene_spec()
    name = spec["name"]
    old = find_scene(name)
    if old:
        if old.get("enabled"):
            call("POST", f"/scenes/by-id/{old['id']}/disable")
        call("DELETE", f"/scenes/by-id/{old['id']}")
        print(f"  removed the previous {name} scene")
    created = call("POST", "/scenes", {"name": name})
    sid = created["id"]
    base = f"/scenes/by-id/{sid}"
    ids = {}
    for key, node in spec["nodes"].items():
        body = {"plugin_id": node["plugin_id"], "config": node["config"]}
        if "position" in node:
            body["position"] = node["position"]
        ids[key] = call("POST", f"{base}/nodes", body)["id"]
    for key, node in spec["nodes"].items():
        for upload in node.get("uploads", []):
            path = pathlib.Path(models) / upload
            if not path.exists():
                sys.exit(f"missing {path}: run the model download first")
            call("PUT", f"{base}/nodes/by-id/{ids[key]}/uploads/{upload}", raw=path.read_bytes(),
                 timeout=600)
            print(f"  uploaded {upload} to {key}")
    for edge in spec["edges"]:
        body = {"source_node_id": ids[edge["from"]], "target_node_id": ids[edge["to"]],
                "mapping": edge.get("mapping")}
        call("POST", f"{base}/edges", body)
    check = call("GET", f"{base}/check")
    for w in check.get("warnings", []):
        print(f"  warning: {w}")
    if check.get("problems"):
        for p in check["problems"]:
            print(f"  problem: {p}", file=sys.stderr)
        sys.exit("the scene has problems (above)")
    print(f"  scene {name} ready ({sid})")


def set_enabled(on):
    s = find_scene(scene_spec()["name"])
    if not s:
        sys.exit("no cv-dog scene: run ./install first")
    call("POST", f"/scenes/by-id/{s['id']}/{'enable' if on else 'disable'}", timeout=300)


def update_node(plugin_id, change):
    """Applies `change` to the launch args of the scene's `plugin_id` node and
    saves them, if that changed anything."""
    spec = scene_spec()
    s = find_scene(spec["name"])
    if not s:
        sys.exit("no cv-dog scene: run ./install first")
    base = f"/scenes/by-id/{s['id']}"
    nodes = call("GET", f"{base}/nodes?limit=1000")
    nodes = nodes.get("nodes", nodes) if isinstance(nodes, dict) else nodes
    node = next((n for n in nodes if n.get("plugin_id") == plugin_id), None)
    if not node:
        sys.exit(f"the scene has no {plugin_id} node")
    config = node["config"]
    args = config.setdefault("launch_args", {})
    before = json.dumps(args, sort_keys=True)
    change(args)
    if json.dumps(args, sort_keys=True) == before:
        return
    call("PUT", f"{base}/nodes/by-id/{node['id']}", {"plugin_id": node["plugin_id"], "config": config},
         timeout=300)


def set_input(source):
    """Points the camera node at `source` (a launch-args `input`)."""
    update_node("cv-source", lambda args: args.update(input=source))


SINK_PORT = 8090
LOOPBACK = ("127.0.0.1", "::1", "localhost")


def set_listen(address):
    """The push sink listens on `address`. The plugin refuses a listener beyond
    loopback without auth unless `auth: none` is set: the page has no way to
    send credentials with Server-Sent Events, and the stream carries only the
    dog's commands, so the demo sets it."""
    host = f"[{address}]" if ":" in address else address

    def change(args):
        args["listen"] = f"{host}:{SINK_PORT}"
        if address in LOOPBACK:
            args.pop("auth", None)
        else:
            args["auth"] = "none"

    update_node("http-push-sink", change)


HUB_PORT = 7400
TOKEN_FILE = HERE.parent / ".data" / "thermometer.token"
THERMOMETER_PLUGIN = "serial-source-remote"


def thermometer_token():
    """The thermometer node's token: made once, then kept, so the board's
    copy stays valid across runs and reinstalls of the scene."""
    if not TOKEN_FILE.is_file():
        import secrets

        TOKEN_FILE.parent.mkdir(parents=True, exist_ok=True)
        TOKEN_FILE.write_text(secrets.token_hex(32) + "\n")
        TOKEN_FILE.chmod(0o600)
    return TOKEN_FILE.read_text().strip()


def scene_nodes(base):
    nodes = call("GET", f"{base}/nodes?limit=1000")
    return nodes.get("nodes", nodes) if isinstance(nodes, dict) else nodes


def set_thermometer(on):
    """Adds the thermometer node and its edge to the page (or removes them).
    The plugin runs on the machine with the sensor and connects to the hub
    with the node's remote id and token (see ../board/)."""
    spec = scene_spec()
    s = find_scene(spec["name"])
    if not s:
        sys.exit("no cv-dog scene: run ./install first")
    base = f"/scenes/by-id/{s['id']}"
    nodes = scene_nodes(base)
    have = next((n for n in nodes if n.get("plugin_id") == THERMOMETER_PLUGIN), None)
    if not on:
        if have:
            call("DELETE", f"{base}/nodes/by-id/{have['id']}", timeout=300)
            print("  removed the thermometer")
        return
    t = scene_files.thermometer()
    node = t["node"]
    config = dict(node["config"], token=thermometer_token())
    body = {"plugin_id": node["plugin_id"], "config": config, "position": node.get("position")}
    if have:
        call("PUT", f"{base}/nodes/by-id/{have['id']}", body, timeout=300)
        tid = have["id"]
    else:
        tid = call("POST", f"{base}/nodes", body)["id"]
    page = next((n for n in nodes if n.get("plugin_id") == spec["nodes"][t["edge"]["to"]]["plugin_id"]), None)
    if not page:
        sys.exit("the scene has no page node")
    edges = call("GET", f"{base}/edges?limit=1000")
    edges = edges.get("edges", edges) if isinstance(edges, dict) else edges
    if not any(e.get("source_node_id") == tid and e.get("target_node_id") == page["id"] for e in edges):
        call("POST", f"{base}/edges", {"source_node_id": tid, "target_node_id": page["id"],
                                        "mapping": t["edge"].get("mapping")})
    check = call("GET", f"{base}/check")
    if check.get("problems"):
        for p in check["problems"]:
            print(f"  problem: {p}", file=sys.stderr)
        sys.exit("the scene has problems with the thermometer (above)")


def write_config(out, hub_host=None):
    """scene/config.toml, with the hub listening on `hub_host`:HUB_PORT (a
    fixed port the thermometer's plugin is told) when given."""
    text = (HERE / "config.toml").read_text()
    if hub_host:
        import re

        host = hub_host.strip("[]")
        new, n = re.subn(r'(?ms)^\[hub\]\n.*?(?=^\[|\Z)',
                         f'[hub]\nhost = "{host}"\nport = {HUB_PORT}\n\n', text)
        if n != 1:
            sys.exit("scene/config.toml: no [hub] section to change")
        text = new
    pathlib.Path(out).write_text(text)


def status():
    s = find_scene(scene_spec()["name"])
    if not s:
        sys.exit("no cv-dog scene")
    st = call("GET", f"/scenes/by-id/{s['id']}/status")
    nodes = {n.get("node_id"): n.get("status", {}).get("state") for n in st.get("nodes", [])}
    print(json.dumps({"state": st.get("state"), "nodes": nodes}))


def rotated(source, degrees):
    """`source` turned by the optional degrees argument (0 = as it comes)."""
    if degrees and degrees[0] not in ("0", "90", "180", "270"):
        sys.exit(f"rotate: {degrees[0]}: must be 0, 90, 180 or 270")
    if degrees and degrees[0] != "0":
        source["rotate"] = int(degrees[0])
    return source


def main(argv):
    if not argv:
        sys.exit(__doc__)
    cmd = argv[0]
    if cmd == "wait":
        wait(int(argv[1]) if len(argv) > 1 else 60)
    elif cmd == "plugins":
        plugins(argv[1])
    elif cmd == "scene":
        build_scene(argv[1])
    elif cmd == "enable":
        set_enabled(True)
    elif cmd == "disable":
        set_enabled(False)
    elif cmd == "status":
        status()
    elif cmd == "input-camera" and len(argv) <= 2:
        camera = dict(scene_spec()["nodes"]["camera"]["config"]["launch_args"]["input"])
        set_input(rotated(camera, argv[1:]))
    elif cmd == "input-video" and len(argv) in (2, 3):
        set_input(rotated({"type": "mjpeg", "path": argv[1], "fps": 30, "loop": True}, argv[2:]))
    elif cmd == "listen" and len(argv) == 2:
        set_listen(argv[1])
    elif cmd == "thermometer" and len(argv) == 2 and argv[1] in ("on", "off"):
        set_thermometer(argv[1] == "on")
    elif cmd == "thermometer-token" and len(argv) == 1:
        print(thermometer_token())
    elif cmd == "config" and len(argv) in (2, 3):
        write_config(argv[1], argv[2] if len(argv) == 3 else None)
    else:
        sys.exit(__doc__)


if __name__ == "__main__":
    main(sys.argv[1:])
