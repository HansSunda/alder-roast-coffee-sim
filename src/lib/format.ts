export function formatUsd(value: number | string | null | undefined, decimals = 2): string {
  const num = Number(value ?? 0);
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(Number.isFinite(num) ? num : 0);
}

export function formatNumber(value: number | string | null | undefined, decimals = 0): string {
  const num = Number(value ?? 0);
  return new Intl.NumberFormat("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(Number.isFinite(num) ? num : 0);
}

export function formatSimDate(startDateStr: string, simDay: number): string {
  const [y, m, d] = startDateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + simDay));
  return dt.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

export function formatSimHour(hour: number, isoTs?: string): string {
  if (isoTs) {
    const dt = new Date(isoTs);
    const hh = dt.getUTCHours();
    const mm = String(dt.getUTCMinutes()).padStart(2, "0");
    const period = hh >= 12 ? "PM" : "AM";
    const h12 = hh % 12 === 0 ? 12 : hh % 12;
    return `${h12}:${mm} ${period}`;
  }
  const period = hour >= 12 ? "PM" : "AM";
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  return `${h12}:00 ${period}`;
}

export function formatCategoryLabel(category: string): string {
  if (category === "coffee") return "Espresso Bar";
  if (category === "non_coffee") return "Tea & Cacao";
  if (category === "food") return "Bakery & Kitchen";
  return category;
}

export function formatSegmentLabel(segment: string): string {
  return segment
    .split("_")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}
