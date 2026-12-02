import { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import z from "zod";
import { db } from "../database/client.ts";
import { classes, classSchedule, users } from "../database/schema.ts";
import { convertHoursToMinutes } from "../utils/convert-hours-to-minutes.ts";
import { and, eq, gt, ilike, lte } from "drizzle-orm";

export const listClassesRouter: FastifyPluginAsyncZod = async (server) => {
    server.get("/classes", {
        schema: {
            tags: ["Classes"],
            summary: "List Classes",
            querystring: z.object({
                week_day: z.coerce.number().optional(),
                subject: z.string().optional(),
                time: z.string().optional()
            }),
            response: {
                200: z.array(z.object({
                    id: z.uuid(),
                    subject: z.string(),
                    cost: z.string(),
                    userId: z.uuid(),
                    user: z.object({
                        name: z.string(),
                        avatar: z.string().nullable(),
                        whatsapp: z.string(),
                        bio: z.string().nullable()
                    }),
                    schedule: z.object({
                        weekDay: z.number(),
                        from: z.number(),
                        to: z.number()
                    })
                })),
                400: z.object({ message: z.string() })
            }
        }
    }, async (request, reply) => {
        const { week_day, subject, time } = request.query

        // week_day = 0 é domingo e, por ser falsy, não pode ser descartado como filtro ausente.
        if ((!week_day && week_day != 0) || !subject || !time) {
            return reply.status(400).send({ message: "Missing filters" })
        }

        const timeInMinutes = convertHoursToMinutes(time)

        const classesList = await db
            .select({
                id: classes.id,
                subject: classes.subject,
                cost: classes.cost,
                userId: classes.userId,
                user: {
                    name: users.name,
                    avatar: users.avatar,
                    whatsapp: users.whatsapp,
                    bio: users.bio
                },
                schedule: {
                    weekDay: classSchedule.weekDay,
                    from: classSchedule.from,
                    to: classSchedule.to
                }
            })
            .from(classes)
            .innerJoin(users, eq(users.id, classes.userId))
            .innerJoin(classSchedule, eq(classSchedule.classId, classes.id))
            .where(and(
                eq(classSchedule.weekDay, week_day),
                ilike(classes.subject, `%${subject}%`),
                lte(classSchedule.from, timeInMinutes),
                gt(classSchedule.to, timeInMinutes)
            ))

        return reply.send(classesList)
    })
}
