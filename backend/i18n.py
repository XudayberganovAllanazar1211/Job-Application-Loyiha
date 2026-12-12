"""Server-side translations (Uzbek, Russian, English).

Catalogs live in backend/locales/<lang>/<module>.json as flat {"key": "text"} objects.
Keys are namespaced by file ("auth.login_failed" lives in auth.json), so files never overlap.
A value may be an object of plural forms ({"one", "few", "many", "other"}) picked by the
"count" parameter.

The language comes from the X-Lang request header the frontend sends; anything else gets
Uzbek. Machine codes such as "ok", "waiting" or "already_paid" are never translated: the
frontend branches on them.
"""
import glob
import json
import os

from flask import has_request_context, request

LANGS = ("uz", "ru", "en")
DEFAULT_LANG = "uz"
LOCALES_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "locales")

_catalogs = {}


def load_catalogs(directory=LOCALES_DIR):
    catalogs = {}
    for lang in LANGS:
        merged = {}
        for path in sorted(glob.glob(os.path.join(directory, lang, "*.json"))):
            namespace = os.path.splitext(os.path.basename(path))[0]
            with open(path, encoding="utf-8") as handle:
                data = json.load(handle)
            for key in data:
                if not key.startswith(namespace + "."):
                    raise ValueError(f"{path}: key {key!r} must start with {namespace + '.'!r}")
            duplicated = merged.keys() & data.keys()
            if duplicated:
                raise ValueError(f"{path}: duplicated keys {sorted(duplicated)[:5]}")
            merged.update(data)
        catalogs[lang] = merged
    return catalogs


_catalogs.update(load_catalogs())


def normalize_lang(value):
    code = str(value or "").strip().lower().replace("_", "-").split("-")[0]
    return code if code in LANGS else None


def request_lang():
    if not has_request_context():
        return DEFAULT_LANG
    return normalize_lang(request.headers.get("X-Lang")) or DEFAULT_LANG


def _plural_form(lang, count):
    try:
        n = abs(int(count))
    except (TypeError, ValueError):
        return "other"
    if lang == "en":
        return "one" if n == 1 else "other"
    if lang == "ru":
        if n % 10 == 1 and n % 100 != 11:
            return "one"
        if 2 <= n % 10 <= 4 and not 12 <= n % 100 <= 14:
            return "few"
        return "many"
    return "other"


class _KeepMissing(dict):
    def __missing__(self, key):
        return "{" + key + "}"


def has_key(key, lang=DEFAULT_LANG):
    return key in _catalogs.get(lang, {})


def tr(key, lang=None, **params):
    """Text for `key` in `lang` (default: the request's language), with {placeholders} filled."""
    lang = normalize_lang(lang) or request_lang()
    value = _catalogs.get(lang, {}).get(key)
    if value is None:
        lang = DEFAULT_LANG
        value = _catalogs[DEFAULT_LANG].get(key)
    if value is None:
        return key
    if isinstance(value, dict):
        value = value.get(_plural_form(lang, params.get("count"))) or value.get("other") or next(iter(value.values()))
    return value.format_map(_KeepMissing(params)) if params else value
