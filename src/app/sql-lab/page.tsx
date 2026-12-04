import { getPublicSupabase } from "@/lib/supabase";
import { SqlLabPanel, SchemaTableInfo } from "@/components/SqlLabPanel";
import { SimulationConfig } from "@/lib/types";

export const dynamic = "force-dynamic";

const SCHEMA_QUERY = `
SELECT
  t.table_name,
  t.table_type,
  json_agg(
    json_build_object('column', c.column_name, 'type', c.data_type)
    ORDER BY c.ordinal_position
  ) AS columns
FROM information_schema.tables t
JOIN information_schema.columns c
  ON c.table_schema = t.table_schema AND c.table_name = t.table_name
WHERE t.table_schema = 'public'
GROUP BY t.table_name, t.table_type
ORDER BY t.table_type DESC, t.table_name ASC
`;

export default async function SqlLabPage() {
  const supabase = getPublicSupabase();

  const [cfgRes, schemaRes] = await Promise.all([
    supabase.from("simulation_config").select("*").eq("id", 1).single(),
    supabase.rpc("run_readonly_sql", { p_sql: SCHEMA_QUERY }),
  ]);

  const rawRows = Array.isArray((schemaRes.data as { rows?: unknown[] } | null)?.rows)
    ? ((schemaRes.data as { rows: Record<string, unknown>[] }).rows ?? [])
    : [];

  const tables: SchemaTableInfo[] = rawRows.map((row) => ({
    table_name: String(row.table_name ?? ""),
    table_type: row.table_type === "VIEW" ? "VIEW" : "BASE TABLE",
    columns: Array.isArray(row.columns)
      ? row.columns.map((c) => {
          const col = c as { column?: string; type?: string };
          return {
            column: String(col.column ?? ""),
            type: String(col.type ?? ""),
          };
        })
      : [],
  }));

  return (
    <SqlLabPanel
      config={(cfgRes.data as SimulationConfig | null) ?? null}
      tables={tables}
    />
  );
}
