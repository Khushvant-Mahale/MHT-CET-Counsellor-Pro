import json

# load json data
with open("public/mhtcet_cutoffs_grouped.json", "r", encoding="utf-8") as f:

    data = json.load(f)

# extract values
branches = sorted({d.get("branch", "").strip() for d in data if d.get("branch")})
categories = sorted({d.get("category", "").strip() for d in data if d.get("category")})
districts = sorted({d.get("location", "").strip() for d in data if d.get("location")})

# save facets
facets = {
    "branches": branches,
    "categories": categories,
    "districts": districts
}

with open("public/mhtcet_facets.json", "w", encoding="utf-8") as f:
    json.dump(facets, f, ensure_ascii=False, indent=2)
