import prisma from '../../utils/prisma'

export default defineEventHandler(() => prisma.hba1cResult.findMany({
  orderBy: [{ date: 'desc' }, { id: 'desc' }],
}))
