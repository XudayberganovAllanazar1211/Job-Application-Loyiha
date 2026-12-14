"""Services, reverse geocoding, jobs, proposals and the job lifecycle."""

import datetime
import json
import math
import sqlite3
import os
import threading
import time
from collections import OrderedDict
from flask import jsonify, request, send_from_directory
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request as URLRequest, urlopen

from database import db
from core import (
    CHAT_UPLOAD_DIR,
    JOB_UPLOAD_DIR,
    _remove_stored_upload,
    app,
    auth,
    enforce_block,
    job_link,
    notify,
    notify_matching_users,
    optional_auth,
    rows,
)
from i18n import tr
from job_helpers import (
    MAX_JOB_IMAGES,
    _deadline_passed,
    _job_image_urls,
    _job_service_labels,
    _parse_deadline,
    _prepare_job_images,
    _read_job_request,
    _save_job_services,
    _store_job_images,
    _today_iso,
    _validate_job_fields,
    job_image_link_is_valid,
    sign_job_image_url,
    strip_job_image_signature,
)
from reminders import maybe_run_deadline_sweep


def _amount(value):
    """Money amount for notification texts: 1500000 -> "1 500 000"."""
    return f"{float(value or 0):,.0f}".replace(",", " ")


# -------- SERVICES (ADMIN AUTHORIZATION REQUIRED) --------
@app.route("/services")
def get_services():
    r = db.q("SELECT id,name,parent_id FROM services").fetchall()
    return jsonify(rows(r, ["id", "name", "parent_id"]))


# -------- LOCATION SEARCH (PHOTON / OPENSTREETMAP) --------
_LOCATION_SEARCH_CACHE = OrderedDict()
_LOCATION_SEARCH_CACHE_LOCK = threading.Lock()
_LOCATION_SEARCH_CACHE_TTL = 900
_LOCATION_SEARCH_EMPTY_CACHE_TTL = 45
_LOCATION_SEARCH_CACHE_MAX = 512


def _photon_location_option(feature):
    if not isinstance(feature, dict):
        return None
    properties = feature.get("properties") or {}
    if not isinstance(properties, dict):
        properties = {}
    name = str(properties.get("name") or "").strip()
    street = str(properties.get("street") or "").strip()
    house = str(properties.get("housenumber") or "").strip()

    if name:
        primary = name
    elif street:
        primary = f"{street} {house}".strip()
    else:
        primary = house or str(properties.get("city") or properties.get("district") or "").strip()

    if not primary:
        return None

    context = []
    candidates = []
    if street and street.casefold() != primary.casefold():
        candidates.append(f"{street} {house}".strip() if house else street)
    candidates.extend([
        properties.get("neighbourhood"),
        properties.get("suburb"),
        properties.get("city_district"),
        properties.get("postcode"),
        properties.get("district"),
        properties.get("city"),
        properties.get("county"),
        properties.get("state"),
    ])

    for value in candidates:
        part = str(value or "").strip()
        if part and part.casefold() != primary.casefold() and part.casefold() not in {
            item.casefold() for item in context
        }:
            context.append(part)

    layer = str(properties.get("type") or "").lower()
    osm_key = str(properties.get("osm_key") or "").lower()
    kind = {
        "house": "Bino / manzil",
        "street": "Ko‘cha",
        "locality": "Mahalla / hudud",
        "district": "Tuman",
        "city": "Shahar",
        "county": "Tuman / hudud",
        "state": "Viloyat",
    }.get(layer)
    if not kind:
        kind = (
            "Bino / manzil" if osm_key == "building"
            else "Ko‘cha" if osm_key == "highway"
            else "Mo‘ljal" if osm_key in {
                "amenity", "tourism", "historic", "leisure", "shop", "healthcare",
                "office", "craft", "sport", "club", "public_transport", "railway",
                "aeroway", "natural", "man_made"
            }
            else "Joy"
        )

    coordinates = None
    geometry = feature.get("geometry") or {}
    raw_coordinates = geometry.get("coordinates") if isinstance(geometry, dict) else None
    if isinstance(raw_coordinates, (list, tuple)) and len(raw_coordinates) >= 2:
        try:
            longitude, latitude = float(raw_coordinates[0]), float(raw_coordinates[1])
            if (
                math.isfinite(latitude) and math.isfinite(longitude)
                and -90 <= latitude <= 90 and -180 <= longitude <= 180
            ):
                coordinates = [longitude, latitude]
        except (TypeError, ValueError):
            pass

    label = ", ".join([primary, *context])
    return {
        "label": label,
        "primary": primary,
        "context": ", ".join(context),
        "kind": kind,
        "coordinates": coordinates,
    }



# Prefer a named, recognizable point of interest over a road or raw house
# address. Photon returns reverse results by proximity; we calculate distance
# as well so the closest candidate in each class wins deterministically.
_LOCATION_POI_OSM_KEYS = frozenset({
    "amenity", "tourism", "historic", "leisure", "shop", "healthcare",
    "office", "craft", "sport", "club", "public_transport", "railway",
    "aeroway", "natural", "man_made", "building",
})
_LOCATION_ADMIN_LAYERS = frozenset({"locality", "district", "city", "county", "state"})


def _photon_feature_distance_km(feature, latitude, longitude):
    geometry = feature.get("geometry") or {}
    coordinates = geometry.get("coordinates") if isinstance(geometry, dict) else None
    if not isinstance(coordinates, (list, tuple)) or len(coordinates) < 2:
        return float("inf")
    try:
        point_lon, point_lat = float(coordinates[0]), float(coordinates[1])
    except (TypeError, ValueError):
        return float("inf")
    if not (
        math.isfinite(point_lat) and math.isfinite(point_lon)
        and -90 <= point_lat <= 90 and -180 <= point_lon <= 180
    ):
        return float("inf")

    earth_radius_km = 6371.0088
    lat1, lat2 = math.radians(latitude), math.radians(point_lat)
    delta_lat = lat2 - lat1
    delta_lon = math.radians(point_lon - longitude)
    haversine = (
        math.sin(delta_lat / 2) ** 2
        + math.cos(lat1) * math.cos(lat2) * math.sin(delta_lon / 2) ** 2
    )
    return 2 * earth_radius_km * math.asin(math.sqrt(min(1.0, haversine)))


def _photon_nearest_named_place(features, latitude, longitude):
    """Return the nearest named point of interest, never a road or raw address."""
    candidates = []
    for index, feature in enumerate(features or []):
        if not isinstance(feature, dict):
            continue
        properties = feature.get("properties") or {}
        if not isinstance(properties, dict):
            continue
        name = str(properties.get("name") or "").strip()
        osm_key = str(properties.get("osm_key") or "").lower()
        if not name or osm_key not in _LOCATION_POI_OSM_KEYS:
            continue
        option = _photon_location_option(feature)
        if not option:
            continue
        distance = _photon_feature_distance_km(feature, latitude, longitude)
        candidates.append((distance, index, option))

    if not candidates:
        return None
    return min(candidates, key=lambda candidate: candidate[:2])[2]


