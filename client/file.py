import pandas as pd
from pathlib import Path

# --- INPUT PATHS (adjust if needed) ---
CUTOFFS_CSV = "cutoffs_merged_data_cleaned.csv"
COLLEGES_CSV = "colleges_with_district.csv"

# --- OUTPUT PATHS ---
PUBLIC_DIR = Path("public")
PUBLIC_DIR.mkdir(parents=True, exist_ok=True)
JSON_OUT  = PUBLIC_DIR / "mhtcet_cutoffs.json"
CSV_OUT   = PUBLIC_DIR / "mhtcet_cutoffs.csv"
# Optional: also emit the name your app fetches
JSON_OUT_GROUPED = PUBLIC_DIR / "mhtcet_cutoffs_grouped.json"

# --- LOAD ---
cutoffs = pd.read_csv(CUTOFFS_CSV)
colleges = pd.read_csv(COLLEGES_CSV)

# Quick sanity
expected_cutoff_cols = {
    "College Name", "College Code", "Branch Name", "Branch Code",
    "Category", "Merit No", "Percentile"
}
expected_college_cols = {"College Name", "College Code", "District"}

missing1 = expected_cutoff_cols - set(cutoffs.columns)
missing2 = expected_college_cols - set(colleges.columns)
if missing1:
    raise ValueError(f"Cutoff CSV missing columns: {missing1}")
if missing2:
    raise ValueError(f"College CSV missing columns: {missing2}")

# --- CLEAN/TYPE ---
# Trim whitespace on key text columns (also trim Branch Code)
for df, cols in [
    (cutoffs, ["College Name", "College Code", "Branch Name", "Branch Code", "Category"]),
    (colleges, ["College Name", "College Code", "District"]),
]:
    for c in cols:
        df[c] = df[c].astype(str).str.strip()

# Percentile to numeric
cutoffs["Percentile"] = pd.to_numeric(cutoffs["Percentile"], errors="coerce")

# Drop rows without College Code entirely (we will try a fallback on name later)
cutoffs_cc = cutoffs[cutoffs["College Code"].str.len() > 0].copy()
colleges_cc = colleges[colleges["College Code"].str.len() > 0].copy()

# --- MERGE on College Code ---
merged = cutoffs_cc.merge(
    colleges_cc[["College Code", "District"]],
    on="College Code",
    how="left",
)

# Fallback: if some rows didn’t get District via code, try name join
need_name_join = merged["District"].isna()
if need_name_join.any():
    name_map = (
        colleges[["College Name", "District"]]
        .dropna()
        .copy()
    )
    name_map["key"] = (
        name_map["College Name"]
        .str.lower()
        .str.replace(r"\s+", " ", regex=True)
        .str.strip()
    )
    name_map = name_map.drop_duplicates("key").set_index("key")["District"]

    merged["__name_key__"] = (
        merged["College Name"]
        .str.lower()
        .str.replace(r"\s+", " ", regex=True)
        .str.strip()
    )
    merged.loc[need_name_join, "District"] = merged.loc[need_name_join, "__name_key__"].map(name_map)
    merged.drop(columns=["__name_key__"], inplace=True)

# Create location column
merged["location"] = merged["District"].fillna("")

# --- SHAPE to dashboard schema ---
# Replace "round" with explicit Branch Code field
final = merged[
    [
        "College Name",   # -> college
        "Branch Name",    # -> branch
        "Branch Code",    # -> branch_code
        "Category",       # -> category
        "Percentile",     # -> cutoff
        "location",       # -> location
    ]
].rename(
    columns={
        "College Name": "college",
        "Branch Name": "branch",
        "Branch Code": "branch_code",
        "Category": "category",
        "Percentile": "cutoff",
    }
)

# Remove rows with missing essential fields
final = final.dropna(subset=["college", "branch", "branch_code", "category", "cutoff"])

# --- DEDUPLICATE RULE ---
# If multiple rows exist for same (college, branch, branch_code, category),
# keep the row with the MAX cutoff (conservative). Location = first.
final = (
    final.sort_values("cutoff", ascending=False)
    .groupby(["college", "branch", "branch_code", "category"], as_index=False)
    .agg({"cutoff": "max", "location": "first"})
)

# --- SAVE ---
# JSON for Vite fetch
final.to_json(JSON_OUT, orient="records")
# Also emit a grouped name some frontends expect
final.to_json(JSON_OUT_GROUPED, orient="records")
# CSV (optional, same schema)
final.to_csv(CSV_OUT, index=False)

print(f"✅ Exported: {JSON_OUT} ({len(final)} rows)")
print(f"✅ Exported: {JSON_OUT_GROUPED} ({len(final)} rows)")
print(f"✅ Exported: {CSV_OUT} ({len(final)} rows)")
