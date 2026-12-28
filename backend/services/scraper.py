"""
Product URL scraper service.

Objective:
  Fetches a furniture/product webpage and extracts the product name, price,
  currency, W×D×H dimensions, best primary product image URL, and a filtered
  list of candidate product image URLs (skipping logos, icons, SVGs, and banners).
"""
from __future__ import annotations

import json
import re
from typing import Any
from urllib.parse import urljoin

import httpx
from bs4 import BeautifulSoup

UNIT_TO_METERS = {
    "mm": 0.001,
    "cm": 0.01,
    "m": 1.0,
    "in": 0.0254,
    "inch": 0.0254,
    "inches": 0.0254,
    '"': 0.0254,
    "ft": 0.3048,
    "feet": 0.3048,
    "foot": 0.3048,
    "'": 0.3048,
}

# Match patterns like "210 x 95 x 82 cm" or "82.5\" W x 36\" D x 30\" H"
DIM_TRIPLET_RE = re.compile(
    r"(\d+(?:\.\d+)?)\s*(mm|cm|m|in|inch|inches|\"|ft)?\s*(?:W|w|width|L|l|length)?\s*"
    r"[x×X]\s*"
    r"(\d+(?:\.\d+)?)\s*(mm|cm|m|in|inch|inches|\"|ft)?\s*(?:D|d|depth|W|w|width)?\s*"
    r"[x×X]\s*"
    r"(\d+(?:\.\d+)?)\s*(mm|cm|m|in|inch|inches|\"|ft)?\s*(?:H|h|height)?",
)

SINGLE_DIM_RE = {
    "width_m": re.compile(r"(?:width|wide|\bw\b)\s*[:\-]?\s*(\d+(?:\.\d+)?)\s*(mm|cm|m|in|inch|inches|\"|ft)", re.I),
    "depth_m": re.compile(r"(?:depth|deep|\bd\b|length)\s*[:\-]?\s*(\d+(?:\.\d+)?)\s*(mm|cm|m|in|inch|inches|\"|ft)", re.I),
    "height_m": re.compile(r"(?:height|high|tall|\bh\b)\s*[:\-]?\s*(\d+(?:\.\d+)?)\s*(mm|cm|m|in|inch|inches|\"|ft)", re.I),
}

PRICE_RE = re.compile(r"([£$€])\s*(\d{1,3}(?:,\d{3})*(?:\.\d{2})?|\d+(?:\.\d{2})?)")
CURRENCY_SYMBOLS = {"$": "USD", "£": "GBP", "€": "EUR"}


def _to_meters(value: float, unit: str | None) -> float:
    if not unit:
        # Heuristic: > 20 likely cm, > 500 likely mm
        if value >= 300:
            return round(value * 0.001, 4)
        if value >= 12:
            return round(value * 0.01, 4)
        return round(value, 4)
    factor = UNIT_TO_METERS.get(unit.lower(), 1.0)
    return round(value * factor, 4)


def _extract_json_ld(soup: BeautifulSoup) -> dict[str, Any]:
    for script in soup.find_all("script", type="application/ld+json"):
        raw = script.string or script.get_text()
        if not raw:
            continue
        try:
            data = json.loads(raw)
        except json.JSONDecodeError:
            continue
        candidates = data if isinstance(data, list) else [data]
        for item in candidates:
            if not isinstance(item, dict):
                continue
            graph = item.get("@graph")
            if isinstance(graph, list):
                candidates.extend(g for g in graph if isinstance(g, dict))
                continue
            item_type = item.get("@type", "")
            if item_type == "Product" or (isinstance(item_type, list) and "Product" in item_type):
                return item
    return {}


_SKIP_IMAGE_SUBSTRINGS = (
    "logo",
    "icon",
    "sprite",
    "avatar",
    "badge",
    "favicon",
    "payment",
    "placeholder",
    "spinner",
    "loading",
    "flag",
    "1x1",
    "pixel",
    "blank.",
)


def _is_candidate_product_image(raw_url: str, base_url: str) -> str | None:
    """Resolve and filter a potential product image URL, rejecting icons/SVGs/trackers."""
    cleaned = raw_url.strip()
    if not cleaned or cleaned.startswith("data:"):
        return None
    full = urljoin(base_url, cleaned)
    lower = full.lower()
    if not lower.startswith(("http://", "https://")):
        return None
    if lower.split("?", 1)[0].endswith((".svg", ".gif", ".ico")):
        return None
    if any(token in lower for token in _SKIP_IMAGE_SUBSTRINGS):
        return None
    return full


