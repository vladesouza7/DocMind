# deploy/podman — DocMind em Podman rootless

Ajustes locais para rodar o DocMind no mesmo host que o Vlade-RAG, sem Docker.

## Rede compartilhada

O DocMind entra na rede Podman do Vlade-RAG e passa a conversar pelo nome do
container. Copie `compose.override.yaml.example` para `compose.override.yaml` na
raiz do repositório e suba com:

```sh
podman-compose -p docmind --env-file .env -f compose.yaml -f compose.override.yaml up -d
```

Por padrão o `VRAG_API_URL` aponta direto para `http://vlade-rag_api_1:8000`.

## Desvio do grafo (opcional)

Em hosts cujo CPU não executa `numpy` (sem SSE4/AVX), o LightRAG do RAG morre
com `Illegal instruction` (exit 132). A solução é um proxy Caddy no host que
desvia somente `/v1/knowledge-bases/*/graph/*` para um serviço leve
(`deploy/graph-lite` do repositório Vlade-RAG) e deixa o resto para a API do
RAG. Nesse cenário, `VRAG_API_URL` aponta para o proxy:

```yaml
services:
  api:
    environment:
      VRAG_API_URL: http://host.docker.internal:8090
```

O `compose.yaml` já declara `extra_hosts: host.docker.internal:host-gateway`
para o serviço `api`, então a chamada atravessa a fronteira do container.

Rollback: voltar `VRAG_API_URL` para `http://vlade-rag_api_1:8000` e reiniciar
o serviço `api`.