def _photon_city_or_district(features):
    """Fallback hierarchy: named city first, then named district/local area."""
    cities = []
    districts = []
    for feature in features or []:
        if not isinstance(feature, dict):
            continue
        properties = feature.get("properties") or {}
        if not isinstance(properties, dict):
            continue
        option = _photon_location_option(feature)
        name = str(properties.get("name") or "").strip()
        layer = str(properties.get("type") or "").lower()
        if option and name and layer == "city":
            cities.append(option)
        elif option and name and layer in {"district", "locality", "county"}:
            districts.append(option)

    if cities:
        return cities[0]
    if districts:
        return districts[0]

    # Photon often includes administrative names on nearby POI features instead
    # of returning separate administrative features.
    for feature in features or []:
        properties = feature.get("properties") or {} if isinstance(feature, dict) else {}
        if not isinstance(properties, dict):
            continue
        city = str(properties.get("city") or "").strip()
        if city:
            return {"label": city, "primary": city, "context": "", "kind": "Shahar"}
    for feature in features or []:
        properties = feature.get("properties") or {} if isinstance(feature, dict) else {}
        if not isinstance(properties, dict):
            continue
        district = str(properties.get("district") or properties.get("county") or "").strip()
        if district:
            return {"label": district, "primary": district, "context": "", "kind": "Tuman"}
    return None


@app.route("/location-search")
def location_search():
    query = str(request.args.get("q") or "").strip()
    if len(query) < 3:
        return jsonify({"results": []})
    if len(query) > 100:
        return jsonify({"msg": tr("jobs.location.query_too_long"), "results": []}), 400

    cache_key = " ".join(query.casefold().split())
    now = time.monotonic()
    with _LOCATION_SEARCH_CACHE_LOCK:
        cached = _LOCATION_SEARCH_CACHE.get(cache_key)
        if cached and cached[0] > now:
            _LOCATION_SEARCH_CACHE.move_to_end(cache_key)
            return jsonify({"results": cached[1], "source": "OpenStreetMap"})
        if cached:
            _LOCATION_SEARCH_CACHE.pop(cache_key, None)

    base_url = os.environ.get("LOCATION_SEARCH_URL", "https://photon.komoot.io/api/").strip()
    if not base_url:
        base_url = "https://photon.komoot.io/api/"
    separator = "&" if "?" in base_url else "?"
    search_url = base_url + separator + urlencode({
        "q": query,
        "countrycode": "UZ",
        "limit": 20,
        "lang": "uz",
    })

    geocoder_request = URLRequest(
        search_url,
        headers={
            "User-Agent": "FinJob/1.0 (+https://github.com/XudayberganovAllanazar1211/Job-Application-Loyiha)",
            "Accept": "application/json",
        },
    )

    # Public geocoding services can be briefly slow or rate-limited. Give the
    # provider a realistic timeout and retry transient failures once, while
    # keeping the total request duration bounded.
    data = None
    for attempt in range(2):
        try:
            with urlopen(geocoder_request, timeout=6.0) as response:
                data = json.loads(response.read().decode("utf-8"))
            break
        except HTTPError as error:
            status_code = error.code
            app.logger.warning(
                "Location search provider returned HTTP %s (attempt %s/2).",
                status_code,
                attempt + 1,
            )
            retryable = status_code in {408, 425, 429} or 500 <= status_code <= 599
            if attempt == 0 and retryable:
                time.sleep(0.25)
                continue
            return jsonify({
                "msg": tr("jobs.location.search_unavailable"),
                "results": [],
            }), 502
        except (URLError, TimeoutError, OSError) as error:
            app.logger.warning(
                "Location search provider connection failed (%s, attempt %s/2).",
                type(error).__name__,
                attempt + 1,
            )
            if attempt == 0:
                time.sleep(0.25)
                continue
            return jsonify({
                "msg": tr("jobs.location.search_unavailable"),
                "results": [],
            }), 502
        except (UnicodeDecodeError, ValueError) as error:
            app.logger.warning(
                "Location search provider returned invalid JSON (%s).",
                type(error).__name__,
            )
            return jsonify({
                "msg": tr("jobs.location.search_unavailable"),
                "results": [],
            }), 502

    if data is None:
        return jsonify({
            "msg": tr("jobs.location.search_unavailable"),
            "results": [],
        }), 502

    features = data.get("features") if isinstance(data, dict) else []
    results = []
    seen = set()
    for feature in features or []:
        option = _photon_location_option(feature)
        if not option:
            continue
        key = option["label"].casefold()
        if key in seen:
            continue
        seen.add(key)
        results.append(option)
        if len(results) >= 20:
            break

    with _LOCATION_SEARCH_CACHE_LOCK:
        cache_ttl = _LOCATION_SEARCH_CACHE_TTL if results else _LOCATION_SEARCH_EMPTY_CACHE_TTL
        _LOCATION_SEARCH_CACHE[cache_key] = (time.monotonic() + cache_ttl, results)
        _LOCATION_SEARCH_CACHE.move_to_end(cache_key)
        while len(_LOCATION_SEARCH_CACHE) > _LOCATION_SEARCH_CACHE_MAX:
            _LOCATION_SEARCH_CACHE.popitem(last=False)

    return jsonify({"results": results, "source": "OpenStreetMap"})



def _parse_location_coordinates(payload, fallback=(None, None)):
    latitude_raw = payload.get("location_latitude")
    longitude_raw = payload.get("location_longitude")
    has_latitude = "location_latitude" in payload
    has_longitude = "location_longitude" in payload

    if not has_latitude and not has_longitude:
        return fallback[0], fallback[1], None
    if not has_latitude or not has_longitude:
        return None, None, tr("jobs.location.coordinates_incomplete")
    if latitude_raw in (None, "") and longitude_raw in (None, ""):
        return None, None, None

    try:
        latitude = float(latitude_raw)
        longitude = float(longitude_raw)
    except (TypeError, ValueError):
        return None, None, tr("jobs.location.coordinates_invalid")

    if not math.isfinite(latitude) or not math.isfinite(longitude):
        return None, None, tr("jobs.location.coordinates_invalid")
    if not (-90 <= latitude <= 90 and -180 <= longitude <= 180):
        return None, None, tr("jobs.location.coordinates_invalid")
    return latitude, longitude, None


def _nominatim_location_label(data):
    """Build a useful place label, preferring a named building and then its address."""
    if not isinstance(data, dict):
        return ""

    address = data.get("address") or {}
    if not isinstance(address, dict):
        address = {}

    parts = []
    building_name = (
        data.get("name")
        or address.get("building")
        or address.get("amenity")
        or address.get("shop")
        or address.get("tourism")
    )
    if building_name:
        parts.append(str(building_name).strip())

    house_number = str(address.get("house_number") or "").strip()
    road = str(address.get("road") or address.get("pedestrian") or address.get("residential") or "").strip()
    street_address = " ".join(part for part in (house_number, road) if part)
    if street_address:
        parts.append(street_address)

    # Keep neighbourhood and district context before the city and region.
    for key in (
        "neighbourhood", "suburb", "city_district", "district", "county",
        "city", "town", "village", "municipality", "state_district", "state",
    ):
        value = str(address.get(key) or "").strip()
        if value and value.casefold() not in {part.casefold() for part in parts}:
            parts.append(value)

    if parts:
        return ", ".join(parts)

    # Some Nominatim results have no structured address but do provide a useful
    # display label. Never return coordinates or an invented place name.
    return str(data.get("display_name") or "").strip()


_LOCATION_REVERSE_CACHE = OrderedDict()
_LOCATION_REVERSE_CACHE_TTL = 900
_LOCATION_REVERSE_CACHE_MAX = 512


