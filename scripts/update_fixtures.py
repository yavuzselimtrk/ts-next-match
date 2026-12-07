"""Refresh the public Trabzonspor Süper Lig fixture from TFF."""
import concurrent.futures
from datetime import datetime, timezone
import html
import json
from pathlib import Path
import re
from urllib.request import urlopen
from zoneinfo import ZoneInfo

BASE = "https://www.tff.org/Default.aspx"
SOURCE = BASE + "?pageID=198"
TEAM = "3596"
ISTANBUL = ZoneInfo("Europe/Istanbul")
FILE = Path(__file__).resolve().parents[1] / "data/fixtures.json"

def fetch(url):
    with urlopen(url, timeout=25) as response:
        return response.read().decode(response.headers.get_content_charset() or "windows-1254")

def text(markup):
    return " ".join(html.unescape(re.sub(r"<[^>]+>", "", markup)).split())

def season_matches(page):
    page = page.split('fiksturListesiTable', 1)[1].split('</article>', 1)[0]
    weeks = {int(n) for n in re.findall(r'>\s*(\d+)\.\s*Hafta\s*</td>', page, re.I)}
    if not weeks or weeks != set(range(1, max(weeks) + 1)) or not 20 <= len(weeks) <= 50:
        raise ValueError("TFF hafta başlıkları eksik veya biçimi değişmiş.")
    rows = re.finditer(r"<tr\b[^>]*>((?:(?!<tr\b|</tr>).)*)</tr>", page, re.I | re.S)
    matches = []
    for row in rows:
        links = [(html.unescape(u), text(n)) for u, n in re.findall(
            r'<a\b[^>]*href="([^"]+)"[^>]*>(.*?)</a>', row[1], re.S | re.I)]
        if len(links) != 3:
            continue
        ids = [re.search(r"[?&]kulupId=(\d+)", link[0], re.I) for link in (links[0], links[2])]
        match = re.search(r"[?&]macId=(\d+)", links[1][0], re.I)
        if not all(ids) or not match or TEAM not in [i[1] for i in ids]:
            continue
        home = ids[0][1] == TEAM
        matches.append((match[1], links[2 if home else 0][1], home, links[1][1] == "-"))
    if len(matches) != len(weeks) or len({m[0] for m in matches}) != len(weeks):
        raise ValueError("TFF sezon tablosu eksik veya biçimi değişmiş.")
    return matches

def fixture(row):
    key, opponent, home, _ = row
    page = fetch(BASE + f"?pageID=29&macId={key}")
    field = re.search(r'<span\s+id="[^"]*_dtMacBilgisi_lblTarih"[^>]*>(.*?)</span>', page, re.S)
    if field is None:
        raise ValueError(f"TFF maç detayı okunamadı: {key}")
    date = text(field[1])
    # TFF sometimes publishes only a day, or leaves it blank. Never guess a kickoff.
    parsed = re.fullmatch(r"(\d{1,2}\.\d{1,2}\.\d{4})(?:\s*-\s*(\d{2}:\d{2}))?", date)
    if date.strip(" -") and not parsed:
        raise ValueError(f"TFF tarih biçimi değişmiş: {key} {date!r}")
    day = datetime.strptime(parsed[1], "%d.%m.%Y").date().isoformat() if parsed else None
    kickoff = None
    if parsed and parsed[2] and parsed[2] != "00:00":
        kickoff = datetime.fromisoformat(f"{day}T{parsed[2]}").replace(tzinfo=ISTANBUL).isoformat()
    return dict(id=key, opponent=opponent, home=home, competition="TSL", day=day, date=kickoff)

def main():
    rows = [row for row in season_matches(fetch(SOURCE)) if row[3]]
    with concurrent.futures.ThreadPoolExecutor(max_workers=3) as pool:
        matches = list(pool.map(fixture, rows[:8]))
    today = datetime.now(ISTANBUL).date().isoformat()
    matches = [m for m in matches if m["day"] is None or m["day"] >= today]
    dataset = dict(source=SOURCE, checkedAt=datetime.now(timezone.utc).replace(microsecond=0).isoformat(), matches=matches)
    FILE.write_text(json.dumps(dataset, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

if __name__ == "__main__":
    main()
