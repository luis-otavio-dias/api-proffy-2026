import fastifySwagger from "@fastify/swagger"
import fastify from "fastify"
import { jsonSchemaTransform, serializerCompiler, validatorCompiler, type ZodTypeProvider } from "fastify-type-provider-zod"
import cors from "@fastify/cors"
import fastifyCookie from '@fastify/cookie'
import { env } from "./utils/env.ts"
import scalarAPIReference from "@scalar/fastify-api-reference"
import { createUserRouter } from "./routes/create-users.ts"
import { createSessionRouter } from "./routes/create-session.ts"
import { createClassesRouter } from "./routes/create-classes.ts"
import { listClassesRouter } from "./routes/list-classes.ts"

const server = fastify({
    logger: {
        transport: {
            target: "pino-pretty",
            options: {
                translateTime: "HH:MM:ss Z",
                ignore: "pid, hostname"
            }
        }
    }
}).withTypeProvider<ZodTypeProvider>()

server.register(fastifySwagger, {
    openapi: {
        info: {
            title: "Proffy API",
            version: "1.0.0"
        }
    },
    transform: jsonSchemaTransform
})

server.register(cors, {
    origin: '*',
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE"],
    allowedHeaders: ["Content-Type", 'Authorization', 'X-Platform'],
    credentials: true
})

server.register(fastifyCookie, {
    secret: env.COOKIE_SECRET
})

server.register(scalarAPIReference, {
    routePrefix: "/docs"
})

server.setValidatorCompiler(validatorCompiler)
server.setSerializerCompiler(serializerCompiler)

server.register(createUserRouter)
server.register(createSessionRouter)
server.register(createClassesRouter)
server.register(listClassesRouter)

server.listen({ port: 3333 }).then(() => {
    console.log("HTTP server is running")
})