@app.route("/location-reverse")
@auth
def location_reverse():
    try:
        latitude = float(request.args.get("lat", ""))
        longitude = float(request.args.get("lon", ""))
    except (TypeError, ValueError):
        return jsonify({"msg": tr("jobs.location.coordinates_invalid")}), 400

    if not math.isfinite(latitude) or not math.isfinite(longitude):
        return jsonify({"msg": tr("jobs.location.coordinates_invalid")}), 400
    if not (-90 <= latitude <= 90 and -180 <= longitude <= 180):
        return jsonify({"msg": tr("jobs.location.coordinates_invalid")}), 400

    cache_key = (round(latitude, 5), round(longitude, 5))
    now = time.monotonic()
    with _LOCATION_SEARCH_CACHE_LOCK:
        cached = _LOCATION_REVERSE_CACHE.get(cache_key)
        if cached and cached[0] > now:
            _LOCATION_REVERSE_CACHE.move_to_end(cache_key)
            return jsonify(cached[1])
        if cached:
            _LOCATION_REVERSE_CACHE.pop(cache_key, None)

    base_url = os.environ.get("LOCATION_SEARCH_URL", "https://photon.komoot.io/api/").strip()
    base_url = base_url.rstrip("/")
    # Ask Photon specifically for named points of interest. Without these
    # repeated osm_tag filters, /reverse may return only the nearest street or
    # address even when a named shop, school, mosque, or landmark is nearby.
    poi_params = [
        ("lat", latitude),
        ("lon", longitude),
        ("lang", "uz"),
        ("radius", 5),
        ("limit", 50),
        ("distance_sort", "true"),
    ]
    poi_params.extend(("osm_tag", key) for key in sorted(_LOCATION_POI_OSM_KEYS))
    reverse_url = base_url.rsplit("/", 1)[0] + "/reverse?" + urlencode(poi_params)

    photon_failed = False
    try:
        geocoder_request = URLRequest(
            reverse_url,
            headers={
                "User-Agent": "FinJob/1.0 (+https://github.com/XudayberganovAllanazar1211/Job-Application-Loyiha)",
                "Accept": "application/json",
            },
        )
        with urlopen(geocoder_request, timeout=2.5) as response:
            data = json.loads(response.read().decode("utf-8"))
    except (HTTPError, URLError, TimeoutError, ValueError, OSError):
        data = {}
        photon_failed = True

    features = data.get("features") if isinstance(data, dict) else []
    # Prefer a nearby named POI or building; otherwise use the city/district.
    option = _photon_nearest_named_place(features, latitude, longitude)
    if not option:
        option = _photon_city_or_district(features)

    # A wider Photon lookup helps when administrative features are outside the
    # immediate POI radius. Skip it if Photon itself is unavailable.
    if not option and not photon_failed:
        wider_url = base_url.rsplit("/", 1)[0] + "/reverse?" + urlencode({
            "lat": latitude,
            "lon": longitude,
            "lang": "uz",
            "radius": 20,
            "limit": 50,
            "distance_sort": "true",
        })
        try:
            wider_request = URLRequest(
                wider_url,
                headers={
                    "User-Agent": "FinJob/1.0 (+https://github.com/XudayberganovAllanazar1211/Job-Application-Loyiha)",
                    "Accept": "application/json",
                },
            )
            with urlopen(wider_request, timeout=2.5) as response:
                wider_data = json.loads(response.read().decode("utf-8"))
            wider_features = wider_data.get("features") if isinstance(wider_data, dict) else []
            option = (
                _photon_nearest_named_place(wider_features, latitude, longitude)
                or _photon_city_or_district(wider_features)
            )
        except (HTTPError, URLError, TimeoutError, ValueError, OSError):
            option = None

    # Photon has incomplete coverage in some Uzbek districts and rural areas.
    # Nominatim is an independent OSM-backed fallback and can return buildings,
    # house numbers, streets, neighbourhoods, districts and cities.
    if not option:
        nominatim_query = urlencode({
            "format": "jsonv2",
            "lat": latitude,
            "lon": longitude,
            "zoom": 18,
            "addressdetails": 1,
            "accept-language": "uz,ru,en",
        })
        nominatim_url = f"https://nominatim.openstreetmap.org/reverse?{nominatim_query}"
        try:
            nominatim_request = URLRequest(
                nominatim_url,
                headers={
                    "User-Agent": "FinJob/1.0 (+https://github.com/XudayberganovAllanazar1211/Job-Application-Loyiha)",
                    "Accept": "application/json",
                },
            )
            with urlopen(nominatim_request, timeout=2.5) as response:
                nominatim_data = json.loads(response.read().decode("utf-8"))
            nominatim_label = _nominatim_location_label(nominatim_data)
            if nominatim_label:
                option = {"label": nominatim_label}
        except (HTTPError, URLError, TimeoutError, ValueError, OSError):
            option = None

    if not option:
        return jsonify({
            "msg": tr("jobs.location.not_found_at_point")
        }), 404

    result = {
        "msg": "ok",
        "location": option["label"],
        "latitude": latitude,
        "longitude": longitude,
    }
    with _LOCATION_SEARCH_CACHE_LOCK:
        _LOCATION_REVERSE_CACHE[cache_key] = (time.monotonic() + _LOCATION_REVERSE_CACHE_TTL, result)
        _LOCATION_REVERSE_CACHE.move_to_end(cache_key)
        while len(_LOCATION_REVERSE_CACHE) > _LOCATION_REVERSE_CACHE_MAX:
            _LOCATION_REVERSE_CACHE.popitem(last=False)
    return jsonify(result)


# -------- REVERSE GEOCODING --------
@app.route("/reverse-geocode")
@auth
def reverse_geocode():
    try:
        latitude = float(request.args.get("lat", ""))
        longitude = float(request.args.get("lon", ""))
    except (TypeError, ValueError):
        return jsonify({"msg": tr("jobs.location.position_invalid")}), 400

    if not (-90 <= latitude <= 90 and -180 <= longitude <= 180):
        return jsonify({"msg": tr("jobs.location.position_invalid")}), 400

    query = urlencode({
        "format": "jsonv2",
        "lat": latitude,
        "lon": longitude,
        "zoom": 18,
        "addressdetails": 1,
        "accept-language": "uz,ru,en",
    })
    geocoder_url = f"https://nominatim.openstreetmap.org/reverse?{query}"

    try:
        geocoder_request = URLRequest(
            geocoder_url,
            headers={
                "User-Agent": "FinJob/1.0 (+https://github.com/XudayberganovAllanazar1211/Job-Application-Loyiha)",
                "Accept": "application/json",
            },
        )
        with urlopen(geocoder_request, timeout=3.0) as response:
            data = json.loads(response.read().decode("utf-8"))
    except (HTTPError, URLError, TimeoutError, ValueError):
        return jsonify({"msg": tr("jobs.location.address_lookup_failed")}), 502

    location = str(data.get("display_name", "")).strip()
    if not location:
        return jsonify({"msg": tr("jobs.location.address_not_found")}), 404

    return jsonify({
        "msg": "ok",
        "location": location,
        "latitude": latitude,
        "longitude": longitude,
    })


@app.route("/uploads/jobs/<path:filename>")
def job_image_file(filename):
    # Job images are private: only links signed for users who can see the job work.
    if not job_image_link_is_valid(f"/uploads/jobs/{filename}", request.args.get("exp"), request.args.get("sig")):
        return jsonify({"msg": tr("jobs.images.link_expired")}), 403
    response = send_from_directory(JOB_UPLOAD_DIR, filename)
    response.headers["Cache-Control"] = "private, max-age=3600"
    return response


