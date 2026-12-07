export function parseHba1cResult(body: unknown) {
  const input = body as { date?: unknown; value?: unknown } | null
  const date = input?.date
  const value = input?.value

  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw createError({ statusCode: 400, statusMessage: 'Bitte ein gültiges Datum eingeben.' })
  }

  const parsedDate = new Date(`${date}T12:00:00Z`)
  if (Number.isNaN(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== date) {
    throw createError({ statusCode: 400, statusMessage: 'Bitte ein gültiges Datum eingeben.' })
  }

  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0 || value > 100) {
    throw createError({ statusCode: 400, statusMessage: 'Bitte einen HbA1c-Wert zwischen 0 und 100 % eingeben.' })
  }

  return { date, value }
}

export function parseHba1cId(id: string | undefined) {
  const parsed = Number(id)
  if (!Number.isSafeInteger(parsed) || parsed <= 0) {
    throw createError({ statusCode: 400, statusMessage: 'Ungültige ID.' })
  }
  return parsed
}
