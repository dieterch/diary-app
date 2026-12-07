import prisma from '../../utils/prisma'
import { parseHba1cResult } from '../../utils/hba1c'

export default defineEventHandler(async (event) => {
  const data = parseHba1cResult(await readBody(event))
  return prisma.hba1cResult.create({ data })
})