@app.route("/job", methods=["POST"])
@auth
def add_job():
    block_response=enforce_block("job_creation")
    if block_response: return block_response

    d, image_files, error = _read_job_request()
    if error:
        return error
    fields, error = _validate_job_fields(d)
    if error:
        return error
    location_latitude, location_longitude, coordinate_error = _parse_location_coordinates(d)
    if coordinate_error:
        return jsonify({"msg": coordinate_error}), 400
    deadline, error = _parse_deadline(d.get("deadline"))
    if error:
        return error

    prepared_images, image_error = _prepare_job_images(image_files)
    if image_error:
        return jsonify({"msg": image_error}), 400

    service_ids = fields["service_ids"]
    primary_service_id = service_ids[0] if service_ids else None
    custom_service_text = ", ".join(fields["custom_services"])
    now_time = datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")

    insert_result = db.q(
        """INSERT INTO jobs(user_id,service_id,custom_service,title,description,price,location,location_latitude,location_longitude,worker_id,status,created_at,currency,agreed_price,deadline)
           VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
        (
            request.uid,
            primary_service_id,
            custom_service_text,
            fields["title"],
            fields["description"],
            fields["price"],
            fields["location"],
            location_latitude,
            location_longitude,
            None,
            "active",
            now_time,
            fields["currency"],
            None,
            deadline,
        ),
    )
    job_id = insert_result.lastrowid
    insert_result.close()

    _save_job_services(job_id, service_ids, fields["custom_services"])
    image_urls = _store_job_images(job_id, prepared_images, 0, now_time)

    notify_matching_users(job_id, fields["title"], request.uid)
    return jsonify({"msg": "ok", "id": job_id, "images": [sign_job_image_url(url) for url in image_urls]})


@app.route("/job/<int:job_id>", methods=["PATCH"])
@auth
def update_job(job_id):
    block_response=enforce_block("job_creation")
    if block_response: return block_response

    job = db.q(
        "SELECT user_id, status, title, description, price, location, deadline, location_latitude, location_longitude FROM jobs WHERE id=?",
        (job_id,),
    ).fetchone()
    if not job or job[0] != request.uid:
        return jsonify({"msg": tr("jobs.not_found")}), 404
    if job[1] != "active":
        return jsonify({"msg": tr("jobs.edit.not_active")}), 409
    old_title, old_description, old_price, old_location = job[2], job[3], job[4], job[5]
    old_deadline = job[6] or None
    old_location_latitude, old_location_longitude = job[7], job[8]
    old_services = _job_service_labels(job_id)

    d, image_files, error = _read_job_request()
    if error:
        return error
    fields, error = _validate_job_fields(d)
    if error:
        return error
    location_fallback = (old_location_latitude, old_location_longitude) if fields["location"] == (old_location or "") else (None, None)
    location_latitude, location_longitude, coordinate_error = _parse_location_coordinates(
        d, fallback=location_fallback
    )
    if coordinate_error:
        return jsonify({"msg": coordinate_error}), 400
    # Omitting "deadline" keeps the current one; an empty value clears it.
    if "deadline" in d:
        deadline, error = _parse_deadline(d.get("deadline"), current=old_deadline)
        if error:
            return error
    else:
        deadline = old_deadline

    current_images = _job_image_urls(job_id)
    keep_images = d.get("keep_images", current_images)
    if not isinstance(keep_images, list):
        return jsonify({"msg": tr("jobs.images.bad_list")}), 400
    kept = []
    for url in (strip_job_image_signature(item) for item in keep_images):
        if url in current_images and url not in kept:
            kept.append(url)

    image_files = [f for f in image_files if f and f.filename]
    if len(kept) + len(image_files) > MAX_JOB_IMAGES:
        return jsonify({"msg": tr("jobs.images.too_many", count=MAX_JOB_IMAGES)}), 400
    prepared_images, image_error = _prepare_job_images(image_files)
    if image_error:
        return jsonify({"msg": image_error}), 400

    service_ids = fields["service_ids"]
    removed = [url for url in current_images if url not in kept]
    price_changed = float(old_price or 0) != float(fields["price"])
    deadline_changed = (old_deadline or None) != (deadline or None)
    content_changed = (
        price_changed
        or deadline_changed
        or (old_title or "") != fields["title"]
        or (old_description or "") != fields["description"]
        or (old_location or "") != fields["location"]
        or old_location_latitude != location_latitude
        or old_location_longitude != location_longitude
        or bool(removed)
        or bool(prepared_images)
        or kept != current_images
    )
    now_time = datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")

    result = db.q(
        """UPDATE jobs SET service_id=?, custom_service=?, title=?, description=?, price=?, location=?,
                  location_latitude=?, location_longitude=?, currency=?,
                  deadline=?, edited_at=CASE WHEN ? THEN ? ELSE edited_at END
           WHERE id=? AND user_id=? AND status='active'""",
        (
            service_ids[0] if service_ids else None,
            ", ".join(fields["custom_services"]),
            fields["title"],
            fields["description"],
            fields["price"],
            fields["location"],
            location_latitude,
            location_longitude,
            fields["currency"],
            deadline,
            1 if content_changed else 0,
            now_time,
            job_id,
            request.uid,
        ),
    )
    updated = result.rowcount
    result.close()
    if updated != 1:
        # The job was taken (or changed) between the check above and this update.
        return jsonify({"msg": tr("jobs.edit.status_changed")}), 409

    _save_job_services(job_id, service_ids, fields["custom_services"])
    if _job_service_labels(job_id) != old_services:
        content_changed = True
        db.q("UPDATE jobs SET edited_at=? WHERE id=?", (now_time, job_id)).close()

    for url in removed:
        db.q("DELETE FROM job_images WHERE job_id=? AND url=?", (job_id, url)).close()
    for position, url in enumerate(kept):
        db.q("UPDATE job_images SET position=? WHERE job_id=? AND url=?", (position, job_id, url)).close()
    _store_job_images(job_id, prepared_images, len(kept), now_time)
    for url in removed:
        _remove_stored_upload(url, "/uploads/jobs/", JOB_UPLOAD_DIR)

    notified = 0
    if content_changed:
        # One text per combination of what changed: jobs.notify.job_edited[_price][_deadline|_deadline_removed].
        notification_key = "jobs.notify.job_edited"
        notification_params = {"title": fields["title"]}
        if price_changed:
            notification_key += "_price"
            notification_params.update(old_price=_amount(old_price), new_price=_amount(fields["price"]))
        if deadline_changed:
            notification_key += "_deadline" if deadline else "_deadline_removed"
            if deadline:
                notification_params["deadline"] = deadline
        bidders = db.q(
            "SELECT DISTINCT worker_id FROM job_proposals WHERE job_id=? AND status='pending'",
            (job_id,),
        ).fetchall()
        for (bidder_id,) in bidders:
            notify(bidder_id, "job_edited", notification_key, job_link(job_id), **notification_params)
            notified += 1

    return jsonify({
        "msg": "ok",
        "id": job_id,
        "images": [sign_job_image_url(url) for url in _job_image_urls(job_id)],
        "edited": content_changed,
        "notified_bidders": notified,
    })


@app.route("/jobs")
@optional_auth
def get_jobs():
    if request.uid is not None:
        block_response=enforce_block("full")
        if block_response: return block_response
    maybe_run_deadline_sweep()

    # Visitors (no account) see open, unexpired jobs only and never the exact map position.
    # uid 0 never matches a real user, so the owner/worker branches below stay closed for them.
    viewer_id = request.uid if request.uid is not None else 0
    r = db.q(
        """
        SELECT j.id, j.title, COALESCE(j.agreed_price, j.price) as price, j.currency, j.location, j.status, j.user_id, j.worker_id,
               w.first_name, w.last_name, w.username,
               j.description, j.service_id,
               (SELECT COUNT(*) FROM job_proposals jp WHERE jp.job_id=j.id AND jp.status='pending') as proposal_count,
               COALESCE(
                   (SELECT GROUP_CONCAT(
                       CASE WHEN js.service_id IS NOT NULL THEN ss.name ELSE js.custom_service END,
                       ', '
                   )
                    FROM job_services js
                    LEFT JOIN services ss ON js.service_id = ss.id
                    WHERE js.job_id = j.id),
                   COALESCE(NULLIF(s.name, ''), j.custom_service)
               ) as service_name,
               j.created_at, j.owner_finished, j.worker_finished,
               c.first_name as creator_first, c.last_name as creator_last, c.username as creator_username,
               (SELECT ji.url FROM job_images ji WHERE ji.job_id = j.id ORDER BY ji.position, ji.id LIMIT 1) as image_url,
               (SELECT COUNT(*) FROM job_images ji WHERE ji.job_id = j.id) as image_count,
               j.edited_at, j.deadline,
               EXISTS(SELECT 1 FROM ratings rt WHERE rt.job_id = j.id AND rt.from_user = ?) as rated_by_me, j.location_latitude, j.location_longitude
        FROM jobs j
        LEFT JOIN users w ON j.worker_id = w.id
        LEFT JOIN users c ON j.user_id = c.id
        LEFT JOIN services s ON j.service_id = s.id
        WHERE (
               j.status = 'active'
               AND (j.deadline IS NULL OR j.deadline = '' OR j.deadline >= ? OR j.user_id = ?)
           )
           OR (
               j.status IN ('payment_pending', 'accepted', 'pending_finish', 'finished')
               AND (j.user_id = ? OR j.worker_id = ?)
           )
        ORDER BY j.id DESC
    """,
        (viewer_id, _today_iso(), viewer_id, viewer_id, viewer_id),
    ).fetchall()

    jobs = rows(
        r,
        [
            "id",
            "title",
            "price",
            "currency",
            "location",
            "status",
            "user_id",
            "worker_id",
            "worker_first",
            "worker_last",
            "worker_username",
            "description",
            "service_id",
            "proposal_count",
            "service_name",
            "created_at",
            "owner_finished",
            "worker_finished",
            "creator_first",
            "creator_last",
            "creator_username",
            "image_url",
            "image_count",
            "edited_at",
            "deadline",
            "rated_by_me",
            "location_latitude",
            "location_longitude",
        ],
    )

    images_by_job = {}
    for image_job_id, image_url in db.q(
        """SELECT ji.job_id, ji.url FROM job_images ji
           JOIN jobs j ON j.id = ji.job_id
           WHERE j.status = 'active'
              OR (
                  j.status IN ('payment_pending', 'accepted', 'pending_finish', 'finished')
                  AND (j.user_id = ? OR j.worker_id = ?)
              )
           ORDER BY ji.job_id, ji.position, ji.id""",
        (viewer_id, viewer_id),
    ).fetchall():
        images_by_job.setdefault(image_job_id, []).append(image_url)
    for job in jobs:
        job["images"] = [sign_job_image_url(url) for url in images_by_job.get(job["id"], [])]
        job["image_url"] = sign_job_image_url(job["image_url"]) if job["image_url"] else job["image_url"]
        job["is_expired"] = job["status"] == "active" and _deadline_passed(job["deadline"])
        job["rated_by_me"] = bool(job["rated_by_me"])
        if request.uid is None:
            _strip_private_job_fields(job)

    response = jsonify(jobs)
    if request.uid is None:
        response.headers["Cache-Control"] = "no-store"
    return response


def _strip_private_job_fields(job):
    """Fields a visitor without an account does not get: the exact map point and who works on it."""
    job["location_latitude"] = None
    job["location_longitude"] = None
    job["worker_id"] = None
    job["worker_first"] = None
    job["worker_last"] = None
    job["worker_username"] = None
    job["rated_by_me"] = False

@app.route("/jobs/<int:job_id>")
@optional_auth
def get_job_detail(job_id):
    viewer_id = request.uid if request.uid is not None else 0
    r = db.q(
        """
        SELECT j.id, j.title, COALESCE(j.agreed_price, j.price) as price, j.currency, j.location, j.status, j.user_id, j.worker_id,
               u.first_name, u.last_name, u.username, j.description, j.service_id,
               (SELECT COUNT(*) FROM job_proposals jp WHERE jp.job_id=j.id AND jp.status='pending') as proposal_count,
               COALESCE(
                   (SELECT GROUP_CONCAT(
                       CASE WHEN js.service_id IS NOT NULL THEN ss.name ELSE js.custom_service END,
                       ', '
                   )
                    FROM job_services js
                    LEFT JOIN services ss ON js.service_id = ss.id
                    WHERE js.job_id = j.id),
                   COALESCE(NULLIF(s.name, ''), j.custom_service)
               ) as service_name,
               j.created_at,
               j.owner_finished, j.worker_finished,
               c.first_name as creator_first, c.last_name as creator_last, c.username as creator_username,
               j.edited_at, j.deadline, j.location_latitude, j.location_longitude
        FROM jobs j
        LEFT JOIN users u ON j.worker_id = u.id
        LEFT JOIN users c ON j.user_id = c.id
        LEFT JOIN services s ON j.service_id = s.id
        WHERE j.id = ?
          AND j.status != 'blocked' AND (j.status = 'active' OR j.user_id = ? OR j.worker_id = ?)
    """,
        (job_id, viewer_id, viewer_id),
    ).fetchone()

    if not r:
        return jsonify({"msg": tr("jobs.not_found")}), 404
    if request.uid is None and _deadline_passed(r[22]):
        return jsonify({"msg": tr("jobs.not_found")}), 404

    job = {
        "id": r[0],
        "title": r[1],
        "price": r[2],
        "currency": r[3],
        "location": r[4],
        "status": r[5],
        "user_id": r[6],
        "worker_id": r[7],
        "worker_first": r[8],
        "worker_last": r[9],
        "worker_username": r[10],
        "description": r[11],
        "service_id": r[12],
        "proposal_count": r[13],
        "service_name": r[14],
        "created_at": r[15],
        "owner_finished": r[16],
        "worker_finished": r[17],
        "creator_first": r[18],
        "creator_last": r[19],
        "creator_username": r[20],
        "edited_at": r[21],
        "deadline": r[22],
        "location_latitude": r[23],
        "location_longitude": r[24],
        "is_expired": r[5] == "active" and _deadline_passed(r[22]),
        "images": [sign_job_image_url(url) for url in _job_image_urls(r[0])],
        "service_ids": [
            row[0]
            for row in db.q(
                "SELECT service_id FROM job_services WHERE job_id=? AND service_id IS NOT NULL ORDER BY id",
                (r[0],),
            ).fetchall()
        ],
        "custom_services": [
            row[0]
            for row in db.q(
                "SELECT custom_service FROM job_services WHERE job_id=? AND service_id IS NULL AND custom_service!='' ORDER BY id",
                (r[0],),
            ).fetchall()
        ],
    }
    if request.uid is None:
        _strip_private_job_fields(job)
        job.pop("rated_by_me", None)
    response = jsonify(job)
    if request.uid is None:
        response.headers["Cache-Control"] = "no-store"
    return response



@app.route("/jobs/<int:job_id>/proposals", methods=["GET", "POST"])
@auth
def job_proposals(job_id):
    block_response=enforce_block("full") if request.method=="GET" else enforce_block("proposal")
    if block_response: return block_response

    
    job = db.q(
        "SELECT user_id, worker_id, status, price, title, deadline FROM jobs WHERE id=?",
        (job_id,),
    ).fetchone()
    if not job:
        return jsonify({"msg": tr("jobs.not_found")}), 404

    owner_id, assigned_worker_id, job_status, job_price, job_title, job_deadline = job

    if request.method == "GET":
        if request.uid == owner_id:
            items = db.q(
                """SELECT p.id,p.job_id,p.worker_id,p.price,p.deadline,p.message,p.status,p.created_at,p.updated_at,
                          u.username,u.first_name,u.last_name,u.average_rating
                   FROM job_proposals p
                   JOIN users u ON u.id=p.worker_id
                   WHERE p.job_id=?
                   ORDER BY CASE WHEN p.status='pending' THEN 0 ELSE 1 END, p.created_at DESC""",
                (job_id,),
            ).fetchall()
        elif job_status == "active" or request.uid == assigned_worker_id:
            items = db.q(
                """SELECT p.id,p.job_id,p.worker_id,p.price,p.deadline,p.message,p.status,p.created_at,p.updated_at,
                          u.username,u.first_name,u.last_name,u.average_rating
                   FROM job_proposals p
                   JOIN users u ON u.id=p.worker_id
                   WHERE p.job_id=? AND p.worker_id=?
                   ORDER BY p.created_at DESC""",
                (job_id, request.uid),
            ).fetchall()
        else:
            return jsonify({"msg": tr("jobs.forbidden")}), 403

        return jsonify([
            {
                "id": x[0], "job_id": x[1], "worker_id": x[2], "price": float(x[3]),
                "deadline": x[4], "message": x[5], "status": x[6],
                "created_at": x[7], "updated_at": x[8], "username": x[9],
                "first_name": x[10] or "", "last_name": x[11] or "",
                "average_rating": float(x[12] or 0),
            }
            for x in items
        ])

    if request.uid == owner_id:
        return jsonify({"msg": tr("jobs.proposal.own_job")}), 400
    if job_status != "active" or assigned_worker_id is not None:
        return jsonify({"msg": tr("jobs.proposal.job_closed")}), 409
    if _deadline_passed(job_deadline):
        return jsonify({"msg": tr("jobs.proposal.job_expired")}), 409

    data = request.json or {}
    try:
        proposal_price = float(data.get("price"))
    except (TypeError, ValueError):
        return jsonify({"msg": tr("jobs.proposal.price_invalid")}), 400
    if not math.isfinite(proposal_price) or proposal_price <= 0 or proposal_price > 100000000000:
        return jsonify({"msg": tr("jobs.proposal.price_range")}), 400

    deadline = str(data.get("deadline", "")).strip()
    message = str(data.get("message", "")).strip()
    if not deadline or len(deadline) > 64:
        return jsonify({"msg": tr("jobs.proposal.deadline_required")}), 400
    if len(message) > 3000:
        return jsonify({"msg": tr("jobs.proposal.message_too_long")}), 400

    existing = db.q(
        "SELECT id,status FROM job_proposals WHERE job_id=? AND worker_id=?",
        (job_id, request.uid),
    ).fetchone()
    now_time = datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")

    if existing and existing[1] in ("accepted", "pending"):
        return jsonify({"msg": tr("jobs.proposal.already_sent")}), 409

    if existing:
        result = db.q(
            """UPDATE job_proposals
               SET price=?,deadline=?,message=?,status='pending',updated_at=?
               WHERE id=?""",
            (proposal_price, deadline, message, now_time, existing[0]),
        )
    else:
        try:
            result = db.q(
                """INSERT INTO job_proposals(job_id,worker_id,price,deadline,message,status,created_at,updated_at)
                   VALUES(?,?,?,?,?,?,?,?)""",
                (job_id, request.uid, proposal_price, deadline, message, "pending", now_time, now_time),
            )
        except sqlite3.IntegrityError:
            return jsonify({"msg": tr("jobs.proposal.already_sent")}), 409
    proposal_id = result.lastrowid
    result.close()

    notify(
        owner_id,
        "new_proposal",
        "jobs.notify.new_proposal",
        job_link(job_id),
        title=job_title,
        amount=_amount(proposal_price),
    )
    return jsonify({"msg": tr("jobs.proposal.sent"), "proposal_id": proposal_id}), 201


@app.route("/proposals/<int:proposal_id>", methods=["PATCH", "DELETE"])
@auth
def update_proposal(proposal_id):
    proposal = db.q(
        """SELECT p.id,p.job_id,p.worker_id,p.price,j.user_id,j.worker_id,j.status,j.title
           FROM job_proposals p JOIN jobs j ON j.id=p.job_id WHERE p.id=?""",
        (proposal_id,),
    ).fetchone()
    if not proposal:
        return jsonify({"msg": tr("jobs.proposal.not_found")}), 404

    _, job_id, proposal_worker_id, proposal_price, owner_id, assigned_worker_id, job_status, job_title = proposal
    action = "withdraw" if request.method == "DELETE" else str((request.json or {}).get("action", "")).strip().lower()

    if action == "withdraw":
        if request.uid != proposal_worker_id:
            return jsonify({"msg": tr("jobs.proposal.withdraw_not_owner")}), 403
        if job_status != "active":
            return jsonify({"msg": tr("jobs.proposal.cannot_withdraw")}), 409
        result = db.q(
            "UPDATE job_proposals SET status='withdrawn',updated_at=? WHERE id=? AND status='pending'",
            (datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S"), proposal_id),
        )
        withdrawn = result.rowcount
        result.close()
        if withdrawn != 1:
            return jsonify({"msg": tr("jobs.proposal.not_pending")}), 409
        return jsonify({"msg": tr("jobs.proposal.withdrawn")})

    if action == "edit":
        block_response = enforce_block("proposal")
        if block_response:
            return block_response
        if request.uid != proposal_worker_id:
            return jsonify({"msg": tr("jobs.proposal.edit_not_owner")}), 403
        if job_status != "active" or assigned_worker_id is not None:
            return jsonify({"msg": tr("jobs.proposal.cannot_edit")}), 409

        proposal_data = request.json or {}
        try:
            edited_price = float(proposal_data.get("price"))
        except (TypeError, ValueError):
            return jsonify({"msg": tr("jobs.proposal.price_invalid")}), 400
        if not math.isfinite(edited_price) or edited_price <= 0 or edited_price > 100000000000:
            return jsonify({"msg": tr("jobs.proposal.price_range")}), 400

        edited_deadline = str(proposal_data.get("deadline", "")).strip()
        edited_message = str(proposal_data.get("message", "")).strip()
        if not edited_deadline or len(edited_deadline) > 64:
            return jsonify({"msg": tr("jobs.proposal.deadline_required")}), 400
        if len(edited_message) > 3000:
            return jsonify({"msg": tr("jobs.proposal.message_too_long")}), 400

        now_time = datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        result = db.q(
            """UPDATE job_proposals
               SET price=?,deadline=?,message=?,updated_at=?
               WHERE id=? AND worker_id=? AND status='pending'""",
            (edited_price, edited_deadline, edited_message, now_time, proposal_id, request.uid),
        )
        updated = result.rowcount
        result.close()
        if updated != 1:
            return jsonify({"msg": tr("jobs.proposal.edit_not_pending")}), 409

        notify(
            owner_id,
            "proposal_updated",
            "jobs.notify.proposal_updated",
            job_link(job_id),
            title=job_title,
            amount=_amount(edited_price),
        )
        return jsonify({"msg": tr("jobs.proposal.updated"), "proposal_id": proposal_id})

    if request.uid != owner_id:
        return jsonify({"msg": tr("jobs.proposal.owner_only")}), 403
    if action not in ("accept", "reject"):
        return jsonify({"msg": tr("jobs.proposal.bad_action")}), 400

    if action == "reject":
        result = db.q(
            "UPDATE job_proposals SET status='rejected',updated_at=? WHERE id=? AND status='pending'",
            (datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S"), proposal_id),
        )
        if result.rowcount != 1:
            result.close()
            return jsonify({"msg": tr("jobs.proposal.not_pending")}), 409
        result.close()
        notify(
            proposal_worker_id,
            "proposal_rejected",
            "jobs.notify.proposal_rejected",
            job_link(job_id),
            title=job_title,
        )
        return jsonify({"msg": tr("jobs.proposal.rejected")})

    if job_status != "active" or assigned_worker_id is not None:
        return jsonify({"msg": tr("jobs.proposal.worker_already_assigned")}), 409

    # The client may already have paid (the payment stays protected after a worker was removed).
    # That payment then belongs to the new worker, so only an offer for the same amount can be taken.
    held_payment = db.q(
        "SELECT id,amount FROM payments WHERE job_id=? AND status='held' ORDER BY id DESC LIMIT 1",
        (job_id,),
    ).fetchone()
    if held_payment and abs(float(held_payment[1] or 0) - float(proposal_price)) >= 0.01:
        return jsonify({
            "msg": tr("jobs.proposal.price_differs_from_paid", amount=_amount(held_payment[1])),
            "code": "price_differs_from_paid",
        }), 409
    new_status = "accepted" if held_payment else "payment_pending"

    conn = db.get_connection()
    try:
        cur = conn.cursor()
        pending = cur.execute(
            "SELECT status FROM job_proposals WHERE id=?",
            (proposal_id,),
        ).fetchone()
        if not pending or pending[0] != "pending":
            conn.rollback()
            return jsonify({"msg": tr("jobs.proposal.not_pending")}), 409

        cur.execute(
            """UPDATE jobs
               SET worker_id=?,status=?,agreed_price=?,
                   finished_at=NULL,owner_finished=0,worker_finished=0
               WHERE id=? AND status='active' AND worker_id IS NULL""",
            (proposal_worker_id, new_status, float(proposal_price), job_id),
        )
        if cur.rowcount != 1:
            conn.rollback()
            return jsonify({"msg": tr("jobs.proposal.assign_conflict")}), 409
        if held_payment:
            cur.execute(
                "UPDATE payments SET payee_id=? WHERE id=? AND status='held'",
                (proposal_worker_id, held_payment[0]),
            )
            if cur.rowcount != 1:
                conn.rollback()
                return jsonify({"msg": tr("jobs.proposal.assign_conflict")}), 409

        now = datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        closed_bidders = [
            row[0]
            for row in cur.execute(
                "SELECT worker_id FROM job_proposals WHERE job_id=? AND id!=? AND status='pending'",
                (job_id, proposal_id),
            ).fetchall()
        ]
        cur.execute("UPDATE job_proposals SET status='accepted',updated_at=? WHERE id=?", (now, proposal_id))
        cur.execute(
            "UPDATE job_proposals SET status='rejected',updated_at=? WHERE job_id=? AND id!=? AND status='pending'",
            (now, job_id, proposal_id),
        )
        conn.commit()
    except Exception:
        conn.rollback()
        return jsonify({"msg": tr("jobs.proposal.accept_failed")}), 500
    finally:
        conn.close()

    if held_payment:
        notify(
            proposal_worker_id,
            "payment_held",
            "jobs.notify.payment_held",
            job_link(job_id),
            title=job_title,
            amount=_amount(held_payment[1]),
        )
    else:
        notify(
            proposal_worker_id,
            "proposal_accepted",
            "jobs.notify.proposal_accepted",
            f"/payments/job/{job_id}",
            title=job_title,
            amount=_amount(proposal_price),
        )
    # Other bidders' offers were closed automatically; tell them instead of leaving them waiting.
    for bidder_id in closed_bidders:
        notify(
            bidder_id,
            "proposal_rejected",
            "jobs.notify.proposal_closed",
            job_link(job_id),
            title=job_title,
        )
    return jsonify({
        "msg": tr("jobs.proposal.accepted"),
        "worker_id": proposal_worker_id,
        "price": float(proposal_price),
        "status": new_status,
    })

@app.route("/accept_job", methods=["POST"])
@auth
def accept():
    block_response=enforce_block("job_accept")
    if block_response: return block_response

    
    d = request.json or {}
    job_id = d.get("job_id")
    if not job_id:
        return jsonify({"msg": tr("jobs.id_missing")}), 400

    try:
        job_id = int(job_id)
    except (TypeError, ValueError):
        return jsonify({"msg": tr("jobs.id_invalid")}), 400

    job = db.q("SELECT user_id, status, worker_id, title, deadline FROM jobs WHERE id=?", (job_id,)).fetchone()
    if not job:
        return jsonify({"msg": tr("jobs.not_found")}), 404
    if job[0] == request.uid:
        return jsonify({"msg": tr("jobs.accept.own_job")}), 400
    if job[1] != "active":
        return jsonify({"msg": tr("jobs.accept.not_available")}), 409
    if _deadline_passed(job[4]):
        return jsonify({"msg": tr("jobs.accept.expired")}), 409
    if job[2] is not None:
        return jsonify({"msg": tr("jobs.accept.already_taken")}), 409

    # Taking the job and moving an already held payment to the new worker happen in one transaction,
    # so a payment can never stay assigned to a worker who no longer has the job.
    conn = db.get_connection()
    try:
        cur = conn.cursor()
        cur.execute("BEGIN IMMEDIATE")
        held_payment = cur.execute(
            "SELECT payment_uuid,status,amount FROM payments WHERE job_id=? AND status='held' ORDER BY id DESC LIMIT 1",
            (job_id,),
        ).fetchone()
        if held_payment:
            current_price = cur.execute(
                "SELECT COALESCE(agreed_price,price) FROM jobs WHERE id=?", (job_id,)
            ).fetchone()
            # The worker must be paid what the listing shows: refuse if the client changed the price
            # after paying (the held amount is what would actually be released).
            if not current_price or abs(float(current_price[0] or 0) - float(held_payment[2] or 0)) > 0.001:
                conn.rollback()
                return jsonify({"msg": tr("jobs.proposal.price_differs_from_paid")}), 409
            cur.execute(
                "UPDATE jobs SET worker_id=?,status='accepted',finished_at=NULL WHERE id=? AND status='active' AND worker_id IS NULL AND user_id!=?",
                (request.uid, job_id, request.uid),
            )
        else:
            cur.execute(
                "UPDATE jobs SET worker_id=?,status='payment_pending' WHERE id=? AND status='active' AND worker_id IS NULL AND user_id!=?",
                (request.uid, job_id, request.uid),
            )
        if cur.rowcount != 1:
            conn.rollback()
            return jsonify({"msg": tr("jobs.accept.already_taken")}), 409
        if held_payment:
            cur.execute(
                "UPDATE payments SET payee_id=? WHERE job_id=? AND status='held'",
                (request.uid, job_id),
            )
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()

    pending_proposals = db.q(
        "SELECT worker_id FROM job_proposals WHERE job_id=? AND status='pending' AND worker_id!=?",
        (job_id, request.uid),
    ).fetchall()
    now_proposal_time = datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    # The accepting worker's own pending offer is superseded by taking the job at its listed price.
    db.q(
        "UPDATE job_proposals SET status='withdrawn',updated_at=? WHERE job_id=? AND worker_id=? AND status='pending'",
        (now_proposal_time, job_id, request.uid),
    ).close()
    db.q(
        "UPDATE job_proposals SET status='rejected',updated_at=? WHERE job_id=? AND status='pending'",
        (now_proposal_time, job_id),
    ).close()
    for proposal_worker_id in [row[0] for row in pending_proposals]:
        notify(
            proposal_worker_id,
            "proposal_rejected",
            "jobs.notify.proposal_closed_taken",
            job_link(job_id),
            title=job[3],
        )

    if held_payment:
        notify(
            job[0],
            "worker_changed",
            "jobs.notify.worker_changed",
            job_link(job_id),
            title=job[3],
        )
        notify(
            request.uid,
            "payment_held",
            "jobs.notify.payment_held",
            job_link(job_id),
            title=job[3],
            amount=_amount(held_payment[2]),
        )
    else:
        notify(
            job[0],
            "job_accepted",
            "jobs.notify.job_accepted",
            f"/payments/job/{job_id}",
            title=job[3],
        )
    return jsonify({"msg": "ok"})
@app.route("/cancel_worker", methods=["POST"])
@auth
def cancel_worker():
    d = request.json or {}
    job_id = d.get("job_id")

    if not job_id:
        return jsonify({"msg": tr("jobs.id_missing")}), 400

    try:
        job_id = int(job_id)
    except (TypeError, ValueError):
        return jsonify({"msg": tr("jobs.id_invalid")}), 400

    job = db.q("SELECT user_id, worker_id, status, title FROM jobs WHERE id=?", (job_id,)).fetchone()
    if not job:
        return jsonify({"msg": tr("jobs.not_found")}), 404

    if job[0] != request.uid:
        return jsonify({"msg": tr("jobs.cancel_worker.owner_only")}), 403

    if job[1] is None:
        return jsonify({"msg": tr("jobs.cancel_worker.no_worker")}), 400

    if job[2] not in ("payment_pending", "accepted"):
        return jsonify({"msg": tr("jobs.cancel_worker.wrong_status")}), 400

    held_payment = None
    attachment_urls_to_remove = []
    conn = db.get_connection()
    cursor = conn.cursor()
    try:
        # Lock first, then look for a held payment: a payment provider callback must not turn a pending
        # payment into a held one between this check and the clean-up below.
        cursor.execute("BEGIN IMMEDIATE")
        held_payment = cursor.execute(
            "SELECT payment_uuid,status,amount FROM payments WHERE job_id=? AND status='held' ORDER BY id DESC LIMIT 1",
            (job_id,),
        ).fetchone()
        attachment_urls_to_remove = [
            row[0]
            for row in cursor.execute(
                "SELECT attachment_url FROM messages WHERE job_id=? AND attachment_url!=''",
                (job_id,),
            ).fetchall()
            if row[0]
        ]
        # A price agreed with the removed worker no longer applies unless the client already paid it:
        # the protected payment then defines the price for whoever takes the job next.
        cursor.execute(
            """UPDATE jobs SET worker_id=NULL, status='active', finished_at=NULL, owner_finished=0, worker_finished=0,
                   agreed_price=?
               WHERE id=? AND user_id=? AND status IN ('payment_pending','accepted')""",
            (float(held_payment[2]) if held_payment else None, job_id, request.uid),
        )
        if cursor.rowcount != 1:
            conn.rollback()
            return jsonify({"msg": tr("jobs.status_changed_retry")}), 409

        cursor.execute("DELETE FROM messages WHERE job_id=?", (job_id,))
        if not held_payment:
            # Only payments that never took money are removed; held, released or refunded ones are kept.
            cursor.execute("DELETE FROM payments WHERE job_id=? AND status IN ('pending','failed')", (job_id,))
        # Close the removed worker's accepted offer so the job is open again and they could bid anew.
        cursor.execute(
            "UPDATE job_proposals SET status='rejected',updated_at=? WHERE job_id=? AND worker_id=? AND status='accepted'",
            (datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S"), job_id, job[1]),
        )
        conn.commit()
    except Exception:
        conn.rollback()
        return jsonify({"msg": tr("jobs.cancel_worker.failed")}), 500
    finally:
        conn.close()

    for attachment_url in attachment_urls_to_remove:
        _remove_stored_upload(attachment_url, "/uploads/chat/", CHAT_UPLOAD_DIR)

    # Always tell the removed worker; previously they were only notified when a payment was held.
    notify(
        job[1],
        "worker_removed",
        "jobs.notify.worker_removed_paid" if held_payment else "jobs.notify.worker_removed",
        job_link(job_id),
        title=job[3],
    )
    return jsonify({"msg": "ok", "status": "active", "payment_waiting": bool(held_payment)})
@app.route("/finish_job", methods=["POST"])
@auth
def finish():
    d = request.json or {}
    job_id = d.get("job_id")
    if not job_id:
        return jsonify({"msg": tr("jobs.id_missing")}), 400
    try:
        job_id = int(job_id)
    except (TypeError, ValueError):
        return jsonify({"msg": tr("jobs.id_invalid")}), 400
    job = db.q("SELECT user_id,worker_id,status,owner_finished,worker_finished,title FROM jobs WHERE id=?", (job_id,)).fetchone()
    if not job:
        return jsonify({"msg": tr("jobs.not_found")}), 404
    owner_id, worker_id, status, owner_finished, worker_finished, title = job
    if request.uid not in (owner_id, worker_id):
        return jsonify({"msg": tr("jobs.finish.not_participant")}), 403
    if not worker_id:
        return jsonify({"msg": tr("jobs.finish.no_worker")}), 400
    if status != "accepted":
        return jsonify({"msg": tr("jobs.finish.not_ready")}), 400

    conn = db.get_connection()
    try:
        cur = conn.cursor()
        if request.uid == owner_id:
            cur.execute("UPDATE jobs SET owner_finished=1 WHERE id=? AND status='accepted'", (job_id,))
        else:
            cur.execute("UPDATE jobs SET worker_finished=1 WHERE id=? AND status='accepted'", (job_id,))
        state = cur.execute("SELECT owner_finished,worker_finished FROM jobs WHERE id=?", (job_id,)).fetchone()
        both_finished = bool(state and state[0] and state[1])
        if both_finished:
            now_time = datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")
            cur.execute("UPDATE jobs SET status='finished',finished_at=? WHERE id=? AND status='accepted'", (now_time, job_id))
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()

    if both_finished:
        release_payment = app.config.get("FINJOB_RELEASE_PAYMENT")
        if release_payment:
            ok, message, data = release_payment(job_id)
            if not ok:
                db.q("UPDATE jobs SET status='accepted',finished_at=NULL,owner_finished=0,worker_finished=0 WHERE id=? AND status='finished'", (job_id,)).close()
                return jsonify({"msg": message}), 400
        notify(owner_id, "job_finished", "jobs.notify.job_finished_owner", job_link(job_id), title=title)
        notify(worker_id, "job_finished", "jobs.notify.job_finished_worker", "/payments", title=title)
        return jsonify({"msg": "ok", "finished": True})

    other_id = worker_id if request.uid == owner_id else owner_id
    notify(request.uid, "job_finish_requested", "jobs.notify.finish_marked", job_link(job_id), title=title)
    notify(other_id, "job_finish_requested", "jobs.notify.finish_requested", job_link(job_id), title=title)
    return jsonify({"msg": "waiting", "finished": False})
