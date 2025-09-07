import React, { useEffect, useMemo, useState, useTransition } from "react";
import { useAuth } from "@/auth/AuthContext";
import { motion } from "framer-motion";
import {
  Download,
  FileSpreadsheet,
  LogOut,
  Search,
  BarChart3,
  ChevronDown,
  TrendingUp,
  Building2,
  School,
  MapPin,
  Layers,
} from "lucide-react";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
} from "recharts";

// shadcn/ui components
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";

// Multi-select primitives
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";

// -----------------------------
// Types & Utils
// -----------------------------
export type Row = {
  college: string;
  branch?: string | null;
  branch_code?: string | number | null; // NEW
  category?: string | null; // e.g., GOPENH, LOPENO, DEFOBCS, EWS, MI
  cutoff: number; // percentile threshold
  location?: string | null; // district / city
};

type Props = { pageSize?: number };

const CATEGORY_ALL = "__ALL__"; // for the base category select

function clampPercentile(v: string | number) {
  const n = Number(v);
  if (Number.isNaN(n)) return 0;
  return Math.max(0, Math.min(100, n));
}

const normalizeOption = (v?: string | number | null) => {
  const s = String(v ?? "").trim();
  return s.length === 0 ? "__UNKNOWN__" : s;
};
const displayLabel = (v: string) => (v === "__UNKNOWN__" ? "(Unknown)" : v);
const lc = (s?: string | null) => (s ?? "").trim().toLowerCase();

// Base categories shown in the first dropdown
const CATEGORY_BASES = [
  "OPEN",
  "OBC",
  "SC",
  "ST",
  "SEBC",
  "VJ",
  "NT1",
  "NT2",
  "NT3",
  "EWS",
  "MI", // Minority
];

// Seat pool multi-select (store values as H/O/S)
const SEAT_POOL_OPTIONS = [
  { label: "Home University", value: "H" },
  { label: "Outside University", value: "O" },
  { label: "State Level", value: "S" },
];
// Special quotas multi-select
const QUOTA_OPTIONS = [
  { label: "General (None)", value: "NONE" }, // 👈 new
  { label: "Ladies", value: "L" },
  { label: "Defense (DEF)", value: "DEF" },
  { label: "Physically Challenged (PWD)", value: "PWD" },
  { label: "Orphan", value: "ORPHAN" },
  { label: "TFWS", value: "TFWS" },
];

function buildCategoryCodes(
  base: string,
  seats: string[], // H/O/S
  quotas: string[] // L / DEF / PWD / ORPHAN / TFWS / NONE
): Set<string> {
  const out = new Set<string>();
  const baseUp = (base || "").toUpperCase();
  const seatList = seats.length ? seats : ["H", "O", "S"]; // default: all seats
  const quotaList = [...quotas];

  // If no base selected (All Categories), leave empty -> no category filtering
  if (!base || base === CATEGORY_ALL) return out;

  // Standalone tokens sometimes exist in datasets
  if (baseUp === "EWS" || baseUp === "MI") {
    out.add(baseUp); // allow plain EWS / MI
  }

  // General case: explicit NONE or no quota selected
  if (quotaList.length === 0 || quotaList.includes("NONE")) {
    seatList.forEach((s) => out.add(`G${baseUp}${s}`));
  }

  // Other special quotas
  for (const q of quotaList) {
    if (q === "NONE") continue; // already handled
    if (q === "L") {
      seatList.forEach((s) => out.add(`L${baseUp}${s}`));
    } else if (q === "TFWS" || q === "ORPHAN") {
      out.add(q); // plain variant
      seatList.forEach((s) => out.add(`${q}${baseUp}${s}`));
    } else {
      // DEF / PWD
      seatList.forEach((s) => out.add(`${q}${baseUp}${s}`));
    }
  }

  return out;
}

export function isEligible(
  row: Row,
  percentile: number,
  branches: string[], // multi-select
  allowedCategories: Set<string>,
  districts: string[] // multi-select
) {
  const passesPercentile = percentile + 0.5 >= (row.cutoff ?? 0);

  // Branch filter (empty = Any Branch)
  const rowBranch = displayLabel(normalizeOption(row.branch)).toLowerCase();
  const selectedBranches = new Set(
    (branches || []).map((b) => b.toLowerCase())
  );
  const passesBranch =
    selectedBranches.size === 0 || selectedBranches.has(rowBranch);

  // Category filter (empty set means "no filter")
  const cat = normalizeOption(row.category).toUpperCase();
  const passesCategory =
    allowedCategories.size === 0 || allowedCategories.has(cat);

  // District filter (empty = Any District)
  const rowDistrict = lc(row.location);
  const selectedDistricts = new Set((districts || []).map(lc));
  const passesDistrict =
    selectedDistricts.size === 0 || selectedDistricts.has(rowDistrict);

  return passesPercentile && passesBranch && passesCategory && passesDistrict;
}

