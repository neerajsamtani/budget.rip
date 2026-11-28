.PHONY: help test test-coverage test-quick install lint lint-fix typecheck openapi sandbox clean pg-dump

help: ## Show this help message
	@echo "Available commands:"
	@grep -E '^[a-zA-Z_-]+:.*?## .*$$' $(MAKEFILE_LIST) | awk 'BEGIN {FS = ":.*?## "}; {printf "  \033[36m%-15s\033[0m %s\n", $$1, $$2}'

install: ## Install/update dependencies
	@echo "Installing dependencies with uv..."
	@uv sync
	@echo "✓ Dependencies installed"

test: ## Run all tests
	@echo "Running tests..."
	@uv run pytest tests/ -v

test-coverage: ## Run tests with coverage report
	@uv run pytest tests/ -v --cov=. --cov-report=html --cov-report=term

test-quick: ## Run tests without verbose output
	@uv run pytest tests/

lint: ## Check code with ruff (linting + formatting)
	@echo "Checking code with ruff..."
	@uv run ruff check .
	@uv run ruff format --check .
	@echo "✓ All checks passed"

lint-fix: ## Fix code issues with ruff (auto-fix + format)
	@echo "Fixing code issues with ruff..."
	@uv run ruff check --fix .
	@uv run ruff format .
	@echo "✓ Code fixed and formatted"

typecheck: ## Run mypy type checking
	uv run mypy .

openapi: ## Regenerate the checked-in OpenAPI spec
	@uv run python scripts/dump_openapi.py > openapi.json

sandbox: ## Recreate and seed the local sandbox database (scripts/sandbox.sh also starts the app)
	@BUDGIT_SANDBOX=1 uv run python -m sandbox.seed

clean: ## Remove virtual environment and cache files
	rm -rf .venv
	rm -rf .pytest_cache
	rm -rf __pycache__
	rm -rf .coverage
	rm -rf htmlcov
	find . -type d -name __pycache__ -exec rm -rf {} + 2>/dev/null || true
	find . -type f -name "*.pyc" -delete
	@echo "✓ Cleaned up"

pg-dump: ## Create PostgreSQL database dump (requires PGPASSWORD env var)
	@if [ -z "$$PGPASSWORD" ]; then \
		echo "Error: PGPASSWORD environment variable is not set"; \
		echo "Usage: PGPASSWORD=your_password make pg-dump"; \
		exit 1; \
	fi
	@echo "Creating PostgreSQL dump..."
	@pg_dump -h us-west-3.pg.psdb.cloud -p 5432 \
		-U pscale_api_jlyfrqc8m3a2.msciuxoprsk4 \
		-d postgres --clean --if-exists \
		> budgit_postgres_dump_$$(date +%Y_%m_%d).sql
	@echo "✓ Dump created: budgit_postgres_dump_$$(date +%Y_%m_%d).sql"
