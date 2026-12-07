"""Rules that read facts out of a posting. No language model, so runs cost nothing and repeat exactly."""

import html
import re

SKILLS = (
    "Python", "Java", "JavaScript", "TypeScript", "C++", "C#", "Go", "Rust", "Swift", "Kotlin", "Scala", "SQL",
    "React", "Node.js", "Django", "FastAPI", "AWS", "Azure", "GCP", "Docker", "Kubernetes", "Terraform", "Linux",
    "PyTorch", "TensorFlow", "scikit-learn", "NumPy", "pandas", "CUDA", "LLM", "NLP", "computer vision", "OpenCV",
    "machine learning", "deep learning", "Spark", "Airflow", "Kafka", "dbt", "Snowflake", "Tableau", "Power BI",
    "PostgreSQL", "ROS", "robotics", "FPGA", "Verilog", "PCB", "embedded", "CI/CD", "GraphQL", "statistics",
)  # fmt: skip
# "Go" is also an English word, so it only counts when written as a language.
_PATTERNS = {s: re.compile(rf"(?<![\w+#]){re.escape(s)}(?![\w+#])", 0 if s in {"Go", "ROS"} else re.I) for s in SKILLS}
_PATTERNS["Go"] = re.compile(r"\bGolang\b|(?<=[,/(] )Go(?=[,/)])|\bGo(?=, )")

US_STATES = (
    "AL AK AZ AR CA CO CT DE FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR "
    "PA RI SC SD TN TX UT VT VA WA WV WI WY DC"
).split()
_US = re.compile(
    r"united states|\bU\.?S\.?A?\b|(?-i:,\s*(?:" + "|".join(US_STATES) + r")\b)|new york|san francisco|seattle|boston|"
    r"austin|chicago|los angeles|san diego|san jose|palo alto|mountain view|denver|atlanta",
    re.I,
)
_ABROAD = re.compile(
    r"india|canada|united kingdom|\bUK\b|london|germany|berlin|france|paris|ireland|dublin|poland|brazil|mexico|"
    r"japan|tokyo|singapore|australia|israel|spain|netherlands|china|korea|philippines|argentina|colombia|europe|"
    r"\bEMEA\b|\bAPAC\b|\bLATAM\b",
    re.I,
)


def plain(text: str) -> str:
    text = html.unescape(html.unescape(text or ""))
    text = re.sub(r"<(script|style)\b.*?</\1>", " ", text, flags=re.S | re.I)
    return re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", text)).strip()


# Work permission, read from fixed phrasings only. Anything else is left unknown rather than guessed.
_VISA = (
    (
        "restricted",
        r"must be (a )?u\.?s\.? citizen|u\.?s\.? citizenship (is )?required|requires? u\.?s\.? citizenship"
        r"|(active|obtain and maintain an?)\b.{0,40}?\bsecurity clearance"
        r"|must be a [\"“]?u\.?s\.? person",
    ),
    (
        "no",
        r"(not|unable to|cannot|can't|won't)( be able to)?( currently)? (offer|provide|support|sponsor)(ing)?\b"
        r"[^.]{0,50}\b(visas?|sponsorship|immigration)"
        r"|without (the )?(need for )?(current or future |employer |visa )+sponsorship"
        r"|(visa )?sponsorship is not (available|offered|provided)|\bno visa sponsorship",
    ),
    ("offered", r"\bwe (do |can |will )?sponsor (work )?visas|visa sponsorship (is )?(available|offered|provided)"),
)


def visa(text: str) -> str:
    return next((name for name, pattern in _VISA if re.search(pattern, text, re.I)), "")


def skills(text: str) -> list[str]:
    return [name for name in SKILLS if _PATTERNS[name].search(text)]


