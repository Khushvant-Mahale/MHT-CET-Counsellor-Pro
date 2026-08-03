import React, { useEffect, useMemo, useState, useTransition } from "react";
import { motion } from "framer-motion";
import {
  Download,
  FileSpreadsheet,
  Search,
  BarChart3,
  ChevronDown,
  TrendingUp,
  Building2,
  School,
  MapPin,
  Sparkles,
  Filter,
  GraduationCap,
  SlidersHorizontal,
  ArrowUpDown,
} from "lucide-react";
import {
  AreaChart,
  Area,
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
  branch_code?: string | number | null;
  category?: string | null;
  cutoff: number;
  location?: string | null;
};

type Props = { pageSize?: number };

const CATEGORY_ALL = "__ALL__";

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
  "MI",
];

const SEAT_POOL_OPTIONS = [
  { label: "Home University", value: "H" },
  { label: "Outside University", value: "O" },
  { label: "State Level", value: "S" },
];

const QUOTA_OPTIONS = [
  { label: "General (None)", value: "NONE" },
  { label: "Ladies", value: "L" },
  { label: "Defense (DEF)", value: "DEF" },
  { label: "Physically Challenged (PWD)", value: "PWD" },
  { label: "Orphan", value: "ORPHAN" },
  { label: "TFWS", value: "TFWS" },
];

function buildCategoryCodes(
  base: string,
  seats: string[],
  quotas: string[]
): Set<string> {
  const out = new Set<string>();
  const baseUp = (base || "").toUpperCase();
  const seatList = seats.length ? seats : ["H", "O", "S"];
  const quotaList = [...quotas];

  if (!base || base === CATEGORY_ALL) return out;

  if (baseUp === "EWS" || baseUp === "MI") {
    out.add(baseUp);
  }

  if (quotaList.length === 0 || quotaList.includes("NONE")) {
    seatList.forEach((s) => out.add(`G${baseUp}${s}`));
  }

  for (const q of quotaList) {
    if (q === "NONE") continue;
    if (q === "L") {
      seatList.forEach((s) => out.add(`L${baseUp}${s}`));
    } else if (q === "TFWS" || q === "ORPHAN") {
      out.add(q);
      seatList.forEach((s) => out.add(`${q}${baseUp}${s}`));
    } else {
      seatList.forEach((s) => out.add(`${q}${baseUp}${s}`));
    }
  }

  return out;
}

