"""The demo's scene from its readable files, for the installer and the tests.

Python 3.8+, standard library only. A string value "@include:<file>" in
graph.json, scene.json or thermometer.json is replaced by that file's text
(relative to this folder), "@json:<file>" by the JSON value it holds, and
"@graph" in scene.json by the graph.

A profile (profiles/<name>.json) adapts the demo to a kind of machine: its
"graph" and "scene" are JSON merge patches (RFC 7396) over graph.json and
scene.json. "full", no file, is the demo as it is. The installer's
--profile picks one and records it in .data/profile, for setup.py.
"""

import json
import pathlib

HERE = pathlib.Path(__file__).resolve().parent
FULL = "full"


def profiles():
    """The profiles there are: "full" and one per file in profiles/."""
    return [FULL] + sorted(p.stem for p in (HERE / "profiles").glob("*.json"))


def _profile(name):
    if name in (None, FULL):
        return {}
    path = HERE / "profiles" / f"{name}.json"
    if not path.is_file():
        raise ValueError(f"no profile {name!r} (there are: {', '.join(profiles())})")
    return json.loads(path.read_text())


def _merge(target, patch):
    """JSON merge patch (RFC 7396): objects merged, null removes, the rest replaces."""
    if not isinstance(patch, dict):
        return patch
    out = dict(target) if isinstance(target, dict) else {}
    for k, v in patch.items():
        if v is None:
            out.pop(k, None)
        else:
            out[k] = _merge(out.get(k), v)
    return out


def _resolve(value):
    if isinstance(value, str) and value.startswith("@include:"):
        return (HERE / value[len("@include:"):]).read_text()
    if isinstance(value, str) and value.startswith("@json:"):
        return json.loads((HERE / value[len("@json:"):]).read_text())
    if isinstance(value, dict):
        return {k: _resolve(v) for k, v in value.items()}
    if isinstance(value, list):
        return [_resolve(v) for v in value]
    return value


def graph(profile=None):
    """The vision graph (for a profile), with its rule's script inlined."""
    g = json.loads((HERE / "graph.json").read_text())
    return _resolve(_merge(g, _profile(profile).get("graph", {})))


def scene(profile=None):
    """The scene definition (scene.json, for a profile), every include and the
    graph inlined."""
    s = json.loads((HERE / "scene.json").read_text())
    s = _resolve(_merge(s, _profile(profile).get("scene", {})))
    g = graph(profile)

    def fill(value):
        if value == "@graph":
            return g
        if isinstance(value, dict):
            return {k: fill(v) for k, v in value.items()}
        if isinstance(value, list):
            return [fill(v) for v in value]
        return value

    return fill(s)


def thermometer():
    """The optional thermometer (thermometer.json): its node and its edge to
    the page, includes inlined."""
    return _resolve(json.loads((HERE / "thermometer.json").read_text()))


if __name__ == "__main__":
    import sys

    # scene.py [scene | graph] [profile]
    what = sys.argv[1] if len(sys.argv) > 1 else "scene"
    profile = sys.argv[2] if len(sys.argv) > 2 else None
    print(json.dumps(graph(profile) if what == "graph" else scene(profile), indent=2))
