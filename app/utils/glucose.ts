type Entry = { bloodSugar?: unknown }

export function glucoseValue(raw: unknown): number | null {
  if (typeof raw !== "number" && typeof raw !== "string") return null
  const value = Number(raw)
  return Number.isFinite(value) && value > 0 ? value : null
}

export function glucoseMeasurements<T extends Entry>(entries: readonly T[]) {
  return entries.flatMap(entry => {
    const value = glucoseValue(entry.bloodSugar)
    return value === null ? [] : [{ entry, value }]
  })
}

export function glucoseStats(entries: readonly Entry[]) {
  const values = glucoseMeasurements(entries).map(({ value }) => value)
  const count = values.length
  if (!count) {
    return { count, mean: null, min: null, max: null, std: null, hba1c: null }
  }

  const mean = values.reduce((sum, value) => sum + value, 0) / count
  // Populationsstandardabweichung über alle gültigen Messungen des Zeitraums (N).
  const variance = values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / count
  return {
    count,
    mean,
    min: values.reduce((min, value) => Math.min(min, value)),
    max: values.reduce((max, value) => Math.max(max, value)),
    std: Math.sqrt(variance),
    hba1c: (mean + 46.7) / 28.7,
  }
}

export function formatGlucoseStat(value: number | null, unit: string, prefix = "") {
  return value === null ? "–" : `${prefix}${value.toFixed(1)} ${unit}`
}
