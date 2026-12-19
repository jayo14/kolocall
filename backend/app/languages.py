"""Yoruba, Hausa and Igbo: hearing amounts and days, and the agent's fixed replies.

The replies are spoken to real people about money, so they are short, fixed and audited.
They have not yet been checked by native speakers: have them reviewed before relying on them.
"""

import re
import unicodedata
from typing import Optional

LOCAL = ("yo", "ha", "ig")
NAMES = {"yo": "Yorùbá", "ha": "Hausa", "ig": "Igbo"}


def fold(text: str) -> str:
    """Lowercase without tone marks or hooks: speech-to-text is inconsistent about them."""
    t = unicodedata.normalize("NFD", text.lower())
    t = "".join(c for c in t if not unicodedata.combining(c))
    return t.translate(str.maketrans("ɓɗƙƴ", "bdky")).replace("’", "'")


# ------------------------------------------------------------------ which language
_MARKERS = {
    "yo": r"egberun|egbaa|emi|mo (fe|le|maa|ni|ti)|owo|loni|lola|san|ojo|e kaaro|e jowo|bawo|beeni|rara|ko si",
    "ha": r"dubu|zan|biya|kudi|yau|gobe|ina|sannu|don allah|toh|ba ni|sai|ranar|na gode",
    "ig": r"puku|ego|akwu|akwuo|kwuo|taa|echi|biko|nnoo|enwere|enweghi|daalu|aga m|m ga",
}


def detect(text: str) -> Optional[str]:
    """The local language of an utterance, only when two or more distinct words point to it."""
    t = fold(text)
    scores = {
        lang: len({m.group(0) for m in re.finditer(rf"\b(?:{pattern})\b", t)})
        for lang, pattern in _MARKERS.items()
    }
    best = max(scores, key=scores.get)
    return best if scores[best] >= 2 else None


_ASKED = {"pcm": r"\b(pidgin|pigin|pijin|pidgeon|broken)\b", "en": r"\b(english|oyinbo)\b",
          "yo": r"\byoruba\b", "ha": r"\bhausa\b", "ig": r"\b(igbo|ibo)\b"}


def requested(text: str) -> Optional[str]:
    """The customer names a language: "speak Yoruba", "Hausa abeg", "Pidgin", "English"."""
    t = fold(text)
    if len(t.split()) > 6:  # a long sentence that merely mentions a language is not a request
        return None
    return next((lang for lang, p in _ASKED.items() if re.search(p, t)), None)


# ------------------------------------------------------------------ money
_NUMBERS = {
    "egberun": {
        "kan": 1, "meji": 2, "meta": 3, "merin": 4, "marun": 5, "marun-un": 5, "mefa": 6, "meje": 7,
        "mejo": 8, "mesan": 9, "mewa": 10, "mewaa": 10, "meedogun": 15, "ogun": 20,
        "marundinlogbon": 25, "ogbon": 30, "ogoji": 40, "aadota": 50, "ogorun": 100,
    },
    "dubu": {
        "daya": 1, "biyu": 2, "uku": 3, "hudu": 4, "biyar": 5, "shida": 6, "bakwai": 7, "takwas": 8,
        "tara": 9, "goma": 10, "goma sha biyar": 15, "ashirin": 20, "ashirin da biyar": 25,
        "talatin": 30, "arba'in": 40, "hamsin": 50, "dari": 100,
    },
    "puku": {
        "otu": 1, "abuo": 2, "ato": 3, "ano": 4, "ise": 5, "isii": 6, "asaa": 7, "asato": 8,
        "itoolu": 9, "iri": 10, "iri na ise": 15, "iri abuo": 20, "iri abuo na ise": 25,
        "iri ato": 30, "iri ano": 40, "iri ise": 50, "nari": 100,
    },
}


def word_amounts(text: str) -> list[float]:
    """Naira amounts said in words: "egberun merin", "dubu hudu", "puku ano" are all 4,000."""
    t = fold(text)
    found: list[float] = []
    for thousand, table in _NUMBERS.items():
        words = "|".join(sorted((re.escape(w) for w in table), key=len, reverse=True))
        for m in re.finditer(rf"\b{thousand}\b(?:\s+(?:({words})(?![\w'-])))?", t):
            # "4 dubu" or "dubu 4" are handled as digits elsewhere; a bare "dubu" is one thousand
            if not m.group(1) and re.match(r"\s*\d", t[m.end():]):
                continue
            found.append(table.get(m.group(1), 1) * 1000.0)
        for m in re.finditer(rf"\b{thousand}\s+(\d{{1,3}})\b", t):
            found.append(float(m.group(1)) * 1000)
    if re.search(r"\begbaa\b", t):
        found.append(2000.0)
    return found


