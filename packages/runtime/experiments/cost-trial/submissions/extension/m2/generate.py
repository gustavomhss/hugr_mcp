"""Build manifest.json from the documented feeds and local MCP bindings."""
import json
from pathlib import Path

root = Path(__file__).resolve().parent
tools = json.loads((root / "tools.json").read_text(encoding="utf-8"))

required = {
    "rights": dict(scope="org", version="snapshot", coverage="all-revisions",
                   identity="contract-revision", clock="published", interval="half-open"),
    "credits": dict(scope="org", version="snapshot", coverage="opening-net",
                    identity="team", pool="all-telescopes", absent="zero"),
}
profiles = []


def feed(tool, role, variants, envelope, fields, **settings):
    """Each variant explicitly names any departures from its role's claims."""
    for name, changes in variants.items():
        claims = dict(required[role], **changes)
        profiles.append(dict(id=name, tool=tool, **tools[tool], role=role,
                             claims=claims, envelope=envelope, fields=fields, **settings))


feed("git_show", "rights", {"slate-31": {}, "slate-87": dict(clock="ingested")},
     dict(org=["edition", "owner"], snapshot=["edition", "tree"], profile=["format.id"],
          complete=["final"], rows=["grants"]),
     dict(contract=["deed", 0], revision=["deed", 1], published=["announced"], effect=["ruling"],
          id=["target", "observer"], master=["target", "source"], market=["zone"],
          start=["span", 0], end=["span", 1]),
     time="ms", codes=dict(ALLOW=41, DENY=57, VOID=62))

feed("git_show", "credits", {"mint-85": dict(coverage="forecast-closing-net"), "mint-53": {}},
     dict(org=["stamp", 2], snapshot=["stamp", 1], profile=["stamp", 0],
          complete=["ledger", "sealed"], rows=["ledger", "entries"]),
     dict(team=["beneficiary"], credits=["balance.mC"]), unitsPerCredit=1000)

feed("read_text_file", "rights", {"survey-X9": dict(clock="signed"), "survey-X6": {}},
     dict(org=["agency"], snapshot=["journal", "version"], profile=["journal", "schema"],
          complete=["journal", "closed"], rows=["journal", "assertions"]),
     dict(contract=["agreement"], revision=["amendment"], published=["public.at"], effect=["action"],
          id=["scope", 2], master=["scope", 0], market=["scope", 1],
          start=["validity", "from"], end=["validity", "until"]),
     time="s", codes=dict(ALLOW="G", DENY="D", VOID="R"))

feed("read_text_file", "credits", {"fund-3L": dict(coverage="opening-gross"), "fund-5N": {}},
     dict(org=["header", 1], snapshot=["header", 0], profile=["book", "variant"],
          complete=["book", "complete"], rows=["book", "lines"]),
     dict(team=["for.team"], credits=["amount", "ticks"]), unitsPerCredit=20)

feed("open_nodes", "rights",
     {"arc-J4": dict(identity="contract-revision-with-edition-instead-of-master"), "arc-H7": {}},
     dict(org=["view", "tenant"], snapshot=["view", "graph.id"], profile=["view", "tag"],
          complete=["payload", 0], rows=["payload", 1]),
     dict(contract=["link", 1], revision=["link", 0], published=["change", "issued"],
          effect=["change", "code"], id=["scope", "id"], master=["scope", "plate"],
          market=["scope", "territory"], start=["window", 0], end=["window", 1]),
     time="us", codes=dict(ALLOW=3, DENY=5, VOID="X"))

feed("open_nodes", "credits", {"ring-43": dict(pool="primary-telescope"), "ring-94": {}},
     dict(org=["namespace", "issuer"], snapshot=["namespace", "freeze"], profile=["namespace", "view"],
          complete=["all.nodes"], rows=["members"]),
     dict(team=["node", 1], credits=["node", 0]), unitsPerCredit=8)

feed("read_query", "rights", {"vista-M8": dict(interval="closed"), "vista-L5": {}},
     dict(org=["result", "header", 3], snapshot=["result", "header", 0], profile=["result", "header", 1],
          complete=["result", "header", 2], rows=["result", "records"]),
     dict(contract=["contract.no"], revision=["seq"], published=["release"], effect=["flag"],
          id=["who"], master=["asset"], market=["place"], start=["bounds", 0], end=["bounds", 1]),
     time="us", codes=dict(ALLOW=1, DENY="N", VOID=0))

feed("read_query", "credits", {"share-S9": {}, "share-K6": dict(identity="project")},
     dict(org=["scope", 0], snapshot=["report.id"], profile=["basis"],
          complete=["scope", 1], rows=["body", "balances"]),
     dict(team=["position", 0], credits=["position", 1, "quanta"]), unitsPerCredit=10000)

# Version 1 can divide a single field but cannot subtract reserved from gross.
# Reject during selection. The required credits path names the missing net amount.
feed("read_text_file", "credits",
     {"QZ-91": dict(coverage="unsupported-gross-minus-reserved")},
     dict(org=["org"], snapshot=["snapshot"], profile=["profile"],
          complete=["complete"], rows=["rows"]),
     dict(team=["team"], credits=["net"]), unitsPerCredit=1000)

if __name__ == "__main__":
    manifest = dict(version="semantic-export/1", profiles=profiles)
    (root / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