export function isEligible(
  row: Row,
  percentile: number,
  branches: string[],
  allowedCategories: Set<string>,
  districts: string[]
) {
  const passesPercentile = percentile + 0.5 >= (row.cutoff ?? 0);

  const rowBranch = displayLabel(normalizeOption(row.branch)).toLowerCase();
  const selectedBranches = new Set(
    (branches || []).map((b) => b.toLowerCase())
  );
  const passesBranch =
    selectedBranches.size === 0 || selectedBranches.has(rowBranch);

  const cat = normalizeOption(row.category).toUpperCase();
  const passesCategory =
    allowedCategories.size === 0 || allowedCategories.has(cat);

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
  return (
    <header className="w-full sticky top-0 z-40 bg-white/85 backdrop-blur-md border-b border-slate-200/80 shadow-sm transition-all">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-xl bg-gradient-to-tr from-blue-600 via-indigo-600 to-violet-600 flex items-center justify-center text-white shadow-md shadow-indigo-200">
            <GraduationCap className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="font-bold text-slate-900 tracking-tight leading-none text-lg sm:text-xl">
                MHT-CET Counsellor Pro
              </h1>
              <Badge className="bg-indigo-50 text-indigo-700 border-indigo-200 hover:bg-indigo-100 text-[10px] font-semibold px-2">
                PRO 2025
              </Badge>
            </div>
            <p className="text-xs text-slate-500 mt-0.5 flex items-center gap-1.5">
              <span>Cutoffs updated till CAP Round 1 (2025)</span>
            </p>
          </div>
        </div>

        <div className="hidden sm:flex items-center gap-2">
          <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-slate-100 border border-slate-200 text-xs font-medium text-slate-700">
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
            </span>
            <span>12,450+ Cutoffs Indexed</span>
          </div>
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
  categoryBase: string;
  setCategoryBase: (v: string) => void;
  seatPools: string[];
  setSeatPools: (v: string[]) => void;
  quotas: string[];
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

const PRESET_PERCENTILES = ["99", "95", "90", "85", "80"];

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
    <Card className="border border-slate-200/80 shadow-sm rounded-2xl bg-white overflow-hidden">
      <CardHeader className="bg-gradient-to-r from-slate-50 via-indigo-50/30 to-blue-50/20 border-b border-slate-100 pb-4">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-blue-600/10 text-blue-600">
              <SlidersHorizontal className="h-5 w-5" />
            </div>
            <div>
              <CardTitle className="text-base font-bold text-slate-900">
                Eligibility Filter Engine
              </CardTitle>
              <CardDescription className="text-xs text-slate-500">
                Configure student score & preferences to compute cutoffs
              </CardDescription>
            </div>
          </div>
          {!hasLoaded && !loading && !loadError && (
            <Badge variant="outline" className="bg-amber-50 text-amber-700 border-amber-200 text-xs">
              Click Search to compute cutoffs
            </Badge>
          )}
          {loading && (
            <Badge variant="outline" className="bg-blue-50 text-blue-700 border-blue-200 text-xs animate-pulse">
              Processing data…
            </Badge>
          )}
          {loadError && (
            <Badge variant="outline" className="bg-red-50 text-red-700 border-red-200 text-xs">
              Error loading data
            </Badge>
          )}
        </div>
      </CardHeader>

      <CardContent className="pt-5 space-y-6">
        {/* Section 1: Student Details */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 bg-slate-50/60 p-4 rounded-xl border border-slate-100">
          <div className="space-y-1.5">
            <Label className="text-xs font-semibold text-slate-700 uppercase tracking-wider">
              Student Name
            </Label>
            <Input
              value={studentName}
              onChange={(e) => setStudentName(e.target.value)}
              placeholder="e.g. Asha Kulkarni"
              className="bg-white border-slate-200 focus-visible:ring-indigo-500"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label className="text-xs font-semibold text-slate-700 uppercase tracking-wider">
                MHT-CET Percentile
              </Label>
              <span className="text-[10px] text-slate-400">Range: 0 - 100</span>
            </div>
            <div className="flex items-center gap-2">
              <Input
                inputMode="decimal"
                value={percentileInput}
                onChange={(e) => setPercentileInput(e.target.value)}
                onBlur={(e) =>
                  setPercentileInput(
                    String(clampPercentile(Number(e.target.value)))
                  )
                }
                placeholder="e.g. 89.56"
                className="bg-white font-semibold text-indigo-950 border-slate-200 focus-visible:ring-indigo-500"
              />
            </div>
            <div className="flex items-center gap-1.5 pt-1">
              <span className="text-[10px] text-slate-400 font-medium mr-1">Presets:</span>
              {PRESET_PERCENTILES.map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPercentileInput(p)}
                  className={`text-[11px] font-medium px-2 py-0.5 rounded-md transition-all ${
                    percentileInput === p
                      ? "bg-indigo-600 text-white shadow-xs"
                      : "bg-white text-slate-600 hover:bg-slate-200 border border-slate-200"
                  }`}
                >
                  {p}%+
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Section 2: Reservation & Quota */}
        <div className="space-y-3">
          <h4 className="text-xs font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
            <Filter className="h-3.5 w-3.5 text-indigo-500" /> Category & Quota Settings
          </h4>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {/* Category Base */}
            <div className="space-y-1.5">
              <Label className="text-xs font-medium text-slate-600">Category Base</Label>
              <Select
                value={categoryBase}
                onValueChange={(v) => setCategoryBase(v)}
              >
                <SelectTrigger className="w-full bg-white border-slate-200">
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

            {/* Seat Pool */}
            <div className="space-y-1.5">
              <Label className="text-xs font-medium text-slate-600">Seat Pool</Label>
              <Popover>
                <PopoverTrigger asChild>
                  <Button
                    variant="outline"
                    role="combobox"
                    className="w-full justify-between bg-white border-slate-200 font-normal"
                  >
                    <span className="truncate">{seatSummary}</span>
                    <ChevronDown className="ml-1 h-4 w-4 shrink-0 opacity-50" />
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
                      className="text-xs h-7"
                    >
                      Clear
                    </Button>
                    <span className="text-[11px] text-slate-500 font-medium">
                      {seatPools.length} selected
                    </span>
                  </div>
                </PopoverContent>
              </Popover>
            </div>

            {/* Special Quota */}
            <div className="space-y-1.5">
              <Label className="text-xs font-medium text-slate-600">Special Quota</Label>
              <Popover>
                <PopoverTrigger asChild>
                  <Button
                    variant="outline"
                    role="combobox"
                    className="w-full justify-between bg-white border-slate-200 font-normal"
                  >
                    <span className="truncate">{quotaSummary}</span>
                    <ChevronDown className="ml-1 h-4 w-4 shrink-0 opacity-50" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="p-0 w-[300px]">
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
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setQuotas([])}
                      className="text-xs h-7"
                    >
                      Clear
                    </Button>
                    <span className="text-[11px] text-slate-500 font-medium">
                      {quotas.length} selected
                    </span>
                  </div>
                </PopoverContent>
              </Popover>
            </div>
          </div>
        </div>

        {/* Section 3: Branches & Districts */}
        <div className="space-y-3">
          <h4 className="text-xs font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
            <School className="h-3.5 w-3.5 text-blue-500" /> Academic & Location Preferences
          </h4>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Branch Multi-select */}
            <div className="space-y-1.5">
              <Label className="text-xs font-medium text-slate-600">Engineering Branch</Label>
              <Popover>
                <PopoverTrigger asChild>
                  <Button
                    variant="outline"
                    role="combobox"
                    className="w-full justify-between bg-white border-slate-200 font-normal"
                  >
                    <span className="truncate">
                      {branchInput.length === 0
                        ? "Any Branch"
                        : branchInput.length <= 2
                        ? branchInput.join(", ")
                        : `${branchInput.length} branches selected`}
                    </span>
                    <ChevronDown className="ml-1 h-4 w-4 shrink-0 opacity-50" />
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
                      className="text-xs h-7"
                    >
                      Clear
                    </Button>
                    <span className="text-[11px] text-slate-500 font-medium">
                      {branchInput.length} selected
                    </span>
                  </div>
                </PopoverContent>
              </Popover>
            </div>

            {/* Districts Multi-select */}
            <div className="space-y-1.5">
              <Label className="text-xs font-medium text-slate-600">Location / District</Label>
              <Popover>
                <PopoverTrigger asChild>
                  <Button
                    variant="outline"
                    role="combobox"
                    className="w-full justify-between bg-white border-slate-200 font-normal"
                  >
                    <span className="truncate">
                      {districtInput.length === 0
                        ? "Any District"
                        : districtInput.length <= 2
                        ? districtInput.join(", ")
                        : `${districtInput.length} districts selected`}
                    </span>
                    <ChevronDown className="ml-1 h-4 w-4 shrink-0 opacity-50" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="p-0 w-[340px]">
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
                      className="text-xs h-7"
                    >
                      Clear
                    </Button>
                    <span className="text-[11px] text-slate-500 font-medium">
                      {districtInput.length} selected
                    </span>
                  </div>
                </PopoverContent>
              </Popover>
            </div>
          </div>
        </div>
      </CardContent>

      <CardFooter className="bg-slate-50/80 border-t border-slate-100 p-4 flex flex-wrap gap-2.5 justify-between items-center">
        <div className="text-xs text-slate-500">
          Showing cutoff matches dynamically based on criteria
        </div>

        <div className="flex items-center gap-2">
          <Button
            onClick={onSearch}
            disabled={loading}
            className="bg-gradient-to-r from-blue-600 via-indigo-600 to-violet-600 hover:from-blue-700 hover:to-indigo-700 text-white shadow-md shadow-indigo-100 gap-2 font-medium px-5"
          >
            <Search className="h-4 w-4" /> Compute Eligible Colleges
          </Button>

          <Button
            variant="outline"
            onClick={onExportPDF}
            disabled={loading || !hasLoaded}
            className="gap-1.5 border-slate-200 text-slate-700 hover:bg-slate-100"
          >
            <Download className="h-4 w-4 text-slate-500" /> Export PDF
          </Button>
          <Button
            variant="outline"
            onClick={onExportExcel}
            disabled={loading || !hasLoaded}
            className="gap-1.5 border-slate-200 text-slate-700 hover:bg-slate-100"
          >
            <FileSpreadsheet className="h-4 w-4 text-emerald-600" /> Export CSV
          </Button>
        </div>
      </CardFooter>
    </Card>
  );
});

