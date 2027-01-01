"""Gör public/models/streck.tsv.gz av KanjiVG: en rad per tecken, med strecken i den ordning de ritas.

Hämta kanjivg-20240807.xml.gz från https://github.com/KanjiVG/kanjivg/releases och kör:
    python3 verktyg/bygg_streck.py kanjivg-20240807.xml.gz
"""
import gzip
import re
import sys
import xml.etree.ElementTree as ET

JAPANESE = re.compile(r"[々ぁ-ゖァ-ヺー一-鿿]")


def shorten(path):
    """Avrundar till en decimal. Skillnaden syns inte."""
    path = re.sub(r"\d*\.\d+", lambda number: f"{float(number[0]):.1f}".removesuffix(".0"), path)
    return re.sub(r"\s*([A-Za-z,])\s*", r"\1", path.strip())


lines = []
for kanji in ET.parse(gzip.open(sys.argv[1])).getroot():
    code = kanji.get("id").removeprefix("kvg:kanji_")
    if "-" in code or not JAPANESE.match(chr(int(code, 16))):   # bindestreck är andra former av samma tecken
        continue
    lines.append("\t".join([chr(int(code, 16)), *(shorten(path.get("d")) for path in kanji.iter("path"))]))

with gzip.GzipFile("public/models/streck.tsv.gz", "wb", mtime=0) as out:
    out.write("\n".join(lines).encode())
print(len(lines), "tecken")
