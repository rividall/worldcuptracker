.PHONY: help dev up rebuild stop frontend frontend-install _ensure-frontend-deps deploy down logs test snapshot backup-db reset-data

.DEFAULT_GOAL := dev

help: ## Show available targets
	@grep -E '^[a-zA-Z_-]+:.*?## .*$$' $(MAKEFILE_LIST) | awk 'BEGIN {FS = ":.*?## "}; {printf "  %-16s %s\n", $$1, $$2}'

# Local: db + backend run in Docker, the frontend runs in Vite (hot reload).
# docker-compose.dev.yml publishes the backend on 127.0.0.1:8006 for Vite's
# /api proxy; the server never loads it (backend stays unexposed there).
LOCAL_COMPOSE = docker compose -f docker-compose.yml -f docker-compose.dev.yml

dev: up _ensure-frontend-deps frontend ## Start db + backend (Docker, detached) and Vite on http://localhost:5173

up: ## Bring db + backend up, detached (no rebuild)
	$(LOCAL_COMPOSE) up -d --wait db backend

rebuild: ## Rebuild the backend image after Python/Dockerfile changes and bring db + backend up
	$(LOCAL_COMPOSE) up -d --build --wait db backend

stop: ## Stop db + backend (keeps containers and data)
	$(LOCAL_COMPOSE) stop db backend

frontend: ## Run only the Vite dev server (assumes db + backend are up)
	cd frontend && npm run dev

frontend-install: ## Install frontend deps (first-time setup)
	cd frontend && npm install

_ensure-frontend-deps:
	@test -d frontend/node_modules || (echo "→ Installing frontend deps…" && cd frontend && npm install)

deploy: ## Pull latest and rebuild on the server
	git pull && sudo docker compose up --build -d

down: ## Stop all containers
	sudo docker compose down

logs: ## Tail logs from all services
	sudo docker compose logs -f --tail=100

test: ## Run backend tests
	cd backend && python -m pytest

# --- Competition lifecycle (runbook: docs/research/competition-archive-deployment.md) ---

SOURCE ?= https://futbol.buenalynch.com/api/v1

snapshot: ## Freeze the live competition into frontend/public/archive/SLUG: make snapshot SLUG=worldcup2026 NAME="World Cup 2026"
	@test -n "$(SLUG)" -a -n "$(NAME)" || (echo 'usage: make snapshot SLUG=<slug> NAME="<name>" [SOURCE=<api base>]'; exit 1)
	python3 scripts/snapshot_competition.py --slug "$(SLUG)" --name "$(NAME)" --source "$(SOURCE)"

backup-db: ## (server) pg_dump the live database to backups/<timestamp>.sql.gz
	mkdir -p backups
	sudo docker compose exec -T db sh -c 'pg_dump -U "$$POSTGRES_USER" "$$POSTGRES_DB"' | gzip > backups/futbol-$$(date +%Y%m%d-%H%M%S).sql.gz
	@ls -lh backups | tail -1

reset-data: ## (server) DESTRUCTIVE: empty all synced tables before switching competition. Needs CONFIRM=yes
	@test "$(CONFIRM)" = "yes" || (echo "Refusing: this deletes all synced data. Run 'make backup-db' first, then: make reset-data CONFIRM=yes"; exit 1)
	sudo docker compose exec -T db sh -c 'psql -U "$$POSTGRES_USER" -d "$$POSTGRES_DB" -c "TRUNCATE scorers, group_standings, matches, teams, sync_runs RESTART IDENTITY;"'
	@echo "Synced tables emptied. Set FOOTBALL_DATA_COMPETITION in .env, then: sudo docker compose up -d --build backend"
