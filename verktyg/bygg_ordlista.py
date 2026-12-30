# Gör appens ordlista och kanjilista av JMdict och KANJIDIC2 (via jamdict-data 1.5 från PyPI).
# Kör: python3 -I verktyg/bygg_ordlista.py <sökväg till jamdict.db> <utmapp>
import gzip, json, sqlite3, sys
from collections import defaultdict
db = sqlite3.connect(f"file:{sys.argv[1]}?mode=ro", uri=True)
def table(sql):
    out = defaultdict(list)
    for key, *v in db.execute(sql): out[key].append(v[0] if len(v) == 1 else v)
    return out
KINDS = [("suru verb", "vs"), ("noun or participle which takes", "vs"), ("verb", "v"), ("adjectival noun", "na"), ("noun or verb acting prenom", "n"),
         ("pronoun", "pn"), ("pre-noun", "adn"), ("adjective", "a"), ("adverb (", "adv"), ("adverb", "adv"), ("noun, used as a suffix", "suf"), ("noun, used as a prefix", "pre"),
         ("noun", "n"), ("auxiliary", "aux"), ("copula", "aux"), ("interjection", "int"), ("suffix", "suf"), ("prefix", "pre"), ("counter", "ctr"),
         ("particle", "prt"), ("conjunction", "conj"), ("expression", "exp"), ("numeric", "num")]
def kind(text):
    t = text.lower()
    if t.startswith("auxiliary"): return "aux"
    if t.startswith(("adverb", "nouns which")): return "adv" if t.startswith("adverb") else "n"
    if t.startswith("noun or participle"): return "vs"
    if "verb" in t and "adverb" not in t and "prenom" not in t: return "vs" if "suru" in t else "v"
    return next((k for start, k in KINDS if start in t), "")
MISC = {"word usually written using kana alone": "uk", "colloquialism": "talspråk", "slang": "slang", "manga slang": "slang", "Internet slang": "slang", "derogatory": "nedsättande",
        "vulgar expression or word": "grovt", "honorific or respectful (sonkeigo) language": "artigt", "polite (teineigo) language": "artigt", "humble (kenjougo) language": "ödmjukt",
        "children's language": "barnspråk", "male term or language": "manligt språk", "female term or language": "kvinnligt språk", "onomatopoeic or mimetic word": "ljudord",
        "archaism": "gammalt", "obsolete term": "gammalt", "obscure term": "ovanligt", "idiomatic expression": "idiom", "proverb": "ordspråk"}
OLD = {"gammalt", "ovanligt"}
COMMON = {"news1", "ichi1", "spec1", "spec2", "gai1"}
kanji, kana = table("select idseq,ID,text from Kanji order by ID"), table("select idseq,ID,text from Kana order by ID")
kjp, knp = table("select kid,text from KJP"), table("select kid,text from KNP")
senses, pos, misc = table("select idseq,ID from Sense order by ID"), table("select sid,text from pos"), table("select sid,text from misc")
gloss = table("select sid,text from SenseGloss where lang in ('eng','') or lang is null order by rowid")
rows = []
for (seq,) in db.execute("select idseq from Entry order by idseq"):
    kj, kn, out, last = kanji[seq], kana[seq], [], []
    common = any(p in COMMON for i, _ in kj for p in kjp[i]) or any(p in COMMON for i, _ in kn for p in knp[i])
    for sid in senses[seq]:
        last = sorted({kind(p) for p in pos[sid]} - {""}) or last      # utan egen ordklass gäller den förra betydelsens
        tags = list(dict.fromkeys(MISC[m] for m in misc[sid] if m in MISC))
        if gloss[sid]: out.append([" ".join(last), tags, "; ".join(gloss[sid][:4])])
    out = [s for s in out if not OLD & set(s[1])] or out
    if out: rows.append((not common, "\t".join([";".join(t for _, t in kj), ";".join(t for _, t in kn), "1" if common else "", json.dumps(out[:12], ensure_ascii=False, separators=(",", ":"))])))
rows.sort(key=lambda r: r[0])
def save(name, lines):
    with open(f"{sys.argv[2]}/{name}", "wb") as f, gzip.GzipFile("", "wb", 9, f, mtime=0) as z: z.write("\n".join(lines).encode())
    print(name, len(lines), "rader")
save("ord.tsv.gz", [r[1] for r in rows])
group = dict(db.execute("select cid,min(ID) from rm_group group by cid"))
means = table("select gid,value from meaning where m_lang in ('en','') or m_lang is null order by rowid")
reads = table("select gid,r_type,value from reading where r_type in ('ja_on','ja_kun') order by rowid")
save("kanji.tsv.gz", ["\t".join([c, "; ".join(means[g][:4]), "・".join([v for t, v in reads[g] if t == "ja_on"][:4]), "・".join([v for t, v in reads[g] if t == "ja_kun"][:5])])
     for i, c in db.execute("select ID,literal from character") if (g := group.get(i)) and means[g]])
