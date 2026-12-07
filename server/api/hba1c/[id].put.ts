import prisma from '../../utils/prisma'
import { parseHba1cId, parseHba1cResult } from '../../utils/hba1c'

export default defineEventHandler(async (event) => {
  const id = parseHba1cId(event.context.params?.id)
  const data = parseHba1cResult(await readBody(event))
  const result = await prisma.hba1cResult.updateMany({ where: { id }, data })
  if (!result.count) throw createError({ statusCode: 404, statusMessage: 'Laborwert nicht gefunden.' })
  return prisma.hba1cResult.findUnique({ where: { id } })
})
