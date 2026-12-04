import { NextRequest, NextResponse } from "next/server";
import { getPublicSupabase } from "@/lib/supabase";

export const dynamic = "force-dynamic";

const FORBIDDEN_RE =
  /\b(insert|update|delete|drop|alter|create|truncate|grant|revoke|copy|call|do|vacuum|analyze|refresh|reindex|cluster|lock|set|reset|pg_sleep|pg_read_file|pg_read_binary_file|pg_ls_dir|pg_stat_file|lo_import|lo_export|dblink|private)\b/i;

function stripCommentsAndTrailingSemi(sql: string): string {
  const noBlock = sql.replace(/\/\*[\s\S]*?\*\//g, " ");
  const noLine = noBlock.replace(/--[^\r\n]*/g, " ");
  return noLine.trim().replace(/;+\s*$/, "");
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const rawSql = typeof body?.sql === "string" ? body.sql : "";

    if (!rawSql.trim()) {
      return NextResponse.json({ ok: false, error: "SQL query cannot be empty." }, { status: 400 });
    }
    if (rawSql.length > 4000) {
      return NextResponse.json(
        { ok: false, error: "SQL query exceeds maximum length of 4000 characters." },
        { status: 400 }
      );
    }

    const cleaned = stripCommentsAndTrailingSemi(rawSql);
    if (!cleaned) {
      return NextResponse.json({ ok: false, error: "SQL query cannot be empty." }, { status: 400 });
    }
    if (cleaned.includes(";")) {
      return NextResponse.json(
        { ok: false, error: "Multiple SQL statements are not allowed." },
        { status: 400 }
      );
    }
    if (!/^\s*(select|with)\b/i.test(cleaned)) {
      return NextResponse.json(
        { ok: false, error: "Only read-only SELECT or WITH queries are permitted." },
        { status: 400 }
      );
    }
    if (FORBIDDEN_RE.test(cleaned)) {
      return NextResponse.json(
        { ok: false, error: "Forbidden SQL keyword or schema detected." },
        { status: 400 }
      );
    }

    const supabase = getPublicSupabase();
    const { data, error } = await supabase.rpc("run_readonly_sql", { p_sql: rawSql });

    if (error) {
      return NextResponse.json({ ok: false, error: error.message }, { status: 400 });
    }

    const payload = (data ?? {}) as {
      rows?: Record<string, unknown>[];
      row_count?: number;
      truncated?: boolean;
      elapsed_ms?: number;
    };

    const rows = Array.isArray(payload.rows) ? payload.rows : [];
    const columns = rows.length > 0 ? Object.keys(rows[0]) : [];

    return NextResponse.json({
      ok: true,
      columns,
      rows,
      row_count: Number(payload.row_count ?? rows.length),
      truncated: Boolean(payload.truncated),
      elapsed_ms: Number(payload.elapsed_ms ?? 0),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to execute SQL query";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
