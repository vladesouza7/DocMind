# DocMind

Interface web para conversar com documentos usando a API da [Vlade-RAG](../Vlade-RAG).

```text
navegador ──► apps/web (React + Vite) ──/api, /bff──► apps/api (Python, FastAPI) ──► Vlade-RAG (porta 8000)
```

- **apps/web**: a interface, com as telas Perguntar, Documentos, Buscar trechos, Wiki, Grafo e Configurações.
- **apps/api**: o backend da interface. Ele repassa `/api/*` para a Vlade-RAG, porque a API não habilita CORS. Ele também repassa as respostas em streaming (SSE) sem buffer, limita os envios a 50 MB e só aceita os servidores de `VRAG_ALLOWED_SERVERS`.

## Rodar localmente

Requisitos: [uv](https://docs.astral.sh/uv/), Node.js 22 e a API da Vlade-RAG no ar em `http://127.0.0.1:8000`.

```bash
make install   # cria o .env, instala o backend (uv) e a interface (npm)
make dev       # sobe o backend em :8090 e a interface em :5173
```

Abra `http://localhost:5173` e informe a chave de API da Vlade-RAG.

Para subir cada parte num terminal separado, use `make dev-api` e `make dev-web`.

## Configuração (.env)

| Variável | Padrão | Para que serve |
|---|---|---|
| `VRAG_API_URL` | `http://127.0.0.1:8000` | Servidor da Vlade-RAG |
| `VRAG_ALLOWED_SERVERS` | vazio | Outros servidores que o usuário pode escolher, separados por vírgula. Sem lista, só vale o padrão. |
| `DOCMIND_ADDR` | `127.0.0.1:8090` | Endereço do backend |
| `DOCMIND_DEV_BACKEND` | `http://localhost:8090` | Para onde o Vite repassa `/api` e `/bff` |
| `WEB_PORT` | `8088` | Porta da interface no Docker Compose |
| `DOCMIND_COMPOSE_API_URL` | `http://host.docker.internal:8000` | Vlade-RAG vista de dentro do contêiner |

A porta 8080 costuma estar ocupada pelo cAdvisor da pilha de monitoramento da Vlade-RAG. Por isso o padrão local é a 8090.

## Funções da Vlade-RAG na interface

| Tela | O que faz | O que o servidor precisa |
|---|---|---|
| Perguntar | Resposta em streaming com fontes. Um "Obrigado" ou um "Bom dia" recebe uma resposta social, sem busca e sem o aviso "Fora dos documentos". | — |
| Perguntar → Fontes | Escolhe os arquivos que entram na resposta e filtra pelo cabeçalho OKF (`type`, `status`). | — |
| Perguntar → Salvar na wiki | Gera uma página da wiki sobre a pergunta. | `VLADE_WIKI__ENABLED=true` e uma chave `writer` |
| Documentos | Envio com explicação das falhas, exemplo de documento OKF | — |
| Wiki | Lista, lê e baixa as páginas, gera uma página nova e verifica a wiki (lint). | `VLADE_WIKI__ENABLED=true` |
| Grafo | Busca no grafo com visualização das entidades e relações, andamento da extração e remontagem do grafo. | `VLADE_GRAPH__DATABASE_URL` e uma pasta criada com o grafo ligado |

O grafo é ligado ao criar a pasta, com a opção "Grafo de conhecimento": você informa o provedor, o modelo de extração e o limite de tokens. A API não muda a configuração de uma pasta que já existe.

O filtro de arquivos usa a chave de metadados `chat_file_id`, gravada em cada envio. É a mesma chave do chat de teste da Vlade-RAG.

## Testes

```bash
make test   # pytest do backend; tipos e testes (Vitest) da interface
make lint   # ruff no backend
```

## Docker Compose

```bash
make up     # interface em http://localhost:8088
make down
```
