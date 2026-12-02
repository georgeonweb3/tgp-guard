#!/usr/bin/env python3
"""Extract OFAC SDN digital currency addresses into data/sdn-crypto-addresses.json.

Source: OFAC SDN_ADVANCED.XML from the sanctions list service:
  https://sanctionslistservice.ofac.treas.gov/api/PublicationPreview/exports/SDN_ADVANCED.XML

Usage:
  python3 tools/extract-sdn-addresses.py [path-to-sdn_advanced.xml]

With no argument it downloads the file to evidence/sdn/sdn_advanced.xml
first (the raw XML is gitignored; the extracted JSON is the committed
artifact). The output records the source URL, retrieval date and the
sha256 of the source XML so any HIT can be traced back to the exact
OFAC publication it came from.

Structure notes (verified 2026-12-02): digital currency addresses are
Feature elements whose FeatureType is "Digital Currency Address - <CCY>";
the address value is the VersionDetail with DetailTypeID 1432; the owning
party is reached via IdentityReference -> Identity -> DistinctParty.
"""
import hashlib
import json
import re
import sys
import urllib.request
import xml.etree.ElementTree as ET
from datetime import date
from pathlib import Path

URL = "https://sanctionslistservice.ofac.treas.gov/api/PublicationPreview/exports/SDN_ADVANCED.XML"
ROOT = Path(__file__).resolve().parent.parent
XML_PATH = ROOT / "evidence" / "sdn" / "sdn_advanced.xml"
OUT_PATH = ROOT / "data" / "sdn-crypto-addresses.json"


def main() -> int:
    xml_path = Path(sys.argv[1]) if len(sys.argv) > 1 else XML_PATH
    if not xml_path.exists():
        xml_path.parent.mkdir(parents=True, exist_ok=True)
        print(f"downloading {URL} -> {xml_path}")
        urllib.request.urlretrieve(URL, xml_path)

    sha = hashlib.sha256(xml_path.read_bytes()).hexdigest()

    # FeatureType definitions live in ReferenceValueSets near the top.
    head = xml_path.read_bytes()[:3_000_000].decode("utf-8", "replace")
    ftypes = {m.group(1): m.group(2).strip()
              for m in re.finditer(r'<FeatureType ID="(\d+)"[^>]*>([^<]+)</FeatureType>', head)}
    dca_types = {k: v for k, v in ftypes.items() if "Digital Currency" in v}
    if not dca_types:
        print("no Digital Currency Address feature types found — OFAC format changed?")
        return 1

    feat = {}          # IdentityID -> [(currency, address)]
    ident_party = {}   # IdentityID -> {party, fixedRef}
    for _ev, el in ET.iterparse(xml_path, events=("end",)):
        tag = el.tag.split("}")[-1]
        if tag == "Feature":
            ft = el.get("FeatureTypeID")
            if ft in dca_types:
                addr = ident = None
                for d in el.iter():
                    dt = d.tag.split("}")[-1]
                    if dt == "VersionDetail" and d.get("DetailTypeID") == "1432":
                        addr = (d.text or "").strip()
                    elif dt == "IdentityReference":
                        ident = d.get("IdentityID")
                if addr and ident:
                    feat.setdefault(ident, []).append((dca_types[ft], addr))
            el.clear()
        elif tag == "DistinctParty":
            names, idents = [], []
            for d in el.iter():
                dt = d.tag.split("}")[-1]
                if dt == "NamePartValue":
                    t = (d.text or "").strip()
                    if t:
                        names.append(t)
                elif dt == "Identity":
                    idents.append(d.get("ID"))
            party = " ".join(names[:4])
            for i in idents:
                ident_party[i] = {"party": party, "fixedRef": el.get("FixedRef")}
            el.clear()

    addresses = {}
    for ident, lst in feat.items():
        p = ident_party.get(ident, {"party": "unknown", "fixedRef": None})
        for cur, addr in lst:
            addresses[addr] = {"party": p["party"], "fixedRef": p["fixedRef"], "currency": cur}

    out = {
        "list": "OFAC SDN digital currency addresses",
        "source": URL,
        "retrieved": date.today().isoformat(),
        "source_xml_sha256": sha,
        "count": len(addresses),
        "note": ("Exact-match screening list. EVM hex addresses match case-insensitively; "
                 "base58 (Solana/BTC) match case-sensitively. Refresh with tools/extract-sdn-addresses.py."),
        "addresses": addresses,
    }
    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    OUT_PATH.write_text(json.dumps(out, indent=1))
    print(f"wrote {OUT_PATH} with {len(addresses)} addresses (source sha256 {sha})")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
