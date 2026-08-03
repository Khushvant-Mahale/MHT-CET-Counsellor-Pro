import React, { useEffect, useMemo, useState, useTransition } from "react";
import { motion, AnimatePresence } from "framer-motion";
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
  Layers,
  RotateCcw,
  Star,
  Scale,
  FileText,
  Check,
  Trash2,
  ShieldCheck,
  Target,
  Zap,
  AlertTriangle,
  Award,
  ListOrdered,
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
  branch_code?: string | number | null;
  category?: string | null;
  cutoff: number;
  location?: string | null;
};

export type QuickStatsData = {
  count: number;
  top3: string[];
  range: string;
  lineData: any[];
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
function HeaderBar({ shortlistCount }: { shortlistCount: number }) {
  return (
    <header className="w-full sticky top-0 z-40 bg-white/90 backdrop-blur border-b border-zinc-200 shadow-xs">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="p-2 bg-zinc-900 text-white rounded-lg">
            <Layers className="h-5 w-5" />
          </div>
          <div>
            <p className="font-bold leading-tight text-zinc-900">
              MHT-CET Counsellor Pro
            </p>
            <p className="text-xs text-zinc-500">
              Cutoffs updated till CAP Round 1 (2025)
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {shortlistCount > 0 && (
            <Badge className="bg-amber-50 text-amber-800 border-amber-300 font-semibold gap-1 px-2.5 py-1 text-xs">
              <Star className="h-3.5 w-3.5 fill-amber-500 text-amber-500" />
              {shortlistCount} Shortlisted
            </Badge>
          )}
          <Badge variant="secondary" className="hidden sm:inline-flex text-xs text-zinc-600 bg-zinc-100 border border-zinc-200">
            CAP Round 1 Dataset
          </Badge>
        </div>
      </div>
    </header>
  );
}

// ---- Navigation Tabs ----
type TabType = "finder" | "cap_option_list" | "analytics" | "compare" | "report";

function NavigationTabs({
  activeTab,
  setActiveTab,
  shortlistCount,
}: {
  activeTab: TabType;
  setActiveTab: (t: TabType) => void;
  shortlistCount: number;
}) {
  const tabs = [
    { id: "finder" as TabType, label: "Cutoff Finder", icon: Search },
    { id: "cap_option_list" as TabType, label: "CAP Option List (1–30)", icon: ListOrdered },
    { id: "analytics" as TabType, label: "Analytics & Trends", icon: BarChart3 },
    { id: "compare" as TabType, label: "Compare Colleges", icon: Scale },
    {
      id: "report" as TabType,
      label: "Report Generator",
      icon: FileText,
      badge: shortlistCount > 0 ? shortlistCount : undefined,
    },
  ];

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-4">
      <div className="flex items-center gap-1.5 p-1 bg-zinc-100/80 rounded-xl border border-zinc-200/80 overflow-x-auto">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium transition-all shrink-0 ${
                isActive
                  ? "bg-white text-zinc-900 shadow-xs font-semibold"
                  : "text-zinc-600 hover:text-zinc-900 hover:bg-white/50"
              }`}
            >
              <Icon className={`h-4 w-4 ${isActive ? "text-zinc-900" : "text-zinc-500"}`} />
              <span>{tab.label}</span>
              {tab.badge !== undefined && (
                <span className="ml-1 px-1.5 py-0.2 rounded-full bg-zinc-900 text-white text-[10px] font-bold">
                  {tab.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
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
  onReset: () => void;
  onSelectAutonomousOnly: () => void;
  onExportPDF: () => void;
  onExportExcel: () => void;
};

const PRESET_PERCENTILES = ["99", "95", "90", "85"];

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
  onReset,
  onSelectAutonomousOnly,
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
    <Card className="shadow-xs border border-zinc-200">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div>
            <CardTitle className="text-base flex items-center gap-2 text-zinc-900">
              <Search className="h-4 w-4" /> Search Filters
            </CardTitle>
            <CardDescription>
              Enter student details to find eligible colleges.
            </CardDescription>
          </div>
          <button
            type="button"
            onClick={onSelectAutonomousOnly}
            className="inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-md bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100 transition-colors"
          >
            <Award className="h-3.5 w-3.5 text-amber-600" />
            Top Autonomous Shortcut
          </button>
        </div>
      </CardHeader>

      <div className="px-6 -mt-2 pb-2">
        {!hasLoaded && !loading && !loadError && (
          <div className="text-xs text-zinc-600">
            Data is <b>not loaded</b> yet. Click{" "}
            <span className="font-medium text-zinc-900">Search</span> to load cutoffs.
          </div>
        )}
        {loading && <div className="text-xs text-zinc-600">Loading data…</div>}
        {loadError && (
          <div className="text-xs text-red-600">
            Failed to load data: {loadError}. Click Search to retry.
          </div>
        )}
      </div>

      <CardContent className="space-y-4">
        {/* Row 1: Core Inputs */}
        <div className="grid grid-cols-1 md:grid-cols-3 xl:grid-cols-5 gap-4">
          <div className="space-y-1.5">
            <Label className="text-xs font-semibold text-zinc-700">Student Name</Label>
            <Input
              value={studentName}
              onChange={(e) => setStudentName(e.target.value)}
              placeholder="e.g. Asha Kulkarni"
              className="h-9 text-sm"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label className="text-xs font-semibold text-zinc-700">Percentile</Label>
              <span className="text-[10px] text-zinc-400">0–100</span>
            </div>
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
              className="h-9 text-sm font-semibold"
            />
            <div className="flex items-center gap-1 pt-0.5">
              {PRESET_PERCENTILES.map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPercentileInput(p)}
                  className={`text-[10px] px-1.5 py-0.5 rounded border transition-colors ${
                    percentileInput === p
                      ? "bg-zinc-900 text-white border-zinc-900 font-semibold"
                      : "bg-zinc-50 text-zinc-600 border-zinc-200 hover:bg-zinc-100"
                  }`}
                >
                  {p}%
                </button>
              ))}
            </div>
          </div>

          {/* Category Base */}
          <div className="space-y-1.5">
            <Label className="text-xs font-semibold text-zinc-700">Category</Label>
            <Select
              value={categoryBase}
              onValueChange={(v) => setCategoryBase(v)}
            >
              <SelectTrigger className="w-full h-9 text-sm">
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
            <Label className="text-xs font-semibold text-zinc-700">Seat Pool</Label>
            <Popover>
              <PopoverTrigger asChild>
                <Button
                  variant="outline"
                  role="combobox"
                  className="w-full h-9 justify-between font-normal text-sm"
                >
                  <span className="truncate">{seatSummary}</span>
                  <ChevronDown className="ml-1 h-3.5 w-3.5 opacity-50 shrink-0" />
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
                  <span className="text-xs text-zinc-500">
                    {seatPools.length} selected
                  </span>
                </div>
              </PopoverContent>
            </Popover>
          </div>

          {/* Special Quota */}
          <div className="space-y-1.5">
            <Label className="text-xs font-semibold text-zinc-700">Special Quota</Label>
            <Popover>
              <PopoverTrigger asChild>
                <Button
                  variant="outline"
                  role="combobox"
                  className="w-full h-9 justify-between font-normal text-sm"
                >
                  <span className="truncate">{quotaSummary}</span>
                  <ChevronDown className="ml-1 h-3.5 w-3.5 opacity-50 shrink-0" />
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
                  <span className="text-xs text-zinc-500">
                    {quotas.length} selected
                  </span>
                </div>
              </PopoverContent>
            </Popover>
          </div>
        </div>

        {/* Row 2: Branch & District Multi-selects */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label className="text-xs font-semibold text-zinc-700">Branch</Label>
              {branchInput.length > 0 && (
                <span className="text-[11px] font-medium text-zinc-500">
                  {branchInput.length} selected
                </span>
              )}
            </div>
            <Popover>
              <PopoverTrigger asChild>
                <Button
                  variant="outline"
                  role="combobox"
                  className="w-full h-9 justify-between font-normal text-sm"
                >
                  <span className="truncate">
                    {branchInput.length === 0
                      ? "Any Branch"
                      : branchInput.length <= 2
                      ? branchInput.join(", ")
                      : `${branchInput.length} branches selected`}
                  </span>
                  <ChevronDown className="ml-1 h-3.5 w-3.5 opacity-50 shrink-0" />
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
                  <span className="text-xs text-zinc-500">
                    {branchInput.length} selected
                  </span>
                </div>
              </PopoverContent>
            </Popover>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label className="text-xs font-semibold text-zinc-700">Districts</Label>
              {districtInput.length > 0 && (
                <span className="text-[11px] font-medium text-zinc-500">
                  {districtInput.length} selected
                </span>
              )}
            </div>
            <Popover>
              <PopoverTrigger asChild>
                <Button
                  variant="outline"
                  role="combobox"
                  className="w-full h-9 justify-between font-normal text-sm"
                >
                  <span className="truncate">
                    {districtInput.length === 0
                      ? "Any District"
                      : districtInput.length <= 2
                      ? districtInput.join(", ")
                      : `${districtInput.length} districts selected`}
                  </span>
                  <ChevronDown className="ml-1 h-3.5 w-3.5 opacity-50 shrink-0" />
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
                  <span className="text-xs text-zinc-500">
                    {districtInput.length} selected
                  </span>
                </div>
              </PopoverContent>
            </Popover>
          </div>
        </div>
      </CardContent>

      <CardFooter className="flex flex-wrap gap-2 justify-end border-t border-zinc-100 pt-3">
        <Button
          variant="ghost"
          size="sm"
          onClick={onReset}
          className="gap-1 text-xs text-zinc-600 hover:text-zinc-900"
        >
          <RotateCcw className="h-3.5 w-3.5" /> Reset
        </Button>
        <Button
          onClick={onSearch}
          disabled={loading}
          className="gap-2 bg-zinc-900 hover:bg-zinc-800 text-white font-medium"
        >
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
  setSortKey: (k: "cutoff" | "college" | "branch") => void;
  setSortAsc: (updater: (prev: boolean) => boolean) => void;
  shortlist: Row[];
  toggleShortlist: (r: Row) => void;
  onCompareAdd: (r: Row) => void;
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
  setSortKey,
  setSortAsc,
  shortlist,
  toggleShortlist,
  onCompareAdd,
}: ResultsProps) {
  const isShortlisted = (r: Row) =>
    shortlist.some((x) => x.college === r.college && x.branch === r.branch);

  return (
    <Card className="shadow-xs border border-zinc-200">
      <CardHeader className="pb-3">
        <CardTitle className="text-base flex items-center justify-between text-zinc-900">
          <div className="flex items-center gap-2">
            <School className="h-4 w-4 text-zinc-700" />
            <span>Results: {filteredSorted.length} Eligible Colleges (Top {pageSize})</span>
          </div>
        </CardTitle>
      </CardHeader>
      <CardContent className="overflow-x-auto">
        {!hasLoaded && !loading && (
          <div className="text-sm text-zinc-600 p-3">
            No data loaded. Click <span className="font-medium text-zinc-900">Search</span> to
            load cutoffs.
          </div>
        )}
        {loading && (
          <div className="text-sm text-zinc-600 p-3">Loading data…</div>
        )}
        {hasLoaded && !loading && (
          <>
            <div className="flex items-center justify-between gap-2 mb-3 text-sm text-zinc-600 flex-wrap">
              <div className="flex items-center gap-2">
                <span>Sort by:</span>
                <button
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded border text-xs font-medium transition-colors ${
                    sortKey === "cutoff"
                      ? "bg-zinc-100 border-zinc-300 font-semibold text-zinc-900"
                      : "bg-white border-zinc-200 hover:bg-zinc-50"
                  }`}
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
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded border text-xs font-medium transition-colors ${
                    sortKey === "college"
                      ? "bg-zinc-100 border-zinc-300 font-semibold text-zinc-900"
                      : "bg-white border-zinc-200 hover:bg-zinc-50"
                  }`}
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
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded border text-xs font-medium transition-colors ${
                    sortKey === "branch"
                      ? "bg-zinc-100 border-zinc-300 font-semibold text-zinc-900"
                      : "bg-white border-zinc-200 hover:bg-zinc-50"
                  }`}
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

              <span className="text-xs text-zinc-400">
                Click star to shortlist for PDF report
              </span>
            </div>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-10 text-center">Save</TableHead>
                  <TableHead className="min-w-[220px]">College Name</TableHead>
                  <TableHead>Branch</TableHead>
                  <TableHead>Category</TableHead>
                  <TableHead className="text-right">Cutoff %</TableHead>
                  <TableHead>Branch Code</TableHead>
                  <TableHead className="min-w-[120px]">Location</TableHead>
                  <TableHead className="text-right">Compare</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {current.map((r, idx) => {
                  const starred = isShortlisted(r);
                  return (
                    <TableRow key={`${r.college}-${r.branch}-${idx}`} className="hover:bg-zinc-50/80 transition-colors">
                      <TableCell className="text-center">
                        <button
                          type="button"
                          onClick={() => toggleShortlist(r)}
                          className="p-1 rounded hover:bg-zinc-100 transition-colors"
                          title={starred ? "Remove from Shortlist" : "Add to Shortlist"}
                        >
                          <Star
                            className={`h-4 w-4 ${
                              starred
                                ? "fill-amber-400 text-amber-500"
                                : "text-zinc-300 hover:text-zinc-500"
                            }`}
                          />
                        </button>
                      </TableCell>
                      <TableCell className="font-medium text-zinc-900">
                        <div className="flex items-start gap-2">
                          <Building2 className="h-4 w-4 text-zinc-400 shrink-0 mt-0.5" />
                          <span>{r.college}</span>
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-1.5 text-zinc-700">
                          <School className="h-3.5 w-3.5 text-zinc-400 shrink-0" />
                          <span>{displayLabel(normalizeOption(r.branch))}</span>
                        </div>
                      </TableCell>
                      <TableCell>
                        <Badge variant="secondary" className="font-medium">
                          {displayLabel(normalizeOption(r.category))}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right font-bold text-zinc-900">
                        {Number(r.cutoff).toFixed(2)}%
                      </TableCell>
                      <TableCell className="font-mono text-xs text-zinc-500">
                        {String(r.branch_code ?? "-")}
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-1 text-zinc-600">
                          <MapPin className="h-3.5 w-3.5 text-zinc-400 shrink-0" />
                          <span>{r.location ?? "-"}</span>
                        </div>
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => onCompareAdd(r)}
                          className="h-7 px-2 text-xs font-normal text-zinc-600 hover:text-zinc-900"
                        >
                          + Compare
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
            {filteredSorted.length > pageSize && (
              <div className="text-xs text-zinc-500 mt-2">
                Showing only top {pageSize} results for performance.
              </div>
            )}
            {filteredSorted.length > pageSize && (
              <div className="flex items-center justify-between mt-4 text-sm pt-2 border-t border-zinc-100">
                <span className="text-xs text-zinc-500">
                  Page <span className="font-medium text-zinc-900">{page}</span> of {totalPages}
                </span>
                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setPage(Math.max(1, page - 1))}
                    disabled={page <= 1}
                  >
                    Prev
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setPage(Math.min(totalPages, page + 1))}
                    disabled={page >= totalPages}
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

// ---- Quick Stats Component ----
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
    <Card className="shadow-xs border border-zinc-200">
      <CardHeader className="pb-3">
        <CardTitle className="text-base flex items-center gap-2 text-zinc-900">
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
              <div className="rounded-2xl border border-zinc-200 bg-zinc-50/50 p-4">
                <p className="text-xs text-zinc-500">Eligible Colleges</p>
                <p className="text-2xl font-bold text-zinc-900 mt-1">{data.count}</p>
              </div>
              <div className="rounded-2xl border border-zinc-200 bg-zinc-50/50 p-4">
                <p className="text-xs text-zinc-500">Top Matches</p>
                <div className="text-sm space-y-1 mt-1">
                  {data.top3.length ? (
                    data.top3.map((c, i) => (
                      <div
                        key={`${c}-${i}`}
                        className="flex items-center gap-2 truncate"
                      >
                        <span className="text-xs font-semibold text-zinc-400">#{i + 1}</span>{" "}
                        <span className="font-medium text-zinc-800 truncate">{c}</span>
                      </div>
                    ))
                  ) : (
                    <span className="text-zinc-500 text-xs">
                      No matches for current filters
                    </span>
                  )}
                </div>
              </div>
              <div className="rounded-2xl border border-zinc-200 bg-zinc-50/50 p-4">
                <p className="text-xs text-zinc-500">
                  Cutoff Range ({branchLabel})
                </p>
                <div className="flex items-center gap-2 mt-1">
                  <TrendingUp className="h-4 w-4 text-emerald-600 shrink-0" />
                  <p className="text-lg font-bold text-zinc-900">{data.range}</p>
                </div>
              </div>
            </div>

            <div className="mt-6 h-56">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart
                  data={data.lineData}
                  margin={{ left: 8, right: 8, top: 8, bottom: 8 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#e4e4e7" />
                  <XAxis dataKey="idx" tickFormatter={(v) => String(v)} stroke="#71717a" />
                  <YAxis domain={[0, 100]} stroke="#71717a" />
                  <Tooltip
                    formatter={(value: any, _name: any, item: any) => [
                      `${value}%`,
                      item?.payload?.label,
                    ]}
                  />
                  <Line
                    type="monotone"
                    dataKey="cutoff"
                    stroke="#18181b"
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

// ---- Smart CAP Preference Order (1 to 30) Component ----
function CapOptionListTabContent({
  filteredSorted,
  appliedPercentile,
  onExportPDF,
  onExportExcel,
}: {
  filteredSorted: Row[];
  appliedPercentile: number;
  onExportPDF: () => void;
  onExportExcel: () => void;
}) {
  const preferenceList = useMemo(() => {
    if (!filteredSorted.length) return { dream: [], target: [], safe: [] };
    const dream: Row[] = [];
    const target: Row[] = [];
    const safe: Row[] = [];

    const sorted = [...filteredSorted].sort((a, b) => (b.cutoff ?? 0) - (a.cutoff ?? 0));

    sorted.forEach((r) => {
      const diff = r.cutoff - appliedPercentile;
      if (diff > 0.5 && dream.length < 5) {
        dream.push(r);
      } else if (diff >= -2.0 && diff <= 0.5 && target.length < 15) {
        target.push(r);
      } else if (diff < -2.0 && safe.length < 10) {
        safe.push(r);
      }
    });

    if (target.length < 15) {
      const remaining = sorted.filter((r) => !dream.includes(r) && !target.includes(r));
      target.push(...remaining.slice(0, 15 - target.length));
    }
    if (safe.length < 10) {
      const remaining = sorted.filter((r) => !dream.includes(r) && !target.includes(r) && !safe.includes(r));
      safe.push(...remaining.slice(0, 10 - safe.length));
    }

    return { dream, target, safe };
  }, [filteredSorted, appliedPercentile]);

  const totalOrderedCount = preferenceList.dream.length + preferenceList.target.length + preferenceList.safe.length;

  return (
    <div className="space-y-6">
      <Card className="border border-amber-200 bg-amber-50/50 shadow-xs">
        <CardHeader className="pb-2">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-5 w-5 text-amber-600 shrink-0" />
            <CardTitle className="text-base text-amber-950 font-bold">
              CAP Round Option Form Strategy & Auto-Freeze Rules
            </CardTitle>
          </div>
        </CardHeader>
        <CardContent className="text-xs text-amber-900 space-y-2">
          <p>
            <b>⚠️ Preference #1 Auto-Freeze Rule:</b> Never put a college at Preference Choice #1 unless it is your absolute dream college. If choice #1 is allotted in CAP Round 1, it is <i>automatically frozen</i> and you cannot participate in subsequent rounds!
          </p>
          <p>
            <b>💡 Recommended 1–30 Strategy:</b> Place 5 Dream Choices (1–5) at the top, followed by 15 Target Matches (6–20), and 10 Safe Backup choices (21–30) to guarantee a seat allotment.
          </p>
        </CardContent>
      </Card>

      <Card className="shadow-xs border border-zinc-200">
        <CardHeader className="pb-3 border-b border-zinc-100 flex flex-row items-center justify-between flex-wrap gap-2">
          <div>
            <CardTitle className="text-base font-bold text-zinc-900 flex items-center gap-2">
              <ListOrdered className="h-4 w-4 text-zinc-700" />
              CAP Option Form Preference Sequence (Choice #1 to #{totalOrderedCount})
            </CardTitle>
            <CardDescription className="text-xs">
              Formatted for direct submission on official <span className="font-semibold text-zinc-700">cetcell.mahacet.org</span> portal
            </CardDescription>
          </div>

          <div className="flex items-center gap-2">
            <Button size="sm" onClick={onExportPDF} className="gap-1.5 bg-zinc-900 text-white text-xs">
              <Download className="h-3.5 w-3.5" /> Export Option Form PDF
            </Button>
            <Button size="sm" variant="outline" onClick={onExportExcel} className="gap-1.5 text-xs">
              <FileSpreadsheet className="h-3.5 w-3.5" /> Export CSV
            </Button>
          </div>
        </CardHeader>

        <CardContent className="p-0 overflow-x-auto">
          {totalOrderedCount === 0 ? (
            <div className="p-8 text-center text-xs text-zinc-500">
              Run a cutoff search first to generate your structured 1-to-30 CAP Option Form preference list.
            </div>
          ) : (
            <Table>
              <TableHeader className="bg-zinc-50">
                <TableRow>
                  <TableHead className="w-16 text-center font-bold">Choice #</TableHead>
                  <TableHead className="w-28 font-bold">Tier / Type</TableHead>
                  <TableHead className="min-w-[220px] font-bold">College Name</TableHead>
                  <TableHead className="font-bold">Branch</TableHead>
                  <TableHead className="font-bold">Category</TableHead>
                  <TableHead className="text-right font-bold">Cutoff %</TableHead>
                  <TableHead className="font-bold">Branch Code</TableHead>
                  <TableHead className="min-w-[100px] font-bold">Location</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {preferenceList.dream.map((r, i) => (
                  <TableRow key={`dream-${i}`} className="bg-purple-50/20 hover:bg-purple-50/50">
                    <TableCell className="text-center font-extrabold text-xs text-purple-900">
                      #{i + 1}
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline" className="bg-purple-50 text-purple-800 border-purple-200 text-[10px] font-semibold">
                        🌟 Dream (1–5)
                      </Badge>
                    </TableCell>
                    <TableCell className="font-medium text-xs text-zinc-900">{r.college}</TableCell>
                    <TableCell className="text-xs text-zinc-700">{displayLabel(normalizeOption(r.branch))}</TableCell>
                    <TableCell><Badge variant="secondary" className="text-[10px]">{displayLabel(normalizeOption(r.category))}</Badge></TableCell>
                    <TableCell className="text-right font-bold text-xs">{Number(r.cutoff).toFixed(2)}%</TableCell>
                    <TableCell className="font-mono text-xs text-zinc-500">{String(r.branch_code ?? "-")}</TableCell>
                    <TableCell className="text-xs text-zinc-600">{r.location ?? "-"}</TableCell>
                  </TableRow>
                ))}

                {preferenceList.target.map((r, i) => {
                  const choiceNum = preferenceList.dream.length + i + 1;
                  return (
                    <TableRow key={`target-${i}`} className="bg-blue-50/20 hover:bg-blue-50/50">
                      <TableCell className="text-center font-extrabold text-xs text-blue-900">
                        #{choiceNum}
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline" className="bg-blue-50 text-blue-800 border-blue-200 text-[10px] font-semibold">
                          🎯 Target (6–20)
                        </Badge>
                      </TableCell>
                      <TableCell className="font-medium text-xs text-zinc-900">{r.college}</TableCell>
                      <TableCell className="text-xs text-zinc-700">{displayLabel(normalizeOption(r.branch))}</TableCell>
                      <TableCell><Badge variant="secondary" className="text-[10px]">{displayLabel(normalizeOption(r.category))}</Badge></TableCell>
                      <TableCell className="text-right font-bold text-xs">{Number(r.cutoff).toFixed(2)}%</TableCell>
                      <TableCell className="font-mono text-xs text-zinc-500">{String(r.branch_code ?? "-")}</TableCell>
                      <TableCell className="text-xs text-zinc-600">{r.location ?? "-"}</TableCell>
                    </TableRow>
                  );
                })}

                {preferenceList.safe.map((r, i) => {
                  const choiceNum = preferenceList.dream.length + preferenceList.target.length + i + 1;
                  return (
                    <TableRow key={`safe-${i}`} className="bg-emerald-50/20 hover:bg-emerald-50/50">
                      <TableCell className="text-center font-extrabold text-xs text-emerald-900">
                        #{choiceNum}
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline" className="bg-emerald-50 text-emerald-800 border-emerald-200 text-[10px] font-semibold">
                          🛡️ Safe (21–30)
                        </Badge>
                      </TableCell>
                      <TableCell className="font-medium text-xs text-zinc-900">{r.college}</TableCell>
                      <TableCell className="text-xs text-zinc-700">{displayLabel(normalizeOption(r.branch))}</TableCell>
                      <TableCell><Badge variant="secondary" className="text-[10px]">{displayLabel(normalizeOption(r.category))}</Badge></TableCell>
                      <TableCell className="text-right font-bold text-xs">{Number(r.cutoff).toFixed(2)}%</TableCell>
                      <TableCell className="font-mono text-xs text-zinc-500">{String(r.branch_code ?? "-")}</TableCell>
                      <TableCell className="text-xs text-zinc-600">{r.location ?? "-"}</TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

// ---- TAB: Full Analytics & Admission Chance Tiers ----
function AnalyticsTabContent({
  hasLoaded,
  loading,
  filteredSorted,
  appliedPercentile,
  quickStats,
}: {
  hasLoaded: boolean;
  loading: boolean;
  filteredSorted: Row[];
  appliedPercentile: number;
  quickStats: QuickStatsData;
}) {
  const tiers = useMemo(() => {
    if (!filteredSorted.length) return { safe: [], target: [], reach: [] };
    const safe: Row[] = [];
    const target: Row[] = [];
    const reach: Row[] = [];

    filteredSorted.forEach((r) => {
      const diff = appliedPercentile - r.cutoff;
      if (diff >= 2.0) safe.push(r);
      else if (diff >= -1.0 && diff < 2.0) target.push(r);
      else reach.push(r);
    });

    return { safe, target, reach };
  }, [filteredSorted, appliedPercentile]);

  if (!hasLoaded && !loading) {
    return (
      <Card className="shadow-xs border border-zinc-200">
        <CardContent className="p-8 text-center text-zinc-500 text-sm">
          Run a cutoff search first to view detailed percentile analytics and admission probability tiers.
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card className="shadow-xs border border-emerald-200 bg-emerald-50/40">
          <CardHeader className="pb-2">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-emerald-600" />
              <CardTitle className="text-base text-emerald-950 font-bold">Safe Options</CardTitle>
            </div>
            <CardDescription className="text-xs text-emerald-700">
              Cutoffs 2%+ below your percentile ({appliedPercentile}%)
            </CardDescription>
          </CardHeader>
          <CardContent>
            <p className="text-3xl font-extrabold text-emerald-950">{tiers.safe.length}</p>
            <p className="text-xs text-emerald-700 mt-1">High probability of admission</p>
          </CardContent>
        </Card>

        <Card className="shadow-xs border border-amber-200 bg-amber-50/40">
          <CardHeader className="pb-2">
            <div className="flex items-center gap-2">
              <Target className="h-5 w-5 text-amber-600" />
              <CardTitle className="text-base text-amber-950 font-bold">Target Options</CardTitle>
            </div>
            <CardDescription className="text-xs text-amber-700">
              Cutoffs within ±1.5% of your percentile
            </CardDescription>
          </CardHeader>
          <CardContent>
            <p className="text-3xl font-extrabold text-amber-950">{tiers.target.length}</p>
            <p className="text-xs text-amber-700 mt-1">Moderate competitive chance</p>
          </CardContent>
        </Card>

        <Card className="shadow-xs border border-purple-200 bg-purple-50/40">
          <CardHeader className="pb-2">
            <div className="flex items-center gap-2">
              <Zap className="h-5 w-5 text-purple-600" />
              <CardTitle className="text-base text-purple-950 font-bold">Reach Options</CardTitle>
            </div>
            <CardDescription className="text-xs text-purple-700">
              Slightly higher cutoff requirement
            </CardDescription>
          </CardHeader>
          <CardContent>
            <p className="text-3xl font-extrabold text-purple-950">{tiers.reach.length}</p>
            <p className="text-xs text-purple-700 mt-1">Borderline option for CAP Round 2/3</p>
          </CardContent>
        </Card>
      </div>

      <QuickStats
        hasLoaded={hasLoaded}
        loading={loading}
        appliedBranches={[]}
        data={quickStats}
      />
    </div>
  );
}

// ---- TAB: Side-by-Side Compare Colleges ----
function CompareTabContent({
  compareList,
  onRemove,
}: {
  compareList: Row[];
  onRemove: (r: Row) => void;
}) {
  if (compareList.length === 0) {
    return (
      <Card className="shadow-xs border border-zinc-200">
        <CardContent className="p-8 text-center text-zinc-500 text-sm space-y-2">
          <Scale className="h-8 w-8 text-zinc-400 mx-auto" />
          <h3 className="font-semibold text-zinc-800">No Colleges Added for Comparison</h3>
          <p className="text-xs text-zinc-500 max-w-md mx-auto">
            Go to the <span className="font-medium text-zinc-900">Cutoff Finder</span> tab and click <span className="font-medium text-zinc-900">+ Compare</span> on any college row to compare them side-by-side.
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="shadow-xs border border-zinc-200">
      <CardHeader className="pb-3 border-b border-zinc-100 flex flex-row items-center justify-between">
        <div>
          <CardTitle className="text-base flex items-center gap-2 text-zinc-900">
            <Scale className="h-4 w-4" /> Side-by-Side Comparison ({compareList.length})
          </CardTitle>
          <CardDescription className="text-xs">
            Comparing cutoffs, branch codes, and locations
          </CardDescription>
        </div>
      </CardHeader>

      <CardContent className="p-0 overflow-x-auto">
        <Table>
          <TableHeader className="bg-zinc-50">
            <TableRow>
              <TableHead className="w-40">Attribute</TableHead>
              {compareList.map((c, i) => (
                <TableHead key={i} className="min-w-[220px]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-zinc-900">{c.college}</span>
                    <button
                      onClick={() => onRemove(c)}
                      className="text-zinc-400 hover:text-red-600 p-1"
                      title="Remove"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            <TableRow>
              <TableCell className="font-semibold text-xs text-zinc-500">Branch</TableCell>
              {compareList.map((c, i) => (
                <TableCell key={i} className="font-medium text-zinc-900">
                  {displayLabel(normalizeOption(c.branch))}
                </TableCell>
              ))}
            </TableRow>
            <TableRow>
              <TableCell className="font-semibold text-xs text-zinc-500">Cutoff Percentile</TableCell>
              {compareList.map((c, i) => (
                <TableCell key={i} className="font-bold text-zinc-900 text-sm">
                  {Number(c.cutoff).toFixed(2)}%
                </TableCell>
              ))}
            </TableRow>
            <TableRow>
              <TableCell className="font-semibold text-xs text-zinc-500">Category</TableCell>
              {compareList.map((c, i) => (
                <TableCell key={i}>
                  <Badge variant="secondary">{displayLabel(normalizeOption(c.category))}</Badge>
                </TableCell>
              ))}
            </TableRow>
            <TableRow>
              <TableCell className="font-semibold text-xs text-zinc-500">Branch Code</TableCell>
              {compareList.map((c, i) => (
                <TableCell key={i} className="font-mono text-xs text-zinc-600">
                  {String(c.branch_code ?? "-")}
                </TableCell>
              ))}
            </TableRow>
            <TableRow>
              <TableCell className="font-semibold text-xs text-zinc-500">Location / District</TableCell>
              {compareList.map((c, i) => (
                <TableCell key={i} className="text-zinc-700">
                  {c.location ?? "-"}
                </TableCell>
              ))}
            </TableRow>
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}

// ---- TAB: Student Report Generator ----
function ReportTabContent({
  studentName,
  appliedPercentile,
  shortlist,
  notes,
  setNotes,
  onExportPDF,
  onExportExcel,
  onRemoveShortlist,
}: {
  studentName: string;
  appliedPercentile: number;
  shortlist: Row[];
  notes: string;
  setNotes: (n: string) => void;
  onExportPDF: () => void;
  onExportExcel: () => void;
  onRemoveShortlist: (r: Row) => void;
}) {
  return (
    <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
      <Card className="shadow-xs border border-zinc-200 xl:col-span-2">
        <CardHeader className="pb-3 border-b border-zinc-100">
          <CardTitle className="text-base flex items-center gap-2 text-zinc-900">
            <FileText className="h-4 w-4" /> Branded Student Preference Report
          </CardTitle>
          <CardDescription>
            Review shortlisted colleges and add counsellor notes before generating the PDF/CSV
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-6 pt-4">
          <div className="bg-zinc-50 p-4 rounded-xl border border-zinc-200/80 space-y-2">
            <div className="flex items-center justify-between text-xs text-zinc-600">
              <span>Student Name: <b className="text-zinc-900">{studentName || "(Not provided)"}</b></span>
              <span>Target Percentile: <b className="text-zinc-900">{appliedPercentile}%</b></span>
            </div>
          </div>

          <div className="space-y-2">
            <Label className="text-xs font-semibold text-zinc-700">Counsellor Notes / Guidance</Label>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Preferred Locations: Pune / Mumbai. Recommended CAP Options: CS, IT, ENTC."
              className="w-full h-24 p-3 text-xs border border-zinc-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-zinc-900"
            />
          </div>

          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-bold text-zinc-700 uppercase tracking-wider">
                Shortlisted Colleges ({shortlist.length})
              </h4>
              {shortlist.length === 0 && (
                <span className="text-xs text-zinc-400">
                  Star colleges in Cutoff Finder to add them here
                </span>
              )}
            </div>

            {shortlist.length > 0 ? (
              <div className="border border-zinc-200 rounded-lg overflow-hidden">
                <Table>
                  <TableHeader className="bg-zinc-50">
                    <TableRow>
                      <TableHead>College Name</TableHead>
                      <TableHead>Branch</TableHead>
                      <TableHead className="text-right">Cutoff %</TableHead>
                      <TableHead className="w-10"></TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {shortlist.map((r, i) => (
                      <TableRow key={i}>
                        <TableCell className="font-medium text-xs text-zinc-900">{r.college}</TableCell>
                        <TableCell className="text-xs text-zinc-700">{displayLabel(normalizeOption(r.branch))}</TableCell>
                        <TableCell className="text-right font-bold text-xs">{Number(r.cutoff).toFixed(2)}%</TableCell>
                        <TableCell className="text-right">
                          <button
                            onClick={() => onRemoveShortlist(r)}
                            className="text-zinc-400 hover:text-red-600 p-1"
                            title="Remove"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            ) : (
              <div className="p-6 text-center text-xs text-zinc-500 border border-dashed border-zinc-200 rounded-lg">
                No colleges bookmarked yet.
              </div>
            )}
          </div>
        </CardContent>

        <CardFooter className="bg-zinc-50 border-t border-zinc-100 p-4 flex gap-2 justify-end">
          <Button
            onClick={onExportPDF}
            className="gap-2 bg-zinc-900 hover:bg-zinc-800 text-white font-medium"
          >
            <Download className="h-4 w-4" /> Export Branded PDF Report
          </Button>
          <Button variant="outline" onClick={onExportExcel} className="gap-2">
            <FileSpreadsheet className="h-4 w-4" /> Export CSV
          </Button>
        </CardFooter>
      </Card>

      <div className="space-y-4">
        <Card className="shadow-xs border border-zinc-200">
          <CardHeader className="pb-3">
            <CardTitle className="text-base font-semibold text-zinc-900">PDF Report Summary</CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-zinc-600 space-y-3">
            <div className="flex items-center gap-2">
              <Check className="h-4 w-4 text-emerald-600" />
              <span>Full cutoff eligibility breakdown</span>
            </div>
            <div className="flex items-center gap-2">
              <Check className="h-4 w-4 text-emerald-600" />
              <span>Includes student percentile & target notes</span>
            </div>
            <div className="flex items-center gap-2">
              <Check className="h-4 w-4 text-emerald-600" />
              <span>CAP Round 1 official data footer</span>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

// -----------------------------
// Main Component
// -----------------------------
export default function MhtCetCounsellorDashboard({ pageSize = 50 }: Props) {
  const [, startTransition] = useTransition();

  // Navigation State
  const [activeTab, setActiveTab] = useState<TabType>("finder");

  // Shortlist State
  const [shortlist, setShortlist] = useState<Row[]>([]);
  // Compare State
  const [compareList, setCompareList] = useState<Row[]>([]);
  // Counsellor Notes State
  const [notes, setNotes] = useState("");

  const toggleShortlist = (r: Row) => {
    setShortlist((prev) => {
      const exists = prev.some(
        (x) => x.college === r.college && x.branch === r.branch
      );
      if (exists) {
        return prev.filter(
          (x) => !(x.college === r.college && x.branch === r.branch)
        );
      }
      return [...prev, r];
    });
  };

  const handleCompareAdd = (r: Row) => {
    setCompareList((prev) => {
      if (prev.some((x) => x.college === r.college && x.branch === r.branch))
        return prev;
      if (prev.length >= 4) {
        alert("You can compare up to 4 colleges at a time.");
        return prev;
      }
      return [...prev, r];
    });
    setActiveTab("compare");
  };

  const handleCompareRemove = (r: Row) => {
    setCompareList((prev) =>
      prev.filter((x) => !(x.college === r.college && x.branch === r.branch))
    );
  };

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

  const handleReset = () => {
    setStudentName("");
    setPercentileInput("89.56");
    setBranchInput([]);
    setDistrictInput([]);
    setCategoryBase(CATEGORY_ALL);
    setSeatPools([]);
    setQuotas([]);
  };

  const handleSelectAutonomousOnly = async () => {
    let ok = true;
    if (!hasLoaded) {
      ok = await loadDataOnce();
      if (!ok) return;
    }
    startTransition(() => {
      setBranchInput([]);
      setDistrictInput([]);
      setApplied({
        percentile: clampPercentile(Number(percentileInput)),
        branches: [],
        districts: [],
        categoryBase: categoryBase,
        seatPools: [...seatPoolsInput],
        quotas: [...quotaInput],
      });
      setPage(1);
    });
  };

  const handleExportExcel = () => {
    const listToExport = shortlist.length > 0 ? shortlist : filteredSorted;
    const csv = toCSV(listToExport);
    saveBlob(csv, `MHTCET-Option-Form-${Date.now()}.csv`);
  };

  const handleExportPDF = async () => {
    try {
      const jspdfMod = await import("jspdf");
      const autoTableMod = await import("jspdf-autotable");
      const jsPDFCtor = (jspdfMod as any).jsPDF || (jspdfMod as any).default;
      const autoTable = (autoTableMod as any).default || autoTableMod;

      const doc = new jsPDFCtor({ unit: "pt", format: "a4" });
      const title = "MHT-CET Counsellor Pro – CAP Option Form & Report";
      doc.setFontSize(15);
      doc.text(title, 40, 40);

      doc.setFontSize(10);
      const meta = `Student: ${
        studentName || "(Name not provided)"
      } | Percentile: ${applied.percentile}% | Category: ${
        applied.categoryBase === CATEGORY_ALL ? "All" : applied.categoryBase
      } | Seat: ${
        applied.seatPools.length ? applied.seatPools.join("/") : "Any"
      } | Quota: ${applied.quotas.length ? applied.quotas.join("/") : "None"}`;
      doc.text(meta, 40, 58);
      if (notes) {
        doc.text(`Notes: ${notes}`, 40, 72);
      }
      doc.text("Official CAP Round 1 Dataset (2025)", 40, notes ? 86 : 72);

      const listToExport = shortlist.length > 0 ? shortlist : filteredSorted.slice(0, 30);

      autoTable(doc, {
        startY: notes ? 100 : 86,
        head: [
          [
            "Choice #",
            "College",
            "Branch",
            "Branch Code",
            "Category",
            "Cutoff",
            "Location",
          ],
        ],
        body: listToExport.map((r, idx) => [
          `#${idx + 1}`,
          r.college,
          displayLabel(normalizeOption(r.branch)),
          String(r.branch_code ?? "-"),
          displayLabel(normalizeOption(r.category)),
          r.cutoff,
          r.location ?? "-",
        ]),
        styles: { fontSize: 8.5 },
        headStyles: { fillColor: [24, 24, 27] },
        theme: "striped",
      });

      const footerY = (doc as any).lastAutoTable
        ? (doc as any).lastAutoTable.finalY + 30
        : 780;
      doc.setFontSize(9);
      doc.text("Generated by MHT-CET Counsellor Pro • Submit on cetcell.mahacet.org", 40, footerY);

      doc.save(`MHTCET-CAP-Option-Form-${Date.now()}.pdf`);
    } catch (err) {
      alert(`Failed to generate PDF: ${String((err as any)?.message || err)}`);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-b from-white to-zinc-50/50 pb-12">
      <HeaderBar shortlistCount={shortlist.length} />

      <NavigationTabs
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        shortlistCount={shortlist.length}
      />

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
        <AnimatePresence mode="wait">
          {activeTab === "finder" && (
            <motion.div
              key="finder"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.2 }}
              className="grid grid-cols-1 xl:grid-cols-3 gap-6"
            >
              <div className="xl:col-span-2 space-y-6">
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
                  onReset={handleReset}
                  onSelectAutonomousOnly={handleSelectAutonomousOnly}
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
                  shortlist={shortlist}
                  toggleShortlist={toggleShortlist}
                  onCompareAdd={handleCompareAdd}
                />
              </div>

              <div className="space-y-6">
                <QuickStats
                  hasLoaded={hasLoaded}
                  loading={loading}
                  appliedBranches={applied.branches}
                  data={quickStats}
                />
                <Card className="shadow-xs border border-zinc-200">
                  <CardHeader className="pb-3">
                    <CardTitle className="text-base font-semibold text-zinc-900">
                      Shortlist & Report Hint
                    </CardTitle>
                    <CardDescription>
                      Star colleges to compile a preference list
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="text-xs text-zinc-600 space-y-2">
                    <p>
                      Click the <Star className="h-3 w-3 inline text-amber-500 fill-amber-400" /> icon on any row to bookmark options. Switch to the <span className="font-semibold text-zinc-900">Report Generator</span> or <span className="font-semibold text-zinc-900">CAP Option List</span> tab to export your custom preference order.
                    </p>
                  </CardContent>
                </Card>
              </div>
            </motion.div>
          )}

          {activeTab === "cap_option_list" && (
            <motion.div
              key="cap_option_list"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.2 }}
            >
              <CapOptionListTabContent
                filteredSorted={filteredSorted}
                appliedPercentile={applied.percentile}
                onExportPDF={handleExportPDF}
                onExportExcel={handleExportExcel}
              />
            </motion.div>
          )}

          {activeTab === "analytics" && (
            <motion.div
              key="analytics"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.2 }}
            >
              <AnalyticsTabContent
                hasLoaded={hasLoaded}
                loading={loading}
                filteredSorted={filteredSorted}
                appliedPercentile={applied.percentile}
                quickStats={quickStats}
              />
            </motion.div>
          )}

          {activeTab === "compare" && (
            <motion.div
              key="compare"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.2 }}
            >
              <CompareTabContent
                compareList={compareList}
                onRemove={handleCompareRemove}
              />
            </motion.div>
          )}

          {activeTab === "report" && (
            <motion.div
              key="report"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.2 }}
            >
              <ReportTabContent
                studentName={studentName}
                appliedPercentile={applied.percentile}
                shortlist={shortlist}
                notes={notes}
                setNotes={setNotes}
                onExportPDF={handleExportPDF}
                onExportExcel={handleExportExcel}
                onRemoveShortlist={toggleShortlist}
              />
            </motion.div>
          )}
        </AnimatePresence>
      </main>
    </div>
  );
}