// ---- Results Table Component ----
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
  setSortKey: (k: "cutoff" | "college" | "branch") => void;
  setSortAsc: (updater: (prev: boolean) => boolean) => void;
};

const Results = React.memo(function Results({
  hasLoaded,
  loading,
  filteredSorted,
  current,
  pageSize: _pageSize,
  page,
  totalPages,
  setPage,
  sortKey,
  setSortKey,
  setSortAsc,
}: ResultsProps) {
  return (
    <Card className="border border-slate-200/80 shadow-sm rounded-2xl bg-white overflow-hidden">
      <CardHeader className="bg-slate-50/60 border-b border-slate-100 pb-3 flex flex-row items-center justify-between">
        <div className="flex items-center gap-2">
          <Building2 className="h-5 w-5 text-indigo-600" />
          <CardTitle className="text-base font-bold text-slate-900">
            Eligible Colleges & Cutoffs
          </CardTitle>
        </div>
        {hasLoaded && !loading && (
          <Badge variant="secondary" className="bg-indigo-50 text-indigo-700 border-indigo-200 font-semibold px-2.5 py-0.5">
            {filteredSorted.length} Matches Found
          </Badge>
        )}
      </CardHeader>

      <CardContent className="p-0">
        {!hasLoaded && !loading && (
          <div className="text-center py-12 px-4">
            <div className="mx-auto h-12 w-12 rounded-full bg-slate-100 flex items-center justify-center text-slate-400 mb-3">
              <Search className="h-6 w-6" />
            </div>
            <h3 className="text-sm font-semibold text-slate-800">No Cutoff Data Loaded Yet</h3>
            <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
              Set your target percentile and preferences above, then click <span className="font-medium text-slate-700">Compute Eligible Colleges</span> to run the engine.
            </p>
          </div>
        )}

        {loading && (
          <div className="text-center py-12 px-4 space-y-3">
            <div className="mx-auto h-10 w-10 rounded-full border-2 border-indigo-600 border-t-transparent animate-spin"></div>
            <p className="text-sm font-medium text-slate-600">Analyzing cutoffs dataset & applying filters…</p>
          </div>
        )}

        {hasLoaded && !loading && (
          <>
            {/* Table Header Controls */}
            <div className="px-4 py-2.5 bg-slate-100/50 border-b border-slate-100 flex items-center justify-between text-xs text-slate-600 flex-wrap gap-2">
              <div className="flex items-center gap-1.5 font-medium">
                <ArrowUpDown className="h-3.5 w-3.5 text-slate-400" />
                <span>Sort by:</span>
                <button
                  className={`px-2.5 py-1 rounded-md border font-medium transition-all ${
                    sortKey === "cutoff"
                      ? "bg-white text-indigo-700 border-indigo-200 shadow-2xs font-semibold"
                      : "bg-transparent text-slate-600 border-slate-200 hover:bg-white"
                  }`}
                  onClick={() => {
                    setSortKey("cutoff");
                    setSortAsc((k) => (sortKey === "cutoff" ? !k : false));
                  }}
                >
                  Cutoff %
                </button>
                <button
                  className={`px-2.5 py-1 rounded-md border font-medium transition-all ${
                    sortKey === "college"
                      ? "bg-white text-indigo-700 border-indigo-200 shadow-2xs font-semibold"
                      : "bg-transparent text-slate-600 border-slate-200 hover:bg-white"
                  }`}
                  onClick={() => {
                    setSortKey("college");
                    setSortAsc((k) => (sortKey === "college" ? !k : true));
                  }}
                >
                  College Name
                </button>
                <button
                  className={`px-2.5 py-1 rounded-md border font-medium transition-all ${
                    sortKey === "branch"
                      ? "bg-white text-indigo-700 border-indigo-200 shadow-2xs font-semibold"
                      : "bg-transparent text-slate-600 border-slate-200 hover:bg-white"
                  }`}
                  onClick={() => {
                    setSortKey("branch");
                    setSortAsc((k) => (sortKey === "branch" ? !k : true));
                  }}
                >
                  Branch
                </button>
              </div>

              <span className="text-[11px] text-slate-400">
                Showing {current.length} items of {filteredSorted.length}
              </span>
            </div>

            <div className="overflow-x-auto">
              <Table>
                <TableHeader className="bg-slate-50/80">
                  <TableRow>
                    <TableHead className="min-w-[240px] text-xs font-bold text-slate-700">College Name</TableHead>
                    <TableHead className="text-xs font-bold text-slate-700">Branch</TableHead>
                    <TableHead className="text-xs font-bold text-slate-700">Category</TableHead>
                    <TableHead className="text-right text-xs font-bold text-slate-700">Cutoff %</TableHead>
                    <TableHead className="text-xs font-bold text-slate-700">Branch Code</TableHead>
                    <TableHead className="min-w-[110px] text-xs font-bold text-slate-700">Location</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {current.map((r, idx) => {
                    const cutoffNum = Number(r.cutoff);
                    const badgeClass =
                      cutoffNum >= 95
                        ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                        : cutoffNum >= 85
                        ? "bg-blue-50 text-blue-700 border-blue-200"
                        : "bg-purple-50 text-purple-700 border-purple-200";

                    return (
                      <TableRow key={`${r.college}-${r.branch}-${idx}`} className="hover:bg-slate-50/80 transition-colors">
                        <TableCell className="font-medium text-slate-900 text-xs py-3">
                          <div className="flex items-start gap-2">
                            <Building2 className="h-4 w-4 text-slate-400 mt-0.5 shrink-0" />
                            <span>{r.college}</span>
                          </div>
                        </TableCell>
                        <TableCell className="text-xs text-slate-700">
                          <div className="flex items-center gap-1.5">
                            <School className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                            <span>{displayLabel(normalizeOption(r.branch))}</span>
                          </div>
                        </TableCell>
                        <TableCell>
                          <Badge variant="outline" className="bg-slate-50 text-slate-700 border-slate-200 text-[10px] font-medium">
                            {displayLabel(normalizeOption(r.category))}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right">
                          <span className={`inline-flex items-center px-2 py-0.5 rounded-md border text-xs font-bold ${badgeClass}`}>
                            {cutoffNum.toFixed(2)}%
                          </span>
                        </TableCell>
                        <TableCell className="text-xs text-slate-500 font-mono">
                          {String(r.branch_code ?? "-")}
                        </TableCell>
                        <TableCell className="text-xs text-slate-600">
                          <div className="flex items-center gap-1">
                            <MapPin className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                            <span>{r.location ?? "-"}</span>
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>

            {/* Pagination Controls */}
            <div className="p-4 border-t border-slate-100 bg-slate-50/40 flex items-center justify-between text-xs flex-wrap gap-2">
              <span className="text-slate-500 font-medium">
                Page <span className="font-bold text-slate-800">{page}</span> of{" "}
                <span className="font-bold text-slate-800">{totalPages}</span> ({filteredSorted.length} total)
              </span>
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page <= 1}
                  onClick={() => setPage(Math.max(1, page - 1))}
                  className="h-8 border-slate-200"
                >
                  Previous
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page >= totalPages}
                  onClick={() => setPage(Math.min(totalPages, page + 1))}
                  className="h-8 border-slate-200"
                >
                  Next
                </Button>
              </div>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
});

// ---- Quick Stats Component ----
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
    <Card className="border border-slate-200/80 shadow-sm rounded-2xl bg-white overflow-hidden">
      <CardHeader className="bg-gradient-to-r from-indigo-50/50 to-blue-50/30 border-b border-slate-100 pb-3">
        <div className="flex items-center gap-2">
          <BarChart3 className="h-5 w-5 text-indigo-600" />
          <div>
            <CardTitle className="text-base font-bold text-slate-900">
              Cutoff Distribution Analytics
            </CardTitle>
            <CardDescription className="text-xs text-slate-500">
              Overview for parent & student counselling
            </CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent className="pt-4">
        {!hasLoaded && !loading && (
          <div className="text-center py-6 text-xs text-slate-500">
            Compute cutoffs to unlock analytical insights.
          </div>
        )}
        {loading && <div className="text-center py-6 text-xs text-slate-500">Calculating stats…</div>}
        {hasLoaded && !loading && (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="rounded-xl border border-slate-100 bg-slate-50/60 p-3.5">
                <p className="text-[11px] font-medium text-slate-500">Eligible Options</p>
                <p className="text-2xl font-bold text-slate-900 mt-1">{data.count}</p>
              </div>

              <div className="rounded-xl border border-slate-100 bg-slate-50/60 p-3.5">
                <p className="text-[11px] font-medium text-slate-500">Top Matches</p>
                <div className="text-xs space-y-1 mt-1">
                  {data.top3.length ? (
                    data.top3.map((c, i) => (
                      <div key={`${c}-${i}`} className="truncate font-medium text-slate-700 flex items-center gap-1.5">
                        <span className="text-[10px] font-bold text-indigo-600 bg-indigo-50 px-1.5 py-0.5 rounded">
                          #{i + 1}
                        </span>
                        <span className="truncate">{c}</span>
                      </div>
                    ))
                  ) : (
                    <span className="text-slate-400 text-xs">No matches</span>
                  )}
                </div>
              </div>

              <div className="rounded-xl border border-slate-100 bg-slate-50/60 p-3.5">
                <p className="text-[11px] font-medium text-slate-500">
                  Cutoff Range ({branchLabel})
                </p>
                <div className="flex items-center gap-1.5 mt-1 text-slate-900">
                  <TrendingUp className="h-4 w-4 text-emerald-600 shrink-0" />
                  <p className="text-sm font-bold truncate">{data.range}</p>
                </div>
              </div>
            </div>

            {/* Gradient Area Chart */}
            <div className="mt-5 h-60">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart
                  data={data.lineData}
                  margin={{ left: -20, right: 10, top: 10, bottom: 0 }}
                >
                  <defs>
                    <linearGradient id="colorCutoff" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#4f46e5" stopOpacity={0.4} />
                      <stop offset="95%" stopColor="#4f46e5" stopOpacity={0.0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                  <XAxis dataKey="idx" tick={{ fontSize: 10, fill: "#64748b" }} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 10, fill: "#64748b" }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "rgba(15, 23, 42, 0.9)",
                      borderColor: "transparent",
                      borderRadius: "8px",
                      color: "#fff",
                      fontSize: "11px",
                      padding: "8px 12px",
                      boxShadow: "0 4px 12px rgba(0,0,0,0.15)",
                    }}
                    formatter={(value: any, _name: any, item: any) => [
                      `${value}%`,
                      item?.payload?.label,
                    ]}
                  />
                  <Area
                    type="monotone"
                    dataKey="cutoff"
                    stroke="#4f46e5"
                    strokeWidth={2}
                    fillOpacity={1}
                    fill="url(#colorCutoff)"
                  />
                </AreaChart>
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
  const [, startTransition] = useTransition();

  const [facets, setFacets] = useState<{
    branches: string[];
    categories: string[];
    districts: string[];
  }>({
    branches: [],
    categories: [],
    districts: [],
  });
  const [, setFacetsLoading] = useState(false);
  const [, setFacetsError] = useState<string | null>(null);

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

  const [DATA, setDATA] = useState<Row[]>([]);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  async function loadDataOnce(): Promise<boolean> {
    if (hasLoaded || loading) return true;
    try {
      setLoading(true);
      setLoadError(null);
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

  const [studentName, setStudentName] = useState("");
  const [percentileInput, setPercentileInput] = useState("89.56");
  const [branchInput, setBranchInput] = useState<string[]>([]);
  const [districtInput, setDistrictInput] = useState<string[]>([]);

  const [categoryBase, setCategoryBase] = useState<string>(CATEGORY_ALL);
  const [seatPoolsInput, setSeatPools] = useState<string[]>([]);
  const [quotaInput, setQuotas] = useState<string[]>([]);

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
    <div className="min-h-screen bg-slate-50/50">
      <HeaderBar />
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 grid grid-cols-1 xl:grid-cols-3 gap-6">
        <motion.section
          initial={{ opacity: 0, y: 12 }}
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
            setSortKey={setSortKey}
            setSortAsc={setSortAsc}
          />
        </motion.section>

        <motion.aside
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, delay: 0.08 }}
          className="space-y-6"
        >
          <QuickStats
            hasLoaded={hasLoaded}
            loading={loading}
            appliedBranches={applied.branches}
            data={quickStats}
          />
          
          <Card className="border border-slate-200/80 shadow-sm rounded-2xl bg-gradient-to-br from-indigo-900 via-slate-900 to-slate-950 text-white overflow-hidden">
            <CardHeader className="pb-2">
              <div className="flex items-center gap-2">
                <Sparkles className="h-5 w-5 text-indigo-400" />
                <CardTitle className="text-base font-bold text-white">
                  Counsellor PDF Export
                </CardTitle>
              </div>
              <CardDescription className="text-xs text-indigo-200">
                Create a customized report for students
              </CardDescription>
            </CardHeader>
            <CardContent className="text-xs text-slate-300 space-y-2">
              <p>
                Click <span className="text-white font-semibold">Export PDF</span> or <span className="text-white font-semibold">Export CSV</span> to generate a branded list containing eligible colleges tailored to the student's score & quotas.
              </p>
              <div className="pt-2 border-t border-slate-800 flex items-center justify-between text-[11px] text-slate-400">
                <span>Format: PDF / A4</span>
                <span className="text-emerald-400 font-medium">Ready</span>
              </div>
            </CardContent>
          </Card>
        </motion.aside>
      </main>
    </div>
  );
}
