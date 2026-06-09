# Docker Setup Guide for Draftly

This project is fully dockerized with separate containers for the backend, frontend, database, cache, Celery worker, and a reverse proxy.

## Prerequisites

- Docker Desktop (or Docker + Docker Compose)
- Git
- 4GB+ RAM available for Docker

## Architecture

```
┌─────────────────────────────────────────────────┐
│              Nginx (Port 80)                    │
│         (Reverse Proxy & Load Balancer)         │
├─────────────────┬───────────────────────────────┤
│                 │                               │
│         ┌───────▼──────┐             ┌──────────▼────┐
│         │   Backend    │             │   Frontend    │
│         │  (Django)    │             │   (React)     │
│         │  Port 8000   │             │   Port 3000   │
│         └──────┬───────┘             └───────────────┘
│                │
│     ┌──────────┼──────────┐
│     │          │          │
│  ┌──▼───┐  ┌──▼──────┐  ┌─▼───────┐
│  │ DB   │  │ Redis   │  │ Celery  │
│  │(Pg)  │  │(Cache)  │  │(Worker) │
│  └──────┘  └─────────┘  └─────────┘
└─────────────────────────────────────────────────┘
```

## Quick Start

### 1. Setup Environment Variables

Copy the example environment file:

```bash
cp .env.example .env
```

Edit `.env` to configure your settings:
- Database credentials
- Django secret key
- Encryption key (if needed)
- Google OAuth credentials

### 2. Build and Start Services

Build the Docker images:

```bash
docker-compose build
```

Start all services:

```bash
docker-compose up -d
```

This will start:
- PostgreSQL database (port 5433)
- Redis cache (port 6379)
- Django backend (port 8000)
- Celery worker
- React frontend (port 3000)
- Nginx reverse proxy (port 80)

### 3. Initialize Database

```bash
# Run migrations
docker-compose exec backend python manage.py migrate

# Create superuser (optional)
docker-compose exec backend python manage.py createsuperuser
```

### 4. Access the Application

- **Frontend**: http://localhost:3000 or http://localhost (via Nginx)
- **Backend API**: http://localhost:8000 or http://localhost/api (via Nginx)
- **Django Admin**: http://localhost:8000/admin or http://localhost/admin (via Nginx)

## Common Commands

### View logs

```bash
# All services
docker-compose logs -f

# Specific service
docker-compose logs -f backend
docker-compose logs -f frontend
docker-compose logs -f celery
docker-compose logs -f postgres
```

### Stop all services

```bash
docker-compose down
```

### Stop and remove volumes (clean slate)

```bash
docker-compose down -v
```

### Rebuild a specific service

```bash
docker-compose build --no-cache backend
```

### Run one-off commands

```bash
# Run Django management commands
docker-compose exec backend python manage.py shell

# Run tests
docker-compose exec backend python manage.py test

# Install new Python packages
docker-compose exec backend pip install package_name

# Install new npm packages
docker-compose exec frontend npm install package_name
```

## Development Workflow

### Hot Reload

- **Frontend**: Changes in `draftly-frontend/src` are automatically reloaded (Vite HMR)
- **Backend**: Changes in `draftly-backend` require container restart:
  ```bash
  docker-compose restart backend
  ```

### Database Migrations

```bash
# Create a new migration
docker-compose exec backend python manage.py makemigrations

# Apply migrations
docker-compose exec backend python manage.py migrate

# See migration status
docker-compose exec backend python manage.py showmigrations
```

### Celery Tasks

Monitor Celery tasks:

```bash
# View worker logs
docker-compose logs -f celery
```

## Debugging

### Backend Debugging

Add Python debugger breakpoints:

```python
import pdb; pdb.set_trace()
```

Then attach to the container:

```bash
docker-compose exec backend python -m pdb manage.py runserver
```

### Database Access

Connect directly to PostgreSQL:

```bash
docker-compose exec postgres psql -U postgres -d draftly
```

### Redis CLI

Access Redis:

```bash
docker-compose exec redis redis-cli
```

## Production Considerations

### 1. Environment Variables

Set proper values in `.env`:
- `DEBUG=False`
- `SECRET_KEY=<generate-a-secure-key>`
- `ALLOWED_HOSTS=yourdomain.com,www.yourdomain.com`
- `ENCRYPTION_KEY=<generate-with-cryptography>`

### 2. SSL/HTTPS

Update `nginx.conf` to include SSL certificates and redirect HTTP to HTTPS.

### 3. Database Backups

```bash
# Backup database
docker-compose exec postgres pg_dump -U postgres draftly > backup.sql

# Restore database
docker-compose exec -T postgres psql -U postgres draftly < backup.sql
```

### 4. Static Files

Static files are collected automatically in the `backend_static` volume and served by Nginx.

### 5. Scale Services

For production, scale Celery workers:

```bash
docker-compose up -d --scale celery=3
```

## Troubleshooting

### Port Already in Use

Change ports in `docker-compose.yml`:

```yaml
ports:
  - "8080:8000"  # Map to different host port
```

### Permission Denied Errors

Make sure your user is part of the docker group:

```bash
sudo usermod -aG docker $USER
```

### Out of Memory

Increase Docker's memory limit in Docker Desktop settings or:

```bash
docker-compose up --memory-limit 2g
```

### Database Connection Failed

Check PostgreSQL container is healthy:

```bash
docker-compose ps  # View container status
docker-compose logs postgres  # View database logs
```

## CI/CD Integration

### GitHub Actions Example

Create `.github/workflows/docker.yml`:

```yaml
name: Build and Push Docker Images

on:
  push:
    branches: [main, develop]

jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v2
      - name: Build images
        run: docker-compose build
      - name: Push to registry
        run: |
          docker login -u ${{ secrets.DOCKER_USER }} -p ${{ secrets.DOCKER_PASS }}
          docker-compose push
```

## File Structure

```
Draftly/
├── docker-compose.yml       # Orchestration file
├── .env.example              # Environment template
├── nginx.conf               # Reverse proxy config
├── draftly-backend/
│   ├── Dockerfile           # Backend container definition
│   ├── .dockerignore        # Files to exclude from image
│   ├── requirements.txt      # Python dependencies
│   └── ...
└── draftly-frontend/
    ├── Dockerfile           # Frontend container definition
    ├── .dockerignore        # Files to exclude from image
    ├── package.json         # Node dependencies
    └── ...
```

## Support

For issues or questions, check:
- Container logs: `docker-compose logs`
- Docker documentation: https://docs.docker.com
- Docker Compose reference: https://docs.docker.com/compose/compose-file
