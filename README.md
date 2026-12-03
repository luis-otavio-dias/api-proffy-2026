# Proffy API

API do **Proffy**, uma plataforma para conectar alunos e professores. O projeto fornece o backend com cadastro de usuários, autenticação via JWT, criação e listagem de aulas, persistência em PostgreSQL e documentação interativa da API.

## Tecnologias

- Node.js e TypeScript
- Fastify
- PostgreSQL
- Drizzle ORM e Drizzle Kit
- Zod
- JWT (`jsonwebtoken`) e cookies (`@fastify/cookie`)
- Docker Compose

## Pré-requisitos

- [Node.js](https://nodejs.org/) (versão LTS recomendada)
- npm
- [Docker](https://www.docker.com/) e Docker Compose

## Como executar localmente

1. Clone o repositório e entre na pasta do backend.

   ```bash
   git clone <url-do-repositorio>
   cd backend
   ```

2. Instale as dependências.

   ```bash
   npm install
   ```

3. Crie seu arquivo de variáveis de ambiente a partir do exemplo.

   **PowerShell:**

   ```powershell
   Copy-Item .env.example .env
   ```

   **macOS/Linux:**

   ```bash
   cp .env.example .env
   ```

4. Inicie o PostgreSQL com Docker.

   ```bash
   docker compose up -d
   ```

5. Aplique as migrações no banco de dados.

   ```bash
   npm run db:migrate
   ```

6. Inicie a API em modo de desenvolvimento.

   ```bash
   npm run dev
   ```

A aplicação ficará disponível em `http://localhost:3333` e reiniciará automaticamente quando os arquivos TypeScript forem alterados.

## Variáveis de ambiente

Configure o arquivo `.env` com os valores necessários:

```env
COOKIE_SECRET="uma-chave-secreta-para-cookies"
DATABASE_URL="postgres://postgres:postgres@localhost:5432/proffy_database"
NODE_ENV="development"
JWT_TOKEN="uma-chave-secreta-para-tokens"
```

O `DATABASE_URL` acima corresponde ao banco criado pelo `docker-compose.yml`. Em ambientes compartilhados ou de produção, use segredos fortes e não versione o arquivo `.env`. O `JWT_TOKEN` é usado para assinar e verificar os tokens de sessão; alterá-lo invalida os tokens já emitidos.

## Rotas da API

A documentação interativa OpenAPI fica disponível em:

```text
http://localhost:3333/docs
```

| Método | Rota | Acesso | Descrição |
| --- | --- | --- | --- |
| `POST` | `/users` | Pública | Cadastro de usuário. |
| `POST` | `/sessions` | Pública | Login. Retorna um JWT e, quando o header `x-platform: web` é enviado, também define o cookie httpOnly `token`. |
| `POST` | `/classes` | **Protegida** (`preHandler: checkRequestJWT`) | Cria uma aula e seus horários em uma transação. |
| `GET` | `/classes` | Pública | Lista aulas filtrando por `week_day`, `subject` e `time` (todos obrigatórios). |

Prints da documentação interativa (`/docs`), capturados no navegador integrado do Orca:

![POST /sessions no /docs](docs/screenshots/docs-post-sessions.png)

![POST /classes no /docs](docs/screenshots/docs-post-classes.png)

![GET /classes no /docs](docs/screenshots/docs-get-classes.png)

### Criar usuário

`POST /users`

Exemplo de corpo da requisição:

```json
{
  "name": "Maria Silva",
  "email": "maria@example.com",
  "password": "senha-segura",
  "whatsapp": "31999999999"
}
```

Resposta de sucesso (`201 Created`):

```json
{
  "userId": "uuid-do-usuario"
}
```

As senhas são armazenadas com hash usando Argon2.

## Autenticação

A autenticação acontece em camadas, da validação da requisição até o handler:

1. **Validação com Zod** — o `schema` da rota valida `body`/`querystring` antes de qualquer outra etapa. Se o formato for inválido, a requisição nem chega ao hook nem ao handler.
2. **Hook `checkRequestJWT`** (`src/routes/hooks/check-request-jwt.ts`) — executado como `preHandler` das rotas protegidas. Ele lê o token nesta ordem:
   ```ts
   const token = request.cookies.token ?? request.headers.authorization
   ```
   Ou seja, o cookie `token` tem prioridade; na ausência dele, usa-se o header `Authorization` com o **token cru** (sem o prefixo `Bearer`). Sem token, a resposta é `401` com corpo vazio. Com token, `jwt.verify(token, env.JWT_TOKEN)` valida a assinatura e a expiração e grava o payload em `request.user`.
3. **Utilitário `getAuthenticatedUserFromRequest`** (`src/utils/get-authenticated-user-from-request.ts`) — devolve `request.user` (`{ sub, role }`) ou lança erro caso o usuário não esteja autenticado. É o ponto que garante, no código do handler, que existe um usuário autenticado.
4. **Handler** — usa `user.sub` como `user_id` da aula criada.

Detalhes importantes:

- **Erros de autenticação são genéricos**: token ausente, malformado, expirado ou assinado com outro secret resultam em `401 Unauthorized` com **corpo vazio**, sem revelar qual verificação falhou.
- O token expira em **1 dia** (`expiresIn: "1d"`), o que corresponde a `86400` segundos entre `iat` e `exp`.
- No login com `x-platform: web`, o cookie é definido com `httpOnly`, `SameSite=Lax`, `Path=/` e `Max-Age=86400`. O token também é retornado no corpo JSON em todos os casos, para uso por clientes mobile.

### Login (mobile)

`POST /sessions` sem `x-platform` retorna o token apenas no corpo:

```bash
curl -X POST http://localhost:3333/sessions \
  -H "Content-Type: application/json" \
  -d '{
    "email": "maria@example.com",
    "password": "senha-segura"
  }'
```

Resposta `200 OK`:

```json
{
  "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJhNGJjNWYyZS1iMzViLTQ3ZTgtOTY5ZC00MzMxNjJmMjNkMmUiLCJyb2xlIjoic3R1ZGVudCIsImlhdCI6MTc5NjI1NjA2NywiZXhwIjoxNzk2MzQyNDY3fQ.9oe_QEQSKHrn5umLfGPjWYhgUfpk1BoBH1Q8Kmbo5q4"
}
```

Payload do token (dados reais do teste):

```json
{
  "sub": "a4bc5f2e-b35b-47e8-969d-433162f23d2e",
  "role": "student",
  "iat": 1796256067,
  "exp": 1796342467
}
```

### Login (web)

`POST /sessions` com `x-platform: web` retorna o token no corpo **e** define o cookie:

```bash
curl -i -X POST http://localhost:3333/sessions \
  -H "Content-Type: application/json" \
  -H "x-platform: web" \
  -d '{
    "email": "maria@example.com",
    "password": "senha-segura"
  }'
```

Resposta `200 OK` (token truncado):

```http
HTTP/1.1 200 OK
set-cookie: token=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJhNGJjNWYyZS1iMzViLTQ3ZTgtOTY5ZC00MzMxNjJmMjNkMmUiLCJyb2xlIjoic3R1ZGVudCIsImlhdCI6MTc5NjI1NjA2NywiZXhwIjoxNzk2MzQyNDY3fQ.9oe_QEQSKHrn5umLfGPjWYhgUfpk1BoBH1Q8Kmbo5q4; Max-Age=86400; Path=/; HttpOnly; SameSite=Lax
```

```json
{
  "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...9oe_QEQSKHrn5umLfGPjWYhgUfpk1BoBH1Q8Kmbo5q4"
}
```

Credenciais inválidas retornam `400 Bad Request`:

```json
{
  "message": "Credenciais inválidas"
}
```

### Criar aula com token no header

`POST /classes` aceita o token cru no header `Authorization`:

```bash
curl -X POST http://localhost:3333/classes \
  -H "Content-Type: application/json" \
  -H "Authorization: $TOKEN" \
  -d '{
    "subject": "Matemática",
    "cost": 80,
    "schedules": [
      { "week_day": 1, "from": "09:00", "to": "12:00" },
      { "week_day": 3, "from": "14:00", "to": "18:00" }
    ]
  }'
```

Resposta `201 Created`:

```json
{
  "classId": "072b9ae0-6921-4e96-80c6-a6c06219ce8d"
}
```

### Criar aula com cookie (web)

Depois do login web, o cookie pode ser usado no lugar do header:

```bash
curl -X POST http://localhost:3333/classes \
  -H "Content-Type: application/json" \
  -b "token=$TOKEN" \
  -d '{
    "subject": "Matemática",
    "cost": 80,
    "schedules": [
      { "week_day": 1, "from": "09:00", "to": "12:00" }
    ]
  }'
```

Resposta `201 Created`:

```json
{
  "classId": "96496320-2804-463d-8a11-f6c54cf5add7"
}
```

### Criar aula sem token

```bash
curl -i -X POST http://localhost:3333/classes \
  -H "Content-Type: application/json" \
  -d '{
    "subject": "Matemática",
    "cost": 80,
    "schedules": [
      { "week_day": 1, "from": "09:00", "to": "12:00" }
    ]
  }'
```

Resposta `401 Unauthorized` com corpo vazio:

```text
HTTP/1.1 401 Unauthorized
```

### Corpo do `POST /classes`

- `subject`: nome da matéria (string).
- `cost`: custo por hora (número). É persistido como string no banco.
- `schedules`: array de horários, cada um com `week_day` (0–6), `from` e `to` no formato `"HH:MM"`.

O hook garante o usuário, e o handler grava `classes.user_id` com o `sub` do token. A conversão `"HH:MM"` → minutos é feita por `convertHoursToMinutes` (por exemplo, `09:00` → `540`, `12:00` → `720`, `14:00` → `840`, `18:00` → `1080`).

### Listar aulas

`GET /classes` é pública, mas exige os três filtros: `week_day`, `subject` e `time`. O `week_day` deve ser um número de `0` (domingo) a `6`; `time` usa o formato `"HH:MM"`; `subject` é comparado sem diferenciar maiúsculas/minúsculas.

```bash
curl -G http://localhost:3333/classes \
  --data-urlencode "week_day=1" \
  --data-urlencode "subject=matemática" \
  --data-urlencode "time=10:00"
```

Resposta `200 OK`:

```json
[
  {
    "id": "072b9ae0-6921-4e96-80c6-a6c06219ce8d",
    "subject": "Matemática",
    "cost": "80",
    "userId": "a4bc5f2e-b35b-47e8-969d-433162f23d2e",
    "user": {
      "name": "Maria Silva",
      "avatar": null,
      "whatsapp": "31999999999",
      "bio": null
    },
    "schedule": {
      "weekDay": 1,
      "from": 540,
      "to": 720
    }
  }
]
```

Se algum filtro estiver ausente, a resposta é `400 Bad Request`:

```json
{
  "message": "Missing filters"
}
```

## Cenários de teste verificados

Os cenários abaixo foram executados contra `http://localhost:3333` com o servidor no ar, usando o usuário de teste `maria@example.com` criado via `POST /users`. Os status, corpos, IDs e tokens exibidos são os reais registrados nos testes.

### Cenário 1 — Login com credenciais válidas

```bash
curl -i -X POST http://localhost:3333/sessions \
  -H "Content-Type: application/json" \
  -d '{
    "email": "maria@example.com",
    "password": "senha-segura"
  }'
```

Resultado real: `200 OK`, com token retornado no corpo.

```json
{
  "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJhNGJjNWYyZS1iMzViLTQ3ZTgtOTY5ZC00MzMxNjJmMjNkMmUiLCJyb2xlIjoic3R1ZGVudCIsImlhdCI6MTc5NjI1NjA2NywiZXhwIjoxNzk2MzQyNDY3fQ.9oe_QEQSKHrn5umLfGPjWYhgUfpk1BoBH1Q8Kmbo5q4"
}
```

Payload decodificado:

```json
{
  "sub": "a4bc5f2e-b35b-47e8-969d-433162f23d2e",
  "role": "student",
  "iat": 1796256067,
  "exp": 1796342467
}
```

O mesmo login com `x-platform: web` também retornou `200 OK` e definiu o cookie `token` com `Max-Age=86400; Path=/; HttpOnly; SameSite=Lax`.

### Cenário 2 — Criar aula com token válido

```bash
curl -i -X POST http://localhost:3333/classes \
  -H "Content-Type: application/json" \
  -H "Authorization: $TOKEN" \
  -d '{
    "subject": "Matemática",
    "cost": 80,
    "schedules": [
      { "week_day": 1, "from": "09:00", "to": "12:00" },
      { "week_day": 3, "from": "14:00", "to": "18:00" }
    ]
  }'
```

Resultado real: `201 Created`.

```json
{
  "classId": "072b9ae0-6921-4e96-80c6-a6c06219ce8d"
}
```

Verificação feita diretamente no banco:

```text
classes.user_id = a4bc5f2e-b35b-47e8-969d-433162f23d2e
sub do token    = a4bc5f2e-b35b-47e8-969d-433162f23d2e
ASSOCIAÇÃO CORRETA ✔
```

Horários gravados, já convertidos em minutos:

```json
[
  { "week_day": 1, "from": 540, "to": 720 },
  { "week_day": 3, "from": 840, "to": 1080 }
]
```

Isso confirma `09:00 → 540`, `12:00 → 720`, `14:00 → 840` e `18:00 → 1080`.

O mesmo `POST /classes` usando o cookie httpOnly (login web) também retornou `201 Created`:

```json
{
  "classId": "96496320-2804-463d-8a11-f6c54cf5add7"
}
```

### Cenário 3 — Criar aula sem token

```bash
curl -i -X POST http://localhost:3333/classes \
  -H "Content-Type: application/json" \
  -d '{
    "subject": "Matemática",
    "cost": 80,
    "schedules": [
      { "week_day": 1, "from": "09:00", "to": "12:00" }
    ]
  }'
```

Resultado real: `401 Unauthorized`, corpo vazio.

```text
HTTP/1.1 401 Unauthorized

(corpo vazio)
```

O hook interrompe a requisição e o handler de criação não é executado.

### Cenário 4 — Criar aula com token inválido/expirado

Os três casos foram testados e retornaram `401 Unauthorized` com corpo vazio.

**4a — Token malformado:**

```bash
curl -i -X POST http://localhost:3333/classes \
  -H "Content-Type: application/json" \
  -H "Authorization: token-malformado" \
  -d '{ "subject": "Matemática", "cost": 80, "schedules": [{ "week_day": 1, "from": "09:00", "to": "12:00" }] }'
```

```text
HTTP/1.1 401 Unauthorized

(corpo vazio)
```

**4b — Token expirado:**

```bash
curl -i -X POST http://localhost:3333/classes \
  -H "Content-Type: application/json" \
  -H "Authorization: <token-expirado>" \
  -d '{ "subject": "Matemática", "cost": 80, "schedules": [{ "week_day": 1, "from": "09:00", "to": "12:00" }] }'
```

```text
HTTP/1.1 401 Unauthorized

(corpo vazio)
```

**4c — Token assinado com outro secret:**

```bash
curl -i -X POST http://localhost:3333/classes \
  -H "Content-Type: application/json" \
  -H "Authorization: <token-assinado-com-outro-secret>" \
  -d '{ "subject": "Matemática", "cost": 80, "schedules": [{ "week_day": 1, "from": "09:00", "to": "12:00" }] }'
```

```text
HTTP/1.1 401 Unauthorized

(corpo vazio)
```

Em todos os casos a resposta é genérica, sem indicar se o problema foi ausência, formato, expiração ou assinatura.

### Extras verificados — `GET /classes`

Listagem com os três filtros (`week_day=1`, `subject=matemática`, `time=10:00`): `200 OK`, retornando a aula criada no cenário 2.

```json
[
  {
    "id": "072b9ae0-6921-4e96-80c6-a6c06219ce8d",
    "subject": "Matemática",
    "cost": "80",
    "userId": "a4bc5f2e-b35b-47e8-969d-433162f23d2e",
    "user": {
      "name": "Maria Silva",
      "avatar": null,
      "whatsapp": "31999999999",
      "bio": null
    },
    "schedule": {
      "weekDay": 1,
      "from": 540,
      "to": 720
    }
  }
]
```

Filtros incompletos: `400 Bad Request`.

```json
{
  "message": "Missing filters"
}
```

`week_day=0` (domingo) é aceito como filtro válido e retorna `200 OK` com lista vazia, em vez de `Missing filters`:

```json
[]
```

### Prints dos testes no navegador integrado (Orca)

Os cenários acima também foram executados a partir da página `http://localhost:3333/docs` no navegador integrado do Orca (requisições `fetch` na mesma origem), com os mesmos resultados: login `200`, criação com token `201`, sem token `401` de corpo vazio, token malformado/expirado `401` de corpo vazio.

O print abaixo mostra o envio de `POST /classes` pela própria interface do Scalar ("Test Request"), **sem header `Authorization`**: o navegador enviou automaticamente o cookie httpOnly definido no login web, e a API respondeu **201 Created** — comprovando o fluxo de autenticação por cookie de ponta a ponta.

![Test Request no /docs respondendo 201 via cookie httpOnly](docs/screenshots/test-request-201-cookie.png)

## Scripts úteis

| Comando | Descrição |
| --- | --- |
| `npm run dev` | Inicia a API em desenvolvimento, com recarregamento automático. |
| `npm run db:generate` | Gera migrações Drizzle a partir do schema. |
| `npm run db:migrate` | Executa as migrações pendentes no banco. |
| `npm run db:studio` | Abre o Drizzle Studio para inspecionar o banco. |

## Banco de dados

O schema atual contempla usuários, aulas, horários de aulas e conexões entre usuários. As definições estão em `src/database/schema.ts`, e as migrações geradas ficam na pasta `drizzle/`.

- `users`: dados do usuário, incluindo `password` com hash Argon2 e `role`.
- `classes`: aulas criadas, com `user_id` referenciando o usuário autenticado.
- `class_schedule`: horários das aulas, com `week_day` (0–6) e `from`/`to` armazenados em minutos.
- `connections`: conexões entre usuários.

A criação de uma aula e de seus horários ocorre dentro de uma transação: se a inserção dos horários falhar, a aula também não é gravada.
