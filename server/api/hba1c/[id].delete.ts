import prisma from '../../utils/prisma'
import { parseHba1cId } from '../../utils/hba1c'

export default defineEventHandler(async (event) => {
  const id = parseHba1cId(event.context.params?.id)
  const result = await prisma.hba1cResult.deleteMany({ where: { id } })
  if (!result.count) throw createError({ statusCode: 404, statusMessage: 'Laborwert nicht gefunden.' })
  return { success: true }
})