# ------------------------------------------------------------------ days
_RELATIVE = {
    "yo": {r"otunla": 2, r"(ni )?ola|lola": 1, r"ose to n ?bo": 7},
    "ha": {r"jibi": 2, r"gobe": 1, r"mako mai zuwa": 7},
    "ig": {r"nwanne echi": 2, r"echi": 1, r"izu (ozo|na-abia)": 7},
}
_WEEKDAY_WORDS = {  # Monday first
    "yo": [r"ojo aj[ei]", r"(ojo )?isegun", r"ojoru", r"ojobo", r"ojo eti", r"(ojo )?abameta", r"(ojo )?aiku"],
    "ha": [r"litinin", r"talata", r"laraba", r"alhamis", r"juma'?a", r"asabar", r"lahadi"],
    "ig": [r"monde", r"tuzdee?|tiuzdee?", r"wenezdee?", r"tozdee?", r"fraidee?", r"satodee?", r"sonde"],
}
_WEEKDAY_NAMES = {
    "yo": ["ọjọ́ Ajé", "ọjọ́ Ìṣẹ́gun", "ọjọ́rú", "ọjọ́bọ̀", "ọjọ́ Ẹtì", "ọjọ́ Àbámẹ́ta", "ọjọ́ Àìkú"],
    "ha": ["Litinin", "Talata", "Laraba", "Alhamis", "Juma'a", "Asabar", "Lahadi"],
    "ig": ["Mọnde", "Tuzdee", "Wenezdee", "Tọọzdee", "Fraịdee", "Satọdee", "Sọnde"],
}
_ENGLISH_DAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"]


def local_days(text: str, lang: str, weekday_today: int) -> tuple[Optional[str], Optional[int]]:
    """(English label, days from today) for a day said in `lang`."""
    if lang not in LOCAL:
        return None, None
    t = fold(text)
    for pattern, days in _RELATIVE[lang].items():
        if re.search(rf"\b(?:{pattern})\b", t):
            return f"in {days} days", days
    for i, pattern in enumerate(_WEEKDAY_WORDS[lang]):
        if re.search(rf"\b(?:{pattern})\b", t):
            return _ENGLISH_DAYS[i].capitalize(), (i - weekday_today) % 7 or 7
    return None, None


# ------------------------------------------------------------------ complaints and opting out
OPT_OUT = (
    "ma pe mi", "e ma pe mi", "ba eniyan soro",  # Yoruba
    "daina kira", "kada ku kira", "magana da mutum",  # Hausa
    "kwusi ikpo", "akpokwala m", "gwa mmadu okwu",  # Igbo
)
DISPUTE = (
    "ko de odo mi", "o ti baje", "jibiti",  # Yoruba
    "ban karba ba", "ya lalace", "zamba",  # Hausa
    "anataghi m", "o mebiri emebi", "aghugho",  # Igbo
)


