"use client";

import { useState, useCallback, useMemo, useRef } from "react";
import {
  Play,
  Download,
  Trash2,
  Database,
  Table2,
  Eye,
  ChevronRight,
  ChevronDown,
  AlertCircle,
  CheckCircle2,
  Search,
} from "lucide-react";
import { AppShell } from "./AppShell";
import { SimulationConfig } from "@/lib/types";

export interface SchemaColumnInfo {
  column: string;
  type: string;
}

export interface SchemaTableInfo {
  table_name: string;
  table_type: "VIEW" | "BASE TABLE";
  columns: SchemaColumnInfo[];
}

function shortType(t: string): string {
  const lower = t.toLowerCase();
  if (lower.includes("timestamp")) return "timestamptz";
  if (lower === "character varying") return "varchar";
  if (lower === "double precision") return "float8";
  return t;
}

function formatCellValue(val: unknown): { text: string; isNumeric: boolean } {
  if (val === null || val === undefined) return { text: "NULL", isNumeric: false };
  if (typeof val === "boolean") return { text: val ? "true" : "false", isNumeric: false };
  if (typeof val === "number") {
    return {
      text: Number.isInteger(val) ? val.toLocaleString("en-US") : String(val),
      isNumeric: true,
    };
  }
  if (typeof val === "object") return { text: JSON.stringify(val), isNumeric: false };
  return { text: String(val), isNumeric: false };
}