_FAMILIES = (
    (
        "",
        r"recruit|sales|account (executive|manager)|counsel|attorney|legal|paralegal|barista|janitor|welder|"
        r"construction|facilities|technician|customer success|talent|people partner",
    ),
    ("quant", r"\bquant(itative)?\b|\btrader\b"),
    (
        "ai-data",
        r"machine learning|\bML\b|\bAI\b|artificial intelligence|data scien|data engineer|data analy|"
        r"analytics|\bLLM\b|deep learning|computer vision|\bNLP\b|research scientist|applied scientist|"
        r"perception|business intelligence|\bBI\b|data platform|data infrastructure",
    ),
    (
        "hardware",
        r"hardware|electrical|electronics?|\bFPGA\b|\bASIC\b|silicon|\bchip\b|\bRF\b|firmware|embedded|"
        r"design verification|physical design|analog|mixed.signal|\bPCB\b|semiconductor|robotics|"
        r"mechatronics|controls engineer|avionics",
    ),
    ("product", r"product manag|product owner|\bAPM\b|technical program manag|\bTPM\b"),
    (
        "software",
        r"software|developer|\bSWE\b|back.?end|front.?end|full.?stack|devops|\bSRE\b|site reliability|"
        r"platform engineer|infrastructure engineer|cloud engineer|security engineer|\bmobile\b|\bios\b|"
        r"android|web engineer|systems engineer|forward deployed|solutions engineer|\bQA\b|test engineer|"
        r"automation engineer|member of technical staff|new grad|engineer (i|ii|iii|1|2)\b",
    ),
)
_FAMILY_PATTERNS = [(name, re.compile(pattern, re.I)) for name, pattern in _FAMILIES]


def family(title: str) -> str:
    """The kind of tech role a title names, the way new-grad job lists group them; empty for anything else."""
    return next((name for name, pattern in _FAMILY_PATTERNS if pattern.search(title)), "")


def seniority(title: str) -> str:
    rules = (
        ("intern", r"\bintern(ship)?\b|\bco-?op\b"),
        (
            "new-grad",
            r"new ?grad|university grad|college grad|recent grad|early.career|early in career|entry[- ]level|"
            r"\bgraduate\b|class of 20\d\d|20\d\d start",
        ),
        ("manager", r"\bmanager\b|\bdirector\b|\bhead of\b|\bvp\b|vice president"),
        ("staff", r"\bstaff\b|\bprincipal\b|\bdistinguished\b"),
        ("senior", r"\bsenior\b|\bsr\.?\b|\blead\b"),
        (
            "junior",
            r"\bjunior\b|\bjr\.?\b|\bassociate (software|data|ml|machine|ai|product|engineer|developer|scientist|"
            r"analyst|solutions?|cloud|security|network|quant|research|hardware|firmware)|"
            r"\b(engineer|developer|scientist|analyst|programmer)\s*(I|1)\b(?![I1])| I$",
        ),
    )
    return next((level for level, pattern in rules if re.search(pattern, title, re.I)), "mid")


def salary(text: str) -> tuple[int, int]:
    """A yearly US dollar range such as "$120,000 - $150,000" or "$120K–$150K"."""
    match = re.search(
        r"\$\s?(\d{2,3}(?:,\d{3})|\d{2,3}\s?[kK])\s?(?:-|–|—|to)\s?\$?\s?(\d{2,3}(?:,\d{3})|\d{2,3}\s?[kK])", text
    )
    if not match:
        return 0, 0
    low, high = (int(v.replace(",", "")) if "," in v else int(v[:-1].strip()) * 1000 for v in match.groups())
    return (low, high) if 20_000 <= low <= high <= 2_000_000 else (0, 0)


def in_scope(location: str, remote: bool) -> bool:
    """US jobs, plus remote jobs that don't name only another region."""
    if _US.search(location):
        return True
    return (remote or bool(re.search(r"remote|anywhere", location, re.I))) and not _ABROAD.search(location)


_LEGAL_WORDS = frozenset("inc incorporated llc lp llp corp corporation ltd limited co company plc the".split())


def employer_key(name: str) -> str:
    """A company name reduced to what stays the same between a job board and a legal filing."""
    words = [w for w in re.findall(r"[a-z0-9]+", name.lower().replace("&", " and ")) if w not in _LEGAL_WORDS]
    return " ".join(words)
