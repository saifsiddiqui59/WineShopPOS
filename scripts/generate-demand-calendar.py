"""Print SQL rows for public.purchase_calendar_dates for one year.

Festival dates come from the open-source `holidays` package (MIT, https://github.com/vacanza/holidays),
India with the Maharashtra subdivision, so nobody types lunar dates by hand.
Dates the package does not carry (Navratri, Ekadashis, New Year's Eve, IPL) are listed in EXTRA
and must be checked against a panchang / the BCCI schedule before each year's run.

Usage:  pip install holidays && python3 -I scripts/generate-demand-calendar.py 2028
"""
import sys
import datetime as dt
import holidays

YEAR = int(sys.argv[1])
h = holidays.country_holidays("IN", subdiv="MH", years=[YEAR], categories=holidays.IN.supported_categories)
by_name = {}
for day, names in h.items():
    for n in names.split("; "):
        by_name.setdefault(n, day)

def day(name):
    return by_name.get(name)

# (event_key, title, type, region, holiday name, days before, days after, notes)
FROM_LIBRARY = [
    ("new_years_day", "New Year's Day", "FESTIVAL", None, "New Year's Day", 0, 0, None),
    ("republic_day", "Republic Day", "DRY_DAY", None, "Republic Day", 0, 0, "National dry day"),
    ("mahashivratri", "Mahashivratri", "FESTIVAL", None, "Maha Shivaratri", 0, 0, None),
    ("holika_dahan", "Holika Dahan (Holi eve)", "FESTIVAL", None, "Holika Dahan", 0, 0, None),
    ("holi", "Holi / Dhulivandan", "FESTIVAL", None, "Holi", 0, 0, "Some districts declare a dry day"),
    ("good_friday_easter", "Good Friday and Easter weekend", "FESTIVAL", None, "Good Friday", 0, 2, None),
    ("gudi_padwa", "Gudi Padwa", "FESTIVAL", "MH", "Gudi Padwa", 0, 0, None),
    ("maharashtra_day", "Maharashtra Day", "DRY_DAY", "MH", "Maharashtra Day", 0, 0, "Maharashtra dry day"),
    ("independence_day", "Independence Day", "DRY_DAY", None, "Independence Day", 0, 0, "National dry day"),
    ("raksha_bandhan", "Raksha Bandhan", "FESTIVAL", None, "Raksha Bandhan", 0, 0, None),
    ("janmashtami", "Janmashtami and Dahi Handi", "FESTIVAL", None, "Janmashtami (Vaishnava)", 0, 1, None),
    ("ganesh_chaturthi", "Ganeshotsav (Ganpati)", "FESTIVAL", None, "Ganesh Chaturthi", 0, 9, "10 days, to the day before visarjan"),
    ("gandhi_jayanti", "Gandhi Jayanti", "DRY_DAY", None, "Mahatma Gandhi's Jayanti", 0, 0, "National dry day"),
    ("dussehra", "Dussehra", "FESTIVAL", None, "Dussehra", 0, 0, None),
    ("diwali", "Diwali (Narak Chaturdashi to Bhai Dooj)", "FESTIVAL", None, "Naraka Chaturdashi", 0, 3, None),
    ("christmas_eve", "Christmas Eve", "FESTIVAL", None, "Christmas Eve", 0, 0, None),
    ("christmas", "Christmas", "FESTIVAL", None, "Christmas", 0, 0, None),
]

rows = []
for key, title, typ, region, name, before, after, notes in FROM_LIBRARY:
    d = day(name)
    if d is None:
        print(f"-- not in library for {YEAR}: {name}", file=sys.stderr)
        continue
    rows.append((key, title, typ, region, d - dt.timedelta(days=before), d + dt.timedelta(days=after), notes))
if day("Ganesh Chaturthi"):
    a = day("Ganesh Chaturthi") + dt.timedelta(days=10)
    rows.append(("anant_chaturdashi", "Anant Chaturdashi (Ganpati visarjan)", "DRY_DAY", "MH", a, a, "Maharashtra dry day"))
rows.append(("martyrs_day", "Martyrs' Day", "DRY_DAY", "MH", dt.date(YEAR, 1, 30), dt.date(YEAR, 1, 30), "Maharashtra dry day"))
rows.append(("new_years_eve", "New Year's Eve", "FESTIVAL", None, dt.date(YEAR, 12, 31), dt.date(YEAR, 12, 31), None))

def lit(v):
    if v is None:
        return "null"
    if isinstance(v, dt.date):
        return f"date '{v.isoformat()}'"
    return "'" + str(v).replace("'", "''") + "'"

for r in sorted(rows, key=lambda r: r[4]):
    print("  (" + ",".join(lit(x) for x in r) + "),")
print("-- add EXTRA rows by hand: navratri, ashadhi_ekadashi, kartiki_ekadashi, ipl_league, ipl_final", file=sys.stderr)