# ------------------------------------------------------------------ what the agent says
_REPLIES = {
    "yo": {
        "switch": "Ó dára, {name}. A lè tẹ̀síwájú ní èdè Yorùbá. Nínú ₦{amount}, èló ni ẹ lè san lónìí?",
        "escalated": "Mo gbọ́ yín, {name}, ẹ má bínú. Mi ò lè yí ohunkóhun padà lórí ìpè yìí. Màá fi ọ̀rọ̀ náà ránṣẹ́ sí {biz} kí wọ́n lè kàn sí yín. Ẹ ṣé.",
        "too_long": "Kò burú, {name}. Ṣùgbọ́n ìyókù gbọ́dọ̀ wọlé láàárín ọjọ́ {days}. Ṣé ẹ lè ṣe bẹ́ẹ̀?",
        "too_low": "Ẹ má bínú, {name}, mi ò lè gba {what}. Ó kéré tán ₦{floor} ni ẹ máa san lónìí. Ṣé ẹ lè san án?",
        "full": "Ó dára, {name}. ₦{offered} san gbogbo rẹ̀ tán. Màá fi àlàyé ìsanwó ránṣẹ́ sí yín lórí WhatsApp.",
        "deal": "Ó dára, {name}. ₦{offered} lónìí, lẹ́yìn náà ìyókù ₦{balance}{when}. Màá fi àlàyé ìsanwó ránṣẹ́ sí yín lórí WhatsApp.",
        "when": " ní {day}",
        "ask_date": "₦{offered} lónìí dára, {name}. Ọjọ́ wo ni ẹ máa san ìyókù ₦{balance}? Kò gbọdọ̀ ju ọjọ́ {days} lọ.",
        "again_date": "Ẹ má bínú {name}, mi ò gbọ́ dáadáa. Mo ní ₦{offered} fún òní. Ọjọ́ wo ni ẹ máa san ìyókù ₦{balance}?",
        "again": "Ẹ má bínú {name}, mi ò gbọ́ dáadáa. Nínú ₦{amount}, èló ni ẹ lè san lónìí?",
        "unclear": "Ẹ má bínú, mi ò gbọ́ dáadáa. Ẹ jọ̀wọ́ ẹ tún un sọ.",
    },
    "ha": {
        "switch": "Toh, {name}. Za mu iya ci gaba da Hausa. Daga cikin ₦{amount}, nawa za ka iya biya yau?",
        "escalated": "Na ji ka, {name}, ka yi haƙuri. Ba zan iya canza komai a wannan kiran ba. Zan tura maganar ga {biz} su tuntuɓe ka. Na gode.",
        "too_long": "Babu damuwa, {name}. Amma dole ragowar ta shigo cikin kwana {days}. Za ka iya?",
        "too_low": "Ka yi haƙuri, {name}, ba zan iya karɓar {what} ba. Mafi ƙaranci shi ne ₦{floor} a yau. Za ka iya biya?",
        "full": "Madalla, {name}. ₦{offered} ya biya duka. Zan aika maka bayanin biyan kuɗi ta WhatsApp.",
        "deal": "Madalla, {name}. ₦{offered} yau, sai ragowar ₦{balance}{when}. Zan aika maka bayanin biyan kuɗi ta WhatsApp.",
        "when": " ranar {day}",
        "ask_date": "₦{offered} yau ya yi, {name}. Wace rana za ka biya ragowar ₦{balance}? Kada ya wuce kwana {days}.",
        "again_date": "Ka yi haƙuri {name}, ban ji sosai ba. Ina da ₦{offered} na yau. Wace rana za ka biya ragowar ₦{balance}?",
        "again": "Ka yi haƙuri {name}, ban ji sosai ba. Daga cikin ₦{amount}, nawa za ka iya biya yau?",
        "unclear": "Ka yi haƙuri, ban ji sosai ba. Don Allah ka sake faɗa.",
    },
    "ig": {
        "switch": "Ọ dị mma, {name}. Anyị nwere ike ikwu n'Igbo. N'ime ₦{amount}, ego ole ka ị ga-akwụli taa?",
        "escalated": "Anụrụ m gị, {name}, ndo. Enweghị m ike ịgbanwe ihe ọ bụla n'oku a. M ga-ezigara {biz} okwu a ka ha kpọtụrụ gị. Daalụ.",
        "too_long": "Nsogbu adịghị, {name}. Mana ego fọdụrụ ga-abịarịrị n'ime ụbọchị {days}. Ị ga-emeli ya?",
        "too_low": "Ndo, {name}, enweghị m ike ịnara {what}. Opekata mpe bụ ₦{floor} taa. Ị ga-akwụli ya?",
        "full": "Ọ dị mma, {name}. ₦{offered} akwụchaala ya niile. M ga-ezitere gị nkọwa ịkwụ ụgwọ na WhatsApp.",
        "deal": "Ọ dị mma, {name}. ₦{offered} taa, mgbe ahụ ₦{balance} fọdụrụ{when}. M ga-ezitere gị nkọwa ịkwụ ụgwọ na WhatsApp.",
        "when": " na {day}",
        "ask_date": "₦{offered} taa dị mma, {name}. Kedu ụbọchị ị ga-akwụ ₦{balance} fọdụrụ? Ọ gaghị agafe ụbọchị {days}.",
        "again_date": "Ndo {name}, anụghị m nke ọma. Enwere m ₦{offered} maka taa. Kedu ụbọchị ị ga-akwụ ₦{balance} fọdụrụ?",
        "again": "Ndo {name}, anụghị m nke ọma. N'ime ₦{amount}, ego ole ka ị ga-akwụli taa?",
        "unclear": "Ndo, anụghị m nke ọma. Biko kwuo ya ọzọ.",
    },
}


def say(lang: str, key: str, **values) -> str:
    values = {k: f"{v:,.0f}" if isinstance(v, float) else v for k, v in values.items()}
    return _REPLIES[lang][key].format(**values)


def day_phrase(lang: str, label: Optional[str]) -> str:
    """" ní ọjọ́ Ẹtì" for a date label such as "Friday"; "" when it is not a weekday."""
    low = (label or "").lower()
    for i, name in enumerate(_ENGLISH_DAYS):
        if name in low:
            return say(lang, "when", day=_WEEKDAY_NAMES[lang][i])
    return ""
