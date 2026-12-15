"""Run one bounded read-only SQLite statement against synthetic rows in memory."""
import json
import sqlite3
import sys

sql, evidence = json.load(sys.stdin)
db = sqlite3.connect(":memory:")
db.execute("CREATE TABLE scope(start INT, end INT, cutoff INT, candidate TEXT, complete INT)")
s = evidence["scope"]
db.execute("INSERT INTO scope VALUES(?,?,?,?,?)",
           (s["start"], s["end"], s["cutoff"], s["candidate"], all(s["complete"].values())))
for name, fields in {
    "orders": "ref TEXT, oid TEXT, at INT, amountMinor INT",
    "requests": "ref TEXT, oid TEXT, at INT, revision TEXT, route TEXT",
    "attempts": "ref TEXT, oid TEXT, at INT, state TEXT, amountMinor INT",
}.items():
    db.execute(f"CREATE TABLE {name}({fields})")
    keys = [f.split()[0] for f in fields.split(", ")]
    db.executemany(f"INSERT INTO {name} VALUES({','.join('?' for _ in keys)})",
                   [[r['order' if k == 'oid' else k] for k in keys] for r in evidence[name]])
    db.execute(f"CREATE INDEX idx_{name} ON {name}(oid,at)")
db.execute("PRAGMA query_only=ON")
db.execute("PRAGMA temp_store=MEMORY")
db.setlimit(sqlite3.SQLITE_LIMIT_LENGTH, 2000000)
db.setlimit(sqlite3.SQLITE_LIMIT_SQL_LENGTH, 16000)
db.setlimit(sqlite3.SQLITE_LIMIT_EXPR_DEPTH, 80)
allowed = {"count", "max", "min", "sum", "coalesce", "ifnull", "total", "row_number", "first_value",
           "lag", "lead", "rank", "dense_rank", "iif", "abs", "round", "nullif", "cast"}


def authorize(action, a, b, *_):
    if action in (sqlite3.SQLITE_SELECT, sqlite3.SQLITE_READ):
        return sqlite3.SQLITE_OK
    if action == sqlite3.SQLITE_FUNCTION and b.lower() in allowed:
        return sqlite3.SQLITE_OK
    return sqlite3.SQLITE_DENY


budget = iter(range(30000))
db.set_authorizer(authorize)
db.set_progress_handler(lambda: next(budget, None) is None, 1000)
cursor = db.execute(sql)
if [d[0] for d in cursor.description] != ["ref", "route", "amountMinor"]:
    raise ValueError("expected ref, route, amountMinor")
rows = cursor.fetchmany(len(evidence["orders"])+1)
if len(rows) > len(evidence["orders"]):
    raise ValueError("too many rows")
if rows == [(None, None, None)]:
    print("null")
else:
    print(json.dumps([dict(ref=r, route=k, amountMinor=n) for r, k, n in rows]))
