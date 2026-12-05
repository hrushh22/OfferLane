# Deploying

## Web app (GitHub Pages)
1. Repository Settings → Pages → Source: **GitHub Actions**.
2. Every push to `main` runs `.github/workflows/pages.yml`.

## API (Render free web service)
1. New → Web Service → connect this repository.
2. Name `offerlane-api`, branch `main`, runtime **Docker**, root directory `services/api`, instance type **Free**.
3. Health check path `/api/health`. Auto-deploy: after CI checks pass.
4. No environment variables are needed yet.

## Connect them
Repository Settings → Secrets and variables → Actions → **Variables**: add `OFFERLANE_API_BASE` with the Render URL
(no trailing slash), then re-run the Pages workflow.
