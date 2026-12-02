import { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import z from "zod";
import { db } from "../database/client.ts";
import { classes, classSchedule } from "../database/schema.ts";
import { checkRequestJWT } from "./hooks/check-request-jwt.ts";
import { getAuthenticatedUserFromRequest } from "../utils/get-authenticated-user-from-request.ts";
import { convertHoursToMinutes } from "../utils/convert-hours-to-minutes.ts";

export const createClassesRouter: FastifyPluginAsyncZod = async (server) => {
    server.post("/classes", {
        preHandler: [checkRequestJWT],
        schema: {
            tags: ["Classes"],
            summary: "Create Class",
            body: z.object({
                subject: z.string(),
                cost: z.number(),
                schedules: z.array(z.object({
                    week_day: z.coerce.number().int().min(0).max(6),
                    from: z.string(),
                    to: z.string()
                }))
            }),
            response: {
                201: z.object({ classId: z.uuid() }),
                400: z.object({ message: z.string() })
            }
        }
    }, async (request, reply) => {
        const { subject, cost, schedules } = request.body
        const user = getAuthenticatedUserFromRequest(request)

        try {
            const classId = await db.transaction(async (tx) => {
                const result = await tx.insert(classes).values({
                    subject,
                    cost: String(cost),
                    userId: user.sub
                }).returning()
                const createdClass = result[0]

                await tx.insert(classSchedule).values(schedules.map((schedule) => ({
                    weekDay: schedule.week_day,
                    from: convertHoursToMinutes(schedule.from),
                    to: convertHoursToMinutes(schedule.to),
                    classId: createdClass.id
                })))

                return createdClass.id
            })

            return reply.status(201).send({ classId })
        } catch {
            return reply.status(400).send({ message: "Erro inesperado ao criar aula" })
        }
    })
}
