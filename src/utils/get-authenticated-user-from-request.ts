import type { FastifyRequest } from "fastify"

export function getAuthenticatedUserFromRequest(request: FastifyRequest): { sub: string; role: "student" | "teacher" } {
    if (!request.user) {
        throw new Error("Usuário não autenticado")
    }

    return request.user
}
