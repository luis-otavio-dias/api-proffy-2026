import { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import z from "zod";
import { db } from "../database/client.ts";
import { users } from "../database/schema.ts";
import { verify } from "argon2";
import { eq } from "drizzle-orm";
import jwt from "jsonwebtoken";
import { env } from "../utils/env.ts";

export const createSessionRouter: FastifyPluginAsyncZod = async (server) => {
    server.post("/sessions", {
        schema: {
            tags: ["Auth"],
            summary: "Create Session",
            body: z.object({
                email: z.email(),
                password: z.string()
            }),
            response: {
                200: z.object({ token: z.string() }),
                400: z.object({ message: z.string() })
            }
        }
    }, async (request, reply) => {
        const { email, password } = request.body

        const result = await db.select().from(users).where(eq(users.email, email))
        const user = result[0]

        if (!user) {
            return reply.status(400).send({ message: "Credenciais inválidas" })
        }

        const passwordMatches = await verify(user.password, password).catch(() => false)

        if (!passwordMatches) {
            return reply.status(400).send({ message: "Credenciais inválidas" })
        }

        const token = jwt.sign(
            { sub: user.id, role: user.role ?? "student" },
            env.JWT_TOKEN,
            { expiresIn: "1d" }
        )

        const platform = request.headers["x-platform"]

        if (platform === "web") {
            reply.setCookie("token", token, {
                httpOnly: true,
                path: "/",
                sameSite: "lax",
                maxAge: 60 * 60 * 24
            })
        }

        return reply.status(200).send({ token })
    })
}
