.PHONY: help build up down logs bash shell migrate test clean rebuild restart

help:
	@echo "Draftly Docker Commands"
	@echo ""
	@echo "Build:"
	@echo "  make build              Build all Docker images"
	@echo "  make rebuild            Rebuild without cache"
	@echo ""
	@echo "Services:"
	@echo "  make up                 Start all services"
	@echo "  make down               Stop all services"
	@echo "  make restart            Restart all services"
	@echo "  make restart-backend    Restart backend only"
	@echo "  make restart-frontend   Restart frontend only"
	@echo ""
	@echo "Logs:"
	@echo "  make logs               View all logs"
	@echo "  make logs-backend       View backend logs"
	@echo "  make logs-frontend      View frontend logs"
	@echo "  make logs-celery        View celery logs"
	@echo "  make logs-db            View database logs"
	@echo ""
	@echo "Database:"
	@echo "  make migrate            Run Django migrations"
	@echo "  make migrations         Create new migrations"
	@echo "  make createsuperuser    Create Django superuser"
	@echo "  make shell              Django shell"
	@echo "  make db-shell           PostgreSQL shell"
	@echo ""
	@echo "Development:"
	@echo "  make bash-backend       Bash into backend container"
	@echo "  make bash-frontend      Bash into frontend container"
	@echo "  make npm-install        Install npm packages"
	@echo "  make pip-install        Install pip packages (pass PKG=package_name)"
	@echo ""
	@echo "Maintenance:"
	@echo "  make clean              Stop all services and remove volumes"
	@echo "  make prune              Remove unused Docker resources"
	@echo "  make status             Show container status"
	@echo "  make test               Run backend tests"
	@echo ""

build:
	docker-compose build

rebuild:
	docker-compose build --no-cache

up:
	docker-compose up -d
	@echo "Services started! View logs with: make logs"

down:
	docker-compose down

restart:
	docker-compose restart

restart-backend:
	docker-compose restart backend

restart-frontend:
	docker-compose restart frontend

logs:
	docker-compose logs -f

logs-backend:
	docker-compose logs -f backend

logs-frontend:
	docker-compose logs -f frontend

logs-celery:
	docker-compose logs -f celery

logs-db:
	docker-compose logs -f postgres

status:
	docker-compose ps

migrate:
	docker-compose exec backend python manage.py migrate

migrations:
	docker-compose exec backend python manage.py makemigrations

createsuperuser:
	docker-compose exec backend python manage.py createsuperuser

shell:
	docker-compose exec backend python manage.py shell

db-shell:
	docker-compose exec postgres psql -U postgres -d draftly

bash-backend:
	docker-compose exec backend /bin/bash

bash-frontend:
	docker-compose exec frontend /bin/sh

npm-install:
	docker-compose exec frontend npm install

pip-install:
	docker-compose exec backend pip install $(PKG)

clean:
	docker-compose down -v

prune:
	docker system prune -f

test:
	docker-compose exec backend python manage.py test

lint:
	docker-compose exec backend python -m pylint
	docker-compose exec frontend npm run lint || true

backup-db:
	docker-compose exec postgres pg_dump -U postgres draftly > backup-$$(date +%Y%m%d-%H%M%S).sql

restore-db:
	docker-compose exec -T postgres psql -U postgres draftly < $(BACKUP_FILE)