function toCSV(rows: any[]) {
  if (!rows.length) return "";
  const headers = Object.keys(rows[0]);
  const escape = (val: any) =>
    typeof val === "string" &&
    (val.includes(",") || val.includes("\n") || val.includes('"'))
      ? `"${val.replace(/"/g, '""')}"`
      : val ?? "";
  const lines = [
    headers.join(","),
    ...rows.map((r: any) => headers.map((h) => escape(r[h] ?? "")).join(",")),
  ];
  return lines.join("\n");
}

function saveBlob(content: string | Blob, filename: string) {
  const blob =
    content instanceof Blob
      ? content
      : new Blob([content], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

const usePagination = (data: Row[], pageSize: number) => {
  const [page, setPage] = useState(1);
  const totalPages = Math.max(1, Math.ceil(data.length / pageSize));
  const current = useMemo(() => {
    const start = (page - 1) * pageSize;
    return data.slice(start, start + pageSize);
  }, [data, page, pageSize]);
  useEffect(() => {
    if (page > totalPages) setPage(1);
  }, [totalPages, page]);
  return { page, setPage, totalPages, current };
};

// -----------------------------
// Subcomponents
// -----------------------------
function HeaderBar() {
  const { signOut } = useAuth();
  return (
    <header className="w-full sticky top-0 z-30 bg-white/80 backdrop-blur supports-[backdrop-filter]:bg-white/60 border-b">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Layers className="h-6 w-6" />
          <div>
            <p className="font-semibold leading-tight">
              MHT-CET Counsellor Pro
            </p>
            <p className="text-xs text-zinc-500">
              Cutoffs updated till CAP Round 1 (2025)
            </p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <Badge variant="secondary" className="hidden sm:inline-flex">
            Counsellor: You
          </Badge>
          <Button
            variant="outline"
            size="sm"
            className="gap-2"
            onClick={signOut}
          >
            <LogOut className="h-4 w-4" /> Logout
          </Button>
        </div>
      </div>
    </header>
  );
}

// ---- Filters ----
export type FiltersProps = {
  studentName: string;
  setStudentName: (v: string) => void;
  percentileInput: string;
  setPercentileInput: (v: string) => void;
  branchInput: string[];
  setBranchInput: (v: string[]) => void;
  districtInput: string[];
  setDistrictInput: (v: string[]) => void;

  // NEW 3-way category selection
  categoryBase: string; // OPEN / OBC / ... / EWS / MI / __ALL__
  setCategoryBase: (v: string) => void;
  seatPools: string[]; // H/O/S (multi)
  setSeatPools: (v: string[]) => void;
  quotas: string[]; // L/DEF/PWD/ORPHAN/TFWS (multi)
  setQuotas: (v: string[]) => void;

  BRANCHES: string[];
  DISTRICTS: string[];
  hasLoaded: boolean;
  loading: boolean;
  loadError: string | null;
  onSearch: () => void;
  onExportPDF: () => void;
  onExportExcel: () => void;
};

const Filters = React.memo(function Filters({
  studentName,
  setStudentName,
  percentileInput,
  setPercentileInput,
  branchInput,
  setBranchInput,
  districtInput,
  setDistrictInput,
  categoryBase,
  setCategoryBase,
  seatPools,
  setSeatPools,
  quotas,
  setQuotas,
  BRANCHES,
  DISTRICTS,
  hasLoaded,
  loading,
  loadError,
  onSearch,
  onExportPDF,
  onExportExcel,
}: FiltersProps) {
  const seatSummary =
    seatPools.length === 0
      ? "Any Seat"
      : seatPools.length <= 2
      ? seatPools.join(", ")
      : `${seatPools.length} selected`;
  const quotaSummary =
    quotas.length === 0
      ? "None"
      : quotas.length <= 2
      ? quotas.join(", ")
      : `${quotas.length} selected`;

  return (
    <Card className="shadow-sm">
      <CardHeader className="pb-3">
        <CardTitle className="text-base flex items-center gap-2">
          <Search className="h-4 w-4" /> Search Filters
        </CardTitle>
        <CardDescription>
          Enter student details to find eligible colleges.
        </CardDescription>
      </CardHeader>

      <div className="px-4 -mt-2 pb-1">
        {!hasLoaded && !loading && !loadError && (
          <div className="text-xs text-zinc-600">
            Data is <b>not loaded</b> yet. Click{" "}
            <span className="font-medium">Search</span> to load cutoffs.
          </div>
        )}
        {loading && <div className="text-xs text-zinc-600">Loading data…</div>}
        {loadError && (
          <div className="text-xs text-red-600">
            Failed to load data: {loadError}. Click Search to retry.
          </div>
        )}
      </div>

      <CardContent className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-6 gap-4">
        <div className="space-y-2">
          <Label>Student Name</Label>
          <Input
            value={studentName}
            onChange={(e) => setStudentName(e.target.value)}
            placeholder="e.g. Asha Kulkarni"
          />
        </div>

        <div className="space-y-2">
          <Label>Percentile</Label>
          <Input
            inputMode="decimal"
            value={percentileInput}
            onChange={(e) => setPercentileInput(e.target.value)}
            onBlur={(e) =>
              setPercentileInput(
                String(clampPercentile(Number(e.target.value)))
              )
            }
            placeholder="0–100"
          />
          <p className="text-xs text-zinc-500">Eligible if ≥ college cutoff</p>
        </div>

        {/* Category Base (single) */}
        <div className="space-y-2">
          <Label>Category</Label>
          <Select
            value={categoryBase}
            onValueChange={(v) => setCategoryBase(v)}
          >
            <SelectTrigger className="w-full">
              <SelectValue placeholder="All Categories" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={CATEGORY_ALL}>All Categories</SelectItem>
              {CATEGORY_BASES.map((c) => (
                <SelectItem key={c} value={c}>
                  {c}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {/* Seat Pool (multi) */}
        <div className="space-y-2">
          <Label>Seat Pool</Label>
          <Popover>
            <PopoverTrigger asChild>
              <Button
                variant="outline"
                role="combobox"
                className="w-full justify-between"
              >
                {seatSummary}
                <ChevronDown className="ml-0 -translate-x-2 h-4 w-4 opacity-50" />
              </Button>
            </PopoverTrigger>
            <PopoverContent className="p-0 w-[280px]">
              <Command>
                <CommandInput placeholder="Search seat pool…" />
                <CommandList>
                  <CommandEmpty>No option found.</CommandEmpty>
                  <CommandGroup>
                    {SEAT_POOL_OPTIONS.map((s) => {
                      const checked = seatPools.includes(s.value);
                      return (
                        <CommandItem
                          key={s.value}
                          value={s.label}
                          onSelect={() => {
                            if (checked)
                              setSeatPools(
                                seatPools.filter((x) => x !== s.value)
                              );
                            else setSeatPools([...seatPools, s.value]);
                          }}
                        >
                          <Checkbox checked={checked} className="mr-2" />{" "}
                          {s.label}
                        </CommandItem>
                      );
                    })}
                  </CommandGroup>
                </CommandList>
              </Command>
              <div className="flex items-center justify-between border-t p-2">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setSeatPools([])}
                >
                  Clear
                </Button>
                <span className="text-xs text-zinc-500">
                  {seatPools.length} selected
                </span>
              </div>
            </PopoverContent>
          </Popover>
        </div>

        {/* Special Quota (multi) */}
        <div className="space-y-2">
          <Label>Special Quota</Label>
          <Popover>
            <PopoverTrigger asChild>
              <Button
                variant="outline"
                role="combobox"
                className="w-full justify-between"
              >
                {quotaSummary}
                <ChevronDown className="ml-0 -translate-x-2 h-4 w-4 opacity-50" />
              </Button>
            </PopoverTrigger>
            <PopoverContent className="p-0 w-[320px]">
              <Command>
                <CommandInput placeholder="Search quota…" />
                <CommandList>
                  <CommandEmpty>No quota found.</CommandEmpty>
                  <CommandGroup>
                    {QUOTA_OPTIONS.map((q) => {
                      const checked = quotas.includes(q.value);
                      return (
                        <CommandItem
                          key={q.value}
                          value={q.label}
                          onSelect={() => {
                            if (checked)
                              setQuotas(quotas.filter((x) => x !== q.value));
                            else setQuotas([...quotas, q.value]);
                          }}
                        >
                          <Checkbox checked={checked} className="mr-2" />{" "}
                          {q.label}
                        </CommandItem>
                      );
                    })}
                  </CommandGroup>
                </CommandList>
              </Command>
              <div className="flex items-center justify-between border-t p-2">
                <Button variant="ghost" size="sm" onClick={() => setQuotas([])}>
                  Clear
                </Button>
                <span className="text-xs text-zinc-500">
                  {quotas.length} selected
                </span>
              </div>
            </PopoverContent>
          </Popover>
        </div>

        {/* Branch Multi-select */}
        <div className="space-y-2 xl:col-span-2">
          <Label>Branch</Label>
          <Popover>
            <PopoverTrigger asChild>
              <Button
                variant="outline"
                role="combobox"
                className="w-full justify-between"
              >
                {branchInput.length === 0
                  ? "Any Branch"
                  : branchInput.length <= 2
                  ? branchInput.join(", ")
                  : `${branchInput.length} selected`}
                <ChevronDown className="ml-0 -translate-x-2 h-4 w-4 opacity-50" />
              </Button>
            </PopoverTrigger>
            <PopoverContent className="p-0 w-[320px]">
              <Command>
                <CommandInput placeholder="Search branches…" />
                <CommandList>
                  <CommandEmpty>No branch found.</CommandEmpty>
                  <CommandGroup>
                    {BRANCHES.map((b) => {
                      const checked = branchInput.includes(b);
                      return (
                        <CommandItem
                          key={b}
                          value={b}
                          onSelect={() => {
                            if (checked)
                              setBranchInput(
                                branchInput.filter((x) => x !== b)
                              );
                            else setBranchInput([...branchInput, b]);
                          }}
                        >
                          <Checkbox checked={checked} className="mr-2" /> {b}
                        </CommandItem>
                      );
                    })}
                  </CommandGroup>
                </CommandList>
              </Command>
              <div className="flex items-center justify-between border-t p-2">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setBranchInput([])}
                >
                  Clear
                </Button>
                <span className="text-xs text-zinc-500">
                  {branchInput.length} selected
                </span>
              </div>
            </PopoverContent>
          </Popover>
        </div>

        {/* Districts Multi-select */}
        <div className="space-y-2 xl:col-span-2">
          <Label>Districts</Label>
          <Popover>
            <PopoverTrigger asChild>
              <Button
                variant="outline"
                role="combobox"
                className="w-full justify-between"
              >
                {districtInput.length === 0
                  ? "Any District"
                  : districtInput.length <= 2
                  ? districtInput.join(", ")
                  : `${districtInput.length} selected`}
                <ChevronDown className="ml-0 -translate-x-2 h-4 w-4 opacity-50" />
              </Button>
            </PopoverTrigger>
            <PopoverContent className="p-0 w-[380px]">
              <Command>
                <CommandInput placeholder="Search districts…" />
                <CommandList>
                  <CommandEmpty>No district found.</CommandEmpty>
                  <CommandGroup>
                    {DISTRICTS.map((d) => {
                      const checked = districtInput.includes(d);
                      return (
                        <CommandItem
                          key={d}
                          value={d}
                          onSelect={() => {
                            if (checked)
                              setDistrictInput(
                                districtInput.filter((x) => x !== d)
                              );
                            else setDistrictInput([...districtInput, d]);
                          }}
                        >
                          <Checkbox checked={checked} className="mr-2" /> {d}
                        </CommandItem>
                      );
                    })}
                  </CommandGroup>
                </CommandList>
              </Command>
              <div className="flex items-center justify-between border-t p-2">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setDistrictInput([])}
                >
                  Clear
                </Button>
                <span className="text-xs text-zinc-500">
                  {districtInput.length} selected
                </span>
              </div>
            </PopoverContent>
          </Popover>
        </div>
      </CardContent>

      <CardFooter className="flex flex-wrap gap-2 justify-end">
        <Button onClick={onSearch} disabled={loading} className="gap-2">
          <Search className="h-4 w-4" /> Search
        </Button>
        <Button
          variant="outline"
          onClick={onExportPDF}
          disabled={loading || !hasLoaded}
          className="gap-2"
        >
          <Download className="h-4 w-4" /> Export PDF
        </Button>
        <Button
          variant="outline"
          onClick={onExportExcel}
          disabled={loading || !hasLoaded}
          className="gap-2"
        >
          <FileSpreadsheet className="h-4 w-4" /> Export Excel
        </Button>
      </CardFooter>
    </Card>
  );
});

// ---- Results ----
export type ResultsProps = {
  hasLoaded: boolean;
  loading: boolean;
  filteredSorted: Row[];
  current: Row[];
  pageSize: number;
  page: number;
  totalPages: number;
  setPage: (n: number) => void;
  sortKey: "cutoff" | "college" | "branch";
  sortAsc: boolean;
  setSortKey: (k: "cutoff" | "college" | "branch") => void;
  setSortAsc: (updater: (prev: boolean) => boolean) => void;
};

const Results = React.memo(function Results({
  hasLoaded,
  loading,
  filteredSorted,
  current,
  pageSize,
  page,
  totalPages,
  setPage,
  sortKey,
  sortAsc,
  setSortKey,
  setSortAsc,
}: ResultsProps) {
  return (
    <Card className="shadow-sm">
      <CardHeader className="pb-3">
        <CardTitle className="text-base flex items-center gap-2">
          <School className="h-4 w-4" /> Results: {filteredSorted.length}{" "}
          Eligible Colleges (Top {pageSize})
        </CardTitle>
      </CardHeader>
      <CardContent className="overflow-x-auto">
        {!hasLoaded && !loading && (
          <div className="text-sm text-zinc-600 p-3">
            No data loaded. Click <span className="font-medium">Search</span> to
            load cutoffs.
          </div>
        )}
        {loading && (
          <div className="text-sm text-zinc-600 p-3">Loading data…</div>
        )}
        {hasLoaded && !loading && (
          <>
            <div className="flex items-center gap-2 mb-2 text-sm text-zinc-600">
              <span>Sort by:</span>
              <button
                className="inline-flex items-center gap-1 px-2 py-1 rounded border"
                onClick={() => {
                  setSortKey("cutoff");
                  setSortAsc((k) => (sortKey === "cutoff" ? !k : false));
                }}
              >
                Cutoff{" "}
                <ChevronDown
                  className={`h-3 w-3 ${
                    sortKey === "cutoff" ? "opacity-100" : "opacity-40"
                  }`}
                />
              </button>
              <button
                className="inline-flex items-center gap-1 px-2 py-1 rounded border"
                onClick={() => {
                  setSortKey("college");
                  setSortAsc((k) => (sortKey === "college" ? !k : true));
                }}
              >
                College{" "}
                <ChevronDown
                  className={`h-3 w-3 ${
                    sortKey === "college" ? "opacity-100" : "opacity-40"
                  }`}
                />
              </button>
              <button
                className="inline-flex items-center gap-1 px-2 py-1 rounded border"
                onClick={() => {
                  setSortKey("branch");
                  setSortAsc((k) => (sortKey === "branch" ? !k : true));
                }}
              >
                Branch{" "}
                <ChevronDown
                  className={`h-3 w-3 ${
                    sortKey === "branch" ? "opacity-100" : "opacity-40"
                  }`}
                />
              </button>
            </div>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="min-w-[220px]">College Name</TableHead>
                  <TableHead>Branch</TableHead>
                  <TableHead>Category</TableHead>
                  <TableHead className="text-right">Cutoff %</TableHead>
                  <TableHead>Branch Code</TableHead>
                  <TableHead className="min-w-[120px]">Location</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {current.map((r, idx) => (
                  <TableRow key={`${r.college}-${r.branch}-${idx}`}>
                    <TableCell className="font-medium flex items-center gap-2">
                      <Building2 className="h-4 w-4" />
                      {r.college}
                    </TableCell>
                    <TableCell>
                      {displayLabel(normalizeOption(r.branch))}
                    </TableCell>
                    <TableCell>
                      <Badge variant="secondary">
                        {displayLabel(normalizeOption(r.category))}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right font-semibold">
                      {Number(r.cutoff).toFixed(2)}
                    </TableCell>
                    <TableCell>{String(r.branch_code ?? "-")}</TableCell>
                    <TableCell className="flex items-center gap-1">
                      <MapPin className="h-4 w-4" />
                      {r.location ?? "-"}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            {filteredSorted.length > pageSize && (
              <div className="text-xs text-zinc-500 mt-2">
                Showing only top {pageSize} results for performance.
              </div>
            )}
            {filteredSorted.length > pageSize && (
              <div className="flex items-center justify-between mt-4 text-sm">
                <span>
                  Page {page} of {totalPages}
                </span>
                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setPage(Math.max(1, page - 1))}
                  >
                    Prev
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setPage(Math.min(totalPages, page + 1))}
                  >
                    Next
                  </Button>
                </div>
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
});

// ---- Quick Stats ----
export type QuickStatsData = {
  count: number;
  top3: string[];
  range: string;
  lineData: any[];
};
export type QuickStatsProps = {
  hasLoaded: boolean;
  loading: boolean;
  appliedBranches: string[];
  data: QuickStatsData;
};

const QuickStats = React.memo(function QuickStats({
  hasLoaded,
  loading,
  appliedBranches,
  data,
}: QuickStatsProps) {
  const branchLabel =
    appliedBranches.length === 0
      ? "All Branches"
      : appliedBranches.length <= 2
      ? appliedBranches.join(", ")
      : `${appliedBranches.length} branches`;

  return (
    <Card className="shadow-sm">
      <CardHeader className="pb-3">
        <CardTitle className="text-base flex items-center gap-2">
          <BarChart3 className="h-4 w-4" /> Quick Stats
        </CardTitle>
        <CardDescription>
          Insights to discuss with students & parents
        </CardDescription>
      </CardHeader>
      <CardContent>
        {!hasLoaded && !loading && (
          <div className="text-sm text-zinc-600">No data loaded yet.</div>
        )}
        {loading && <div className="text-sm text-zinc-600">Loading…</div>}
        {hasLoaded && !loading && (
          <>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="rounded-2xl border p-4">
                <p className="text-xs text-zinc-500">Eligible Colleges</p>
                <p className="text-2xl font-semibold">{data.count}</p>
              </div>
              <div className="rounded-2xl border p-4">
                <p className="text-xs text-zinc-500">Top Matches</p>
                <div className="text-sm space-y-1">
                  {data.top3.length ? (
                    data.top3.map((c, i) => (
                      <div
                        key={`${c}-${i}`}
                        className="flex items-center gap-2"
                      >
                        <span className="text-zinc-500">#{i + 1}</span>{" "}
                        <span className="font-medium">{c}</span>
                      </div>
                    ))
                  ) : (
                    <span className="text-zinc-500">
                      No matches for current filters
                    </span>
                  )}
                </div>
              </div>
              <div className="rounded-2xl border p-4">
                <p className="text-xs text-zinc-500">
                  Cutoff Range ({branchLabel})
                </p>
                <div className="flex items-center gap-2">
                  <TrendingUp className="h-4 w-4" />
                  <p className="text-lg font-semibold">{data.range}</p>
                </div>
              </div>
            </div>

            <div className="mt-6 h-56">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart
                  data={data.lineData}
                  margin={{ left: 8, right: 8, top: 8, bottom: 8 }}
                >
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="idx" tickFormatter={(v) => String(v)} />
                  <YAxis domain={[0, 100]} />
                  <Tooltip
                    formatter={(value: any, _name: any, item: any) => [
                      value,
                      item?.payload?.label,
                    ]}
                  />
                  <Line
                    type="monotone"
                    dataKey="cutoff"
                    strokeWidth={2}
                    dot={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
});

// -----------------------------
// Main Component
// -----------------------------
export default function MhtCetCounsellorDashboard({ pageSize = 50 }: Props) {
  const [isPending, startTransition] = useTransition();

  // Facets (tiny file on mount; heavy dataset stays lazy)
  const [facets, setFacets] = useState<{
    branches: string[];
    categories: string[];
    districts: string[];
  }>({
    branches: [],
    categories: [],
    districts: [],
  });
  const [facetsLoading, setFacetsLoading] = useState(false);
  const [facetsError, setFacetsError] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        setFacetsLoading(true);
        const url = `${
          import.meta.env.BASE_URL
        }mhtcet_facets.json?v=${Date.now()}`;
        const r = await fetch(url, { cache: "no-store" });
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        const json: any = await r.json();
        if (!mounted) return;
        setFacets({
          branches: Array.isArray(json?.branches) ? json.branches : [],
          categories: Array.isArray(json?.categories) ? json.categories : [],
          districts: Array.isArray(json?.districts) ? json.districts : [],
        });
      } catch (e: any) {
        if (!mounted) return;
        setFacetsError(e?.message || String(e));
        setFacets({
          branches: [
            "CS",
            "IT",
            "ENTC",
            "Mechanical",
            "Civil",
            "Electrical",
            "Chemical",
            "AIML",
            "Data Science",
            "Instrumentation",
          ],
          categories: ["GOPENH", "GOPENO", "GOPENS"],
          districts: [
            "Mumbai",
            "Pune",
            "Nagpur",
            "Thane",
            "Nashik",
            "Aurangabad",
            "Solapur",
          ],
        });
      } finally {
        if (mounted) setFacetsLoading(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  // Heavy dataset (load only on Search)
  const [DATA, setDATA] = useState<Row[]>([]);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  async function loadDataOnce(): Promise<boolean> {
    if (hasLoaded || loading) return true;
    try {
      setLoading(true);
      setLoadError(null);
      // IMPORTANT: aligned to the Python export that includes branch_code
      const r = await fetch("/mhtcet_cutoffs.json", { cache: "force-cache" });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const json = await r.json();
      setDATA(Array.isArray(json) ? json : []);
      setHasLoaded(true);
      return true;
    } catch (e: any) {
      setLoadError(e?.message || String(e));
      return false;
    } finally {
      setLoading(false);
    }
  }

  // Staged inputs
  const [studentName, setStudentName] = useState("");
  const [percentileInput, setPercentileInput] = useState("89.56");
  const [branchInput, setBranchInput] = useState<string[]>([]);
  const [districtInput, setDistrictInput] = useState<string[]>([]);

  // New 3-way category states
  const [categoryBase, setCategoryBase] = useState<string>(CATEGORY_ALL);
  const [seatPoolsInput, setSeatPools] = useState<string[]>([]); // H/O/S
  const [quotaInput, setQuotas] = useState<string[]>([]); // L/DEF/PWD/ORPHAN/TFWS

  // Applied snapshot
  const [applied, setApplied] = useState({
    percentile: clampPercentile(89.56),
    branches: [] as string[],
    districts: [] as string[],
    categoryBase: CATEGORY_ALL as string,
    seatPools: [] as string[],
    quotas: [] as string[],
  });

  type SortKey = "cutoff" | "college" | "branch";
  const [sortKey, setSortKey] = useState<SortKey>("cutoff");
  const [sortAsc, setSortAsc] = useState(false);

  const BRANCHES = useMemo(
    () =>
      Array.from(
        new Set(
          (facets.branches ?? []).map((b) => displayLabel(normalizeOption(b)))
        )
      ).sort(),
    [facets]
  );
  const DISTRICTS = useMemo(() => {
    if (facets.districts && facets.districts.length) {
      return Array.from(new Set(facets.districts.map((d) => d.trim()))).sort();
    }
    if (hasLoaded && DATA.length) {
      return Array.from(
        new Set(DATA.map((d) => (d.location ?? "").trim()).filter(Boolean))
      ).sort();
    }
    return [] as string[];
  }, [facets.districts, hasLoaded, DATA]);

  // Filter/sort using the APPLIED snapshot
  const filteredSorted = useMemo(() => {
    if (!hasLoaded || loading || loadError) return [] as Row[];
    const allowedCats = buildCategoryCodes(
      applied.categoryBase,
      applied.seatPools,
      applied.quotas
    );
    const out = DATA.filter((r) =>
      isEligible(
        r,
        applied.percentile,
        applied.branches,
        allowedCats,
        applied.districts
      )
    ).sort((a, b) => {
      const va = (a as any)[sortKey];
      const vb = (b as any)[sortKey];
      if (typeof va === "number" && typeof vb === "number")
        return sortAsc ? va - vb : vb - va;
      return sortAsc
        ? String(va).localeCompare(String(vb))
        : String(vb).localeCompare(String(va));
    });
    return out.slice(0, Math.max(1, pageSize));
  }, [
    DATA,
    hasLoaded,
    loading,
    loadError,
    applied,
    sortKey,
    sortAsc,
    pageSize,
  ]);

  const { page, setPage, totalPages, current } = usePagination(
    filteredSorted,
    pageSize
  );

  const quickStats = useMemo(() => {
    if (!hasLoaded || loading || loadError)
      return { count: 0, top3: [], range: "–", lineData: [] } as QuickStatsData;

    const count = filteredSorted.length;
    const top3 = [...filteredSorted]
      .sort((a, b) => (b.cutoff ?? 0) - (a.cutoff ?? 0))
      .slice(0, 3)
      .map((r) => r.college);

    const branchSet = new Set(applied.branches.map((b) => b.toLowerCase()));
    const branchRows = (
      applied.branches.length === 0
        ? filteredSorted
        : filteredSorted.filter((r) =>
            branchSet.has(displayLabel(normalizeOption(r.branch)).toLowerCase())
          )
    )
      .filter((r) => typeof r.cutoff === "number")
      .sort((a, b) => (a.cutoff ?? 0) - (b.cutoff ?? 0));

    const min = branchRows[0]?.cutoff ?? 0;
    const max = branchRows[branchRows.length - 1]?.cutoff ?? 0;
    const range = `${min.toFixed(2)} – ${max.toFixed(2)}`;
    const lineData = branchRows.map((r, i) => ({
      idx: i + 1,
      cutoff: r.cutoff,
      label: `${r.college} (${displayLabel(normalizeOption(r.branch))})`,
    }));

    return { count, top3, range, lineData } as QuickStatsData;
  }, [filteredSorted, applied.branches, hasLoaded, loading, loadError]);

  // Actions
  const handleSearch = async () => {
    let ok = true;
    if (!hasLoaded) {
      ok = await loadDataOnce();
      if (!ok) return;
    }
    startTransition(() => {
      setApplied({
        percentile: clampPercentile(Number(percentileInput)),
        branches: [...branchInput],
        districts: [...districtInput],
        categoryBase: categoryBase,
        seatPools: [...seatPoolsInput],
        quotas: [...quotaInput],
      });
      setPage(1);
    });
  };

  const handleExportExcel = () => {
    const csv = toCSV(filteredSorted);
    saveBlob(csv, `eligible-colleges-${Date.now()}.csv`);
  };

  const handleExportPDF = async () => {
    try {
      const jspdfMod = await import("jspdf");
      const autoTableMod = await import("jspdf-autotable");
      const jsPDFCtor = (jspdfMod as any).jsPDF || (jspdfMod as any).default;
      const autoTable = (autoTableMod as any).default || autoTableMod;

      const doc = new jsPDFCtor({ unit: "pt", format: "a4" });
      const title = "MHT-CET Counsellor Pro – Eligibility Report";
      doc.setFontSize(16);
      doc.text(title, 40, 40);

      doc.setFontSize(11);
      const meta = `Student: ${
        studentName || "(Name not provided)"
      } | Percentile: ${applied.percentile}% | Category: ${
        applied.categoryBase === CATEGORY_ALL ? "All" : applied.categoryBase
      } | Seat: ${
        applied.seatPools.length ? applied.seatPools.join("/") : "Any"
      } | Quota: ${applied.quotas.length ? applied.quotas.join("/") : "None"}`;
      doc.text(meta, 40, 60);
      doc.text("Cutoffs updated till CAP Round 1 (2025)", 40, 78);

      autoTable(doc, {
        startY: 100,
        head: [
          [
            "College",
            "Branch",
            "Branch Code",
            "Category",
            "Cutoff",
            "Location",
          ],
        ],
        body: filteredSorted.map((r) => [
          r.college,
          displayLabel(normalizeOption(r.branch)),
          String(r.branch_code ?? "-"),
          displayLabel(normalizeOption(r.category)),
          r.cutoff,
          r.location ?? "-",
        ]),
        styles: { fontSize: 9 },
        headStyles: { fillColor: [24, 24, 27] },
        theme: "striped",
      });

      const footerY = (doc as any).lastAutoTable
        ? (doc as any).lastAutoTable.finalY + 30
        : 780;
      doc.setFontSize(10);
      doc.text("Generated by MHT-CET Counsellor Pro", 40, footerY);

      doc.save(`MHTCET-Report-${Date.now()}.pdf`);
    } catch (err) {
      alert(`Failed to generate PDF: ${String((err as any)?.message || err)}`);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-b from-white to-zinc-50">
      <HeaderBar />
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 grid grid-cols-1 xl:grid-cols-3 gap-6">
        <motion.section
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3 }}
          className="xl:col-span-2 space-y-6"
        >
          <Filters
            studentName={studentName}
            setStudentName={setStudentName}
            percentileInput={percentileInput}
            setPercentileInput={setPercentileInput}
            branchInput={branchInput}
            setBranchInput={setBranchInput}
            districtInput={districtInput}
            setDistrictInput={setDistrictInput}
            categoryBase={categoryBase}
            setCategoryBase={setCategoryBase}
            seatPools={seatPoolsInput}
            setSeatPools={setSeatPools}
            quotas={quotaInput}
            setQuotas={setQuotas}
            BRANCHES={BRANCHES}
            DISTRICTS={DISTRICTS}
            hasLoaded={hasLoaded}
            loading={loading}
            loadError={loadError}
            onSearch={handleSearch}
            onExportPDF={handleExportPDF}
            onExportExcel={handleExportExcel}
          />
          <Results
            hasLoaded={hasLoaded}
            loading={loading}
            filteredSorted={filteredSorted}
            current={current}
            pageSize={pageSize}
            page={page}
            totalPages={totalPages}
            setPage={setPage}
            sortKey={sortKey}
            sortAsc={sortAsc}
            setSortKey={setSortKey}
            setSortAsc={setSortAsc}
          />
        </motion.section>
        <motion.aside
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, delay: 0.05 }}
          className="space-y-6"
        >
          <QuickStats
            hasLoaded={hasLoaded}
            loading={loading}
            appliedBranches={applied.branches}
            data={quickStats}
          />
          <Card className="shadow-sm">
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Premium Feature</CardTitle>
              <CardDescription>
                Generate a branded student report
              </CardDescription>
            </CardHeader>
            <CardContent className="text-sm text-zinc-600">
              Click <span className="font-medium">Export PDF</span> to create a
              nicely formatted PDF with student details, current filters and
              eligible colleges. Footer:{" "}
              <em>“Generated by MHT-CET Counsellor Pro.”</em>
            </CardContent>
          </Card>
        </motion.aside>
      </main>
    </div>
  );
}

// -----------------------------
// Dev sanity tests
// -----------------------------
if (typeof window !== "undefined" && import.meta.env.MODE !== "production") {
  const rowA: Row = {
    college: "Test",
    branch: "CS",
    branch_code: "123",
    category: "GOPENH",
    cutoff: 90,
    location: "Pune",
  };
  const rowB: Row = {
    college: "Test B",
    branch: "IT",
    branch_code: 456,
    category: "DEFOBCS",
    cutoff: 80,
    location: "Mumbai",
  };
  // All categories (no category filtering), any seat, no quota
  let allowed = buildCategoryCodes(CATEGORY_ALL, [], []);
  console.assert(
    isEligible(rowA, 95, [], allowed, []) === true,
    "T1: all categories pass when allowed set empty"
  );
  // Category OPEN, seats H/O/S, no quota -> GOPEN(H/O/S)
  allowed = buildCategoryCodes("OPEN", [], []);
  console.assert(
    isEligible(rowA, 95, [], allowed, []) === true,
    "T2: GOPENH should pass"
  );
  // Category OBC + seat S + DEF quota
  allowed = buildCategoryCodes("OBC", ["S"], ["DEF"]);
  console.assert(
    isEligible(rowB, 85, ["IT"], allowed, ["mumbai"]) === true,
    "T3: DEF + OBC + S"
  );
}