def _extract_image_candidates(soup: BeautifulSoup, ld: dict[str, Any], page_url: str, limit: int = 6) -> list[str]:
    """Collect up to `limit` clean, unique product image candidates ordered by reliability."""
    raw_candidates: list[str] = []

    ld_image = ld.get("image")
    if isinstance(ld_image, str):
        raw_candidates.append(ld_image)
    elif isinstance(ld_image, list):
        for entry in ld_image:
            if isinstance(entry, str):
                raw_candidates.append(entry)
            elif isinstance(entry, dict) and isinstance(entry.get("url"), str):
                raw_candidates.append(entry["url"])

    for meta_attr, meta_val in (("property", "og:image"), ("name", "twitter:image")):
        tag = soup.find("meta", attrs={meta_attr: meta_val})
        if tag and tag.get("content"):
            raw_candidates.append(str(tag["content"]))

    for img in soup.find_all("img"):
        # Prefer explicit high-res sources over tiny thumbnails.
        src = img.get("data-src") or img.get("data-original") or img.get("src") or ""
        if not src:
            continue
        width_attr = img.get("width")
        height_attr = img.get("height")
        try:
            if width_attr and int(str(width_attr).replace("px", "")) < 160:
                continue
            if height_attr and int(str(height_attr).replace("px", "")) < 160:
                continue
        except ValueError:
            pass
        raw_candidates.append(str(src))

    deduped: list[str] = []
    seen: set[str] = set()
    for raw in raw_candidates:
        resolved = _is_candidate_product_image(raw, page_url)
        if not resolved or resolved in seen:
            continue
        seen.add(resolved)
        deduped.append(resolved)
        if len(deduped) >= limit:
            break
    return deduped


def _extract_dimensions_from_text(text: str) -> dict[str, float | None]:
    result: dict[str, float | None] = {"width_m": None, "depth_m": None, "height_m": None}
    match = DIM_TRIPLET_RE.search(text)
    if match:
        v1, u1, v2, u2, v3, u3 = match.groups()
        fallback_unit = u3 or u2 or u1
        result["width_m"] = _to_meters(float(v1), u1 or fallback_unit)
        result["depth_m"] = _to_meters(float(v2), u2 or fallback_unit)
        result["height_m"] = _to_meters(float(v3), u3 or fallback_unit)
        return result

    for key, regex in SINGLE_DIM_RE.items():
        m = regex.search(text)
        if m:
            result[key] = _to_meters(float(m.group(1)), m.group(2))
    return result


async def scrape_product_url(url: str) -> dict[str, Any]:
    """Fetch a furniture/product page and extract name, image, price, and W×D×H dimensions."""
    headers = {
        "User-Agent": (
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
            "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"
        ),
        "Accept-Language": "en-US,en;q=0.9",
    }

    async with httpx.AsyncClient(follow_redirects=True, timeout=20.0, headers=headers) as client:
        response = await client.get(url)
        response.raise_for_status()
        html = response.text

    soup = BeautifulSoup(html, "html.parser")
    ld = _extract_json_ld(soup)

    name: str | None = ld.get("name") if isinstance(ld.get("name"), str) else None
    if not name:
        og_title = soup.find("meta", property="og:title")
        if og_title and og_title.get("content"):
            name = str(og_title["content"]).strip()
    if not name and soup.title and soup.title.string:
        name = soup.title.string.strip()

    image_candidates = _extract_image_candidates(soup, ld, url)
    image_url: str | None = image_candidates[0] if image_candidates else None

    price: float | None = None
    currency: str | None = None
    offers = ld.get("offers")
    if isinstance(offers, list) and offers:
        offers = offers[0]
    if isinstance(offers, dict):
        raw_price = offers.get("price")
        if raw_price is not None:
            try:
                price = float(str(raw_price).replace(",", ""))
            except ValueError:
                price = None
        if isinstance(offers.get("priceCurrency"), str):
            currency = offers["priceCurrency"]

    page_text = " ".join(soup.stripped_strings)
    if price is None:
        m = PRICE_RE.search(page_text)
        if m:
            currency = CURRENCY_SYMBOLS.get(m.group(1), "USD")
            price = float(m.group(2).replace(",", ""))

    dims = _extract_dimensions_from_text(page_text)

    return {
        "source_url": url,
        "name": name or "Imported Furniture Item",
        "image_url": image_url,
        "image_candidates": image_candidates,
        "price": price,
        "currency": currency,
        "width_m": dims["width_m"],
        "depth_m": dims["depth_m"],
        "height_m": dims["height_m"],
        "dimensions_detected": all(v is not None for v in dims.values()),
    }