function escapeCsvCell(val: unknown): string {
  if (val === null || val === undefined) return "";
  const str = typeof val === "object" ? JSON.stringify(val) : String(val);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function SqlLabPanel({
  config,
  tables,
}: {
  config: SimulationConfig | null;
  tables: SchemaTableInfo[];
}) {
  const [sql, setSql] = useState("");
  const [running, setRunning] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<{
    columns: string[];
    rows: Record<string, unknown>[];
    row_count: number;
    truncated: boolean;
    elapsed_ms: number;
  } | null>(null);

  const [filterKind, setFilterKind] = useState<"all" | "VIEW" | "BASE TABLE">("all");
  const [search, setSearch] = useState("");
  const [expandedTable, setExpandedTable] = useState<string | null>(null);
  const [activePreviewTable, setActivePreviewTable] = useState<string | null>(null);
  const [mobileTablesOpen, setMobileTablesOpen] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const executeQuery = useCallback(async (queryToRun: string) => {
    if (!queryToRun.trim()) {
      setErrorMsg("Enter a SELECT or WITH query first.");
      return;
    }
    setRunning(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/analytics/sql", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sql: queryToRun }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setErrorMsg(data.error || "Query failed.");
        return;
      }
      setResult({
        columns: data.columns ?? [],
        rows: data.rows ?? [],
        row_count: Number(data.row_count ?? 0),
        truncated: Boolean(data.truncated),
        elapsed_ms: Number(data.elapsed_ms ?? 0),
      });
    } catch {
      setErrorMsg("Network error executing SQL query.");
    } finally {
      setRunning(false);
    }
  }, []);

  const filteredTables = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tables.filter((t) => {
      if (filterKind !== "all" && t.table_type !== filterKind) return false;
      if (!q) return true;
      return (
        t.table_name.toLowerCase().includes(q) ||
        t.columns.some((c) => c.column.toLowerCase().includes(q))
      );
    });
  }, [tables, filterKind, search]);

  const handlePreviewTable = (tableName: string) => {
    const previewSql = `SELECT *\nFROM public.${tableName}\nLIMIT 20;`;
    setActivePreviewTable(tableName);
    setMobileTablesOpen(false);
    setSql(previewSql);
    executeQuery(previewSql);
  };

  const handleInsertText = (snippet: string) => {
    const el = textareaRef.current;
    if (!el) {
      setSql((prev) => (prev ? `${prev} ${snippet}` : snippet));
      return;
    }
    const start = el.selectionStart ?? sql.length;
    const end = el.selectionEnd ?? sql.length;
    const before = sql.slice(0, start);
    const after = sql.slice(end);
    const padLeft = before.length > 0 && !/[\s(]$/.test(before) ? " " : "";
    const next = `${before}${padLeft}${snippet}${after}`;
    setSql(next);
    requestAnimationFrame(() => {
      el.focus();
      const pos = start + padLeft.length + snippet.length;
      el.setSelectionRange(pos, pos);
    });
  };

  const handleDownloadCsv = () => {
    if (!result || result.columns.length === 0) return;
    const lines = [result.columns.join(",")];
    for (const r of result.rows) {
      lines.push(result.columns.map((col) => escapeCsvCell(r[col])).join(","));
    }
    const blob = new Blob([lines.join("\r\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = activePreviewTable ? `${activePreviewTable}_preview.csv` : "sql_query_result.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  const viewsCount = tables.filter((t) => t.table_type === "VIEW").length;
  const baseCount = tables.filter((t) => t.table_type === "BASE TABLE").length;

  return (
    <AppShell config={config}>
      {/* Compact Header */}
      <section className="border-b border-[#E2DACD] bg-[#EFECE4]/70">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-serif text-2xl sm:text-3xl text-[#1C1714]">SQL Lab</h1>
            <p className="text-xs text-[#5C4B3E] mt-0.5">
              Live PostgreSQL query box &amp; database explorer for Star Schema views and operational tables.
            </p>
          </div>
          <span className="px-2.5 py-1 border border-[#E2DACD] bg-white text-[11px] font-mono text-[#5C4B3E]">
            Read-Only · Max 200 rows · 4s timeout
          </span>
        </div>
      </section>

      {/* Main Studio Grid */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Live Database Tables & Views Explorer */}
          <aside className="lg:col-span-4 xl:col-span-3 bg-white border border-[#E2DACD] flex flex-col">
            <div className="p-3.5 border-b border-[#E2DACD] space-y-2.5">
              <button
                type="button"
                onClick={() => setMobileTablesOpen((v) => !v)}
                className="w-full flex items-center justify-between text-xs font-mono uppercase tracking-wider text-[#1C1714] font-semibold lg:cursor-default cursor-pointer"
              >
                <span className="inline-flex items-center gap-1.5">
                  <Database className="h-3.5 w-3.5 text-[#B45F24]" />
                  Tables &amp; Views ({tables.length})
                </span>
                <span className="lg:hidden inline-flex items-center gap-1 text-[11px] font-normal text-[#5C4B3E]">
                  {mobileTablesOpen ? "Hide" : "Browse"}
                  {mobileTablesOpen ? (
                    <ChevronDown className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronRight className="h-3.5 w-3.5" />
                  )}
                </span>
              </button>

              <div className={`${mobileTablesOpen ? "block" : "hidden lg:block"} space-y-2.5`}>
                <div className="relative">
                  <Search className="h-3.5 w-3.5 text-[#8C7A6B] absolute left-2.5 top-2.5" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Filter tables or columns..."
                    className="w-full pl-8 pr-2.5 py-1.5 text-xs bg-[#F7F4EE] border border-[#E2DACD] focus:outline-none focus:border-[#1C1714]"
                  />
                </div>

                <div className="grid grid-cols-3 gap-1 text-[11px] font-mono">
                  {(
                    [
                      ["all", `All (${tables.length})`],
                      ["VIEW", `Views (${viewsCount})`],
                      ["BASE TABLE", `Tables (${baseCount})`],
                    ] as const
                  ).map(([kind, label]) => {
                    const active = filterKind === kind;
                    return (
                      <button
                        key={kind}
                        type="button"
                        onClick={() => setFilterKind(kind)}
                        className={`py-1 border text-center cursor-pointer transition-colors ${
                          active
                            ? "bg-[#1C1714] text-[#F7F4EE] border-[#1C1714]"
                            : "bg-[#F7F4EE]/60 text-[#5C4B3E] border-[#E2DACD] hover:text-[#1C1714]"
                        }`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div
              className={`${
                mobileTablesOpen ? "block" : "hidden lg:block"
              } max-h-72 lg:max-h-[600px] overflow-y-auto divide-y divide-[#EFECE4]`}
            >
              {filteredTables.length === 0 ? (
                <div className="p-4 text-xs font-mono text-[#8C7A6B] text-center">
                  No matching tables or columns.
                </div>
              ) : (
                filteredTables.map((t) => {
                  const isExpanded = expandedTable === t.table_name;
                  const isPreviewing = activePreviewTable === t.table_name;
                  return (
                    <div key={t.table_name} className={isPreviewing ? "bg-[#F7F4EE]/70" : ""}>
                      <div className="px-3 py-2 flex items-center justify-between gap-2 text-xs">
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedTable((cur) => (cur === t.table_name ? null : t.table_name))
                          }
                          className="flex items-center gap-1.5 min-w-0 text-left hover:text-[#B45F24] cursor-pointer"
                          title="Inspect columns"
                        >
                          {isExpanded ? (
                            <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[#5C4B3E]" />
                          ) : (
                            <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[#5C4B3E]" />
                          )}
                          <Table2
                            className={`h-3.5 w-3.5 shrink-0 ${
                              t.table_type === "VIEW" ? "text-[#B45F24]" : "text-[#235E45]"
                            }`}
                          />
                          <span className="font-mono truncate text-[#1C1714]">{t.table_name}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handlePreviewTable(t.table_name)}
                          className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-mono border border-[#E2DACD] bg-white text-[#5C4B3E] hover:border-[#1C1714] hover:text-[#1C1714] shrink-0 cursor-pointer"
                          title={`Preview rows from ${t.table_name}`}
                        >
                          <Eye className="h-3 w-3" />
                          Preview
                        </button>
                      </div>

                      {isExpanded && (
                        <div className="px-3 pb-2.5 pt-1 bg-[#F7F4EE]/80 border-t border-[#EFECE4] space-y-1">
                          <div className="flex items-center justify-between text-[10px] font-mono text-[#8C7A6B] uppercase pb-0.5">
                            <span>{t.table_type === "VIEW" ? "View" : "Base Table"}</span>
                            <button
                              type="button"
                              onClick={() => handleInsertText(`public.${t.table_name}`)}
                              className="underline hover:text-[#1C1714] cursor-pointer"
                            >
                              + insert name
                            </button>
                          </div>
                          {t.columns.map((c) => (
                            <button
                              key={c.column}
                              type="button"
                              onClick={() => handleInsertText(c.column)}
                              className="w-full flex items-center justify-between gap-2 px-1.5 py-0.5 text-[11px] font-mono text-left hover:bg-white rounded-xs cursor-pointer"
                              title="Click to insert column name"
                            >
                              <span className="text-[#1C1714] truncate">{c.column}</span>
                              <span className="text-[#8C7A6B] text-[10px] shrink-0">
                                {shortType(c.type)}
                              </span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </aside>

          {/* Right: Pure SQL Box + Result Table */}
          <div className="lg:col-span-8 xl:col-span-9 space-y-5 min-w-0">
            {/* Pure Query Box */}
            <section className="bg-white border border-[#E2DACD] p-4 sm:p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label
                  htmlFor="sql-lab-editor"
                  className="text-xs font-mono uppercase tracking-wider text-[#5C4B3E]"
                >
                  SQL Query (Ctrl+Enter / Cmd+Enter to Run)
                </label>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setSql("");
                      setErrorMsg(null);
                      setActivePreviewTable(null);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-[#E2DACD] text-xs font-mono text-[#5C4B3E] hover:text-[#1C1714] cursor-pointer"
                  >
                    <Trash2 className="h-3 w-3" />
                    Clear
                  </button>
                  <button
                    type="button"
                    disabled={running}
                    onClick={() => {
                      setActivePreviewTable(null);
                      executeQuery(sql);
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-1.5 bg-[#1C1714] text-[#F7F4EE] text-xs font-mono uppercase tracking-wider hover:bg-[#235E45] disabled:opacity-50 transition-colors cursor-pointer"
                  >
                    <Play className="h-3.5 w-3.5" />
                    {running ? "Running..." : "Run Query"}
                  </button>
                </div>
              </div>

              <textarea
                ref={textareaRef}
                id="sql-lab-editor"
                value={sql}
                onChange={(e) => setSql(e.target.value)}
                onKeyDown={(e) => {
                  if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                    e.preventDefault();
                    setActivePreviewTable(null);
                    executeQuery(sql);
                  }
                }}
                rows={9}
                spellCheck={false}
                className="w-full p-3.5 font-mono text-xs leading-relaxed bg-[#F7F4EE] text-[#1C1714] border border-[#D8CEBE] focus:outline-none focus:border-[#1C1714] resize-y"
                placeholder={
                  "-- Write a SELECT or WITH query, or click Preview on any table/view on the left\nSELECT *\nFROM public.fact_daily_pnl\nORDER BY sim_day DESC\nLIMIT 20;"
                }
              />

              {errorMsg && (
                <div className="p-3 border border-[#B5382A]/30 bg-[#B5382A]/10 text-xs font-mono text-[#B5382A] flex items-start gap-2">
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{errorMsg}</span>
                </div>
              )}
            </section>

            {/* Query Result Table */}
            <section className="bg-white border border-[#E2DACD]">
              <div className="px-4 sm:px-5 py-3 border-b border-[#E2DACD] bg-[#EFECE4]/50 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="flex flex-wrap items-center gap-2 font-mono">
                  <CheckCircle2
                    className={`h-4 w-4 ${result ? "text-[#235E45]" : "text-[#8C7A6B]"}`}
                  />
                  {result ? (
                    <span className="text-[#1C1714]">
                      <strong>{result.row_count}</strong> rows ·{" "}
                      <strong>{result.elapsed_ms} ms</strong>
                      {result.truncated && (
                        <span className="ml-2 text-[#B45F24]">(capped at 200 rows)</span>
                      )}
                    </span>
                  ) : (
                    <span className="text-[#5C4B3E]">
                      Run a query or click Preview on any table/view to inspect rows
                    </span>
                  )}
                </div>

                <button
                  type="button"
                  disabled={!result || result.rows.length === 0}
                  onClick={handleDownloadCsv}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-[#1C1714] bg-white text-xs font-mono uppercase text-[#1C1714] hover:bg-[#1C1714] hover:text-white disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" />
                  Export CSV
                </button>
              </div>

              {!result ? (
                <div className="p-10 text-center text-xs font-mono text-[#5C4B3E]">
                  {running
                    ? "Executing PostgreSQL query..."
                    : "No query executed yet."}
                </div>
              ) : result.rows.length === 0 ? (
                <div className="p-8 text-center text-xs font-mono text-[#5C4B3E]">
                  Query returned 0 rows.
                </div>
              ) : (
                <div className="overflow-x-auto max-h-[540px]">
                  <table className="w-full text-xs border-collapse">
                    <thead className="sticky top-0 bg-[#F7F4EE] border-b border-[#E2DACD]">
                      <tr>
                        {result.columns.map((col) => (
                          <th
                            key={col}
                            className="px-3.5 py-2.5 text-left font-mono font-semibold text-[#5C4B3E] whitespace-nowrap"
                          >
                            {col}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EFECE4]">
                      {result.rows.map((row, idx) => (
                        <tr key={idx} className="hover:bg-[#F7F4EE]/60">
                          {result.columns.map((col) => {
                            const { text, isNumeric } = formatCellValue(row[col]);
                            return (
                              <td
                                key={col}
                                className={`px-3.5 py-2 font-mono whitespace-nowrap tabular-nums ${
                                  text === "NULL"
                                    ? "text-[#8C7A6B] italic"
                                    : isNumeric
                                      ? "text-right text-[#1C1714]"
                                      : "text-left text-[#1C1714]"
                                }`}
                              >
                                {text}
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
