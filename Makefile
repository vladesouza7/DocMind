.PHONY: install dev dev-api dev-web test lint up down

# Cria o .env a partir do exemplo na primeira vez.
.env:
	cp .env.example .env

install: .env
	cd apps/api && uv sync
	cd apps/web && npm ci

# Sobe o backend e a interface juntos; Ctrl+C encerra os dois.
dev: .env
	@trap 'kill 0' INT TERM EXIT; $(MAKE) --no-print-directory dev-api & $(MAKE) --no-print-directory dev-web & wait

dev-api: .env
	cd apps/api && uv run --env-file ../../.env docmind-api

dev-web:
	cd apps/web && npm run dev

test:
	cd apps/api && uv run pytest
	cd apps/web && npx tsc -b && npm test

lint:
	cd apps/api && uv run ruff check . && uv run ruff format --check .

up:
	docker compose up -d --build

down:
	docker compose down
