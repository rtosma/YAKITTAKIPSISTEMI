SHELL := /bin/bash
.DEFAULT_GOAL := help

COMPOSE := docker compose
COMPOSE_MON := docker compose -f docker-compose.yml -f docker-compose.monitoring.yml
COMPOSE_BACKUP := docker compose -f docker-compose.yml -f docker-compose.backup.yml

PG_USER := $(shell grep -E '^POSTGRES_USER=' .env 2>/dev/null | cut -d= -f2- || true)
PG_DB := $(shell grep -E '^POSTGRES_DB=' .env 2>/dev/null | cut -d= -f2- || true)
ifeq ($(strip $(PG_USER)),)
PG_USER := postgres
endif
ifeq ($(strip $(PG_DB)),)
PG_DB := yakittakip_db
endif

.PHONY: help env up up-fg down stop restart build rebuild-frontend rebuild-backend \
	ps health fix-backend logs logs-backend logs-frontend logs-postgres logs-emqx \
	db-schema db-seed db-init db-psql db-reset \
	monitoring-up monitoring-down backup-up backup-down \
	install dev lint test test-coverage smoke clean fclean re

##@ Genel
help: ## Kullanılabilir tüm hedefleri listeler
	@awk 'BEGIN {FS = ":.*##"; printf "\n\033[1;33mYakıt Takip Sistemi — Makefile\033[0m\n"} \
		/^[a-zA-Z0-9_-]+:.*?##/ { printf "  \033[36m%-20s\033[0m %s\n", $$1, $$2 } \
		/^##@/ { printf "\n\033[1m%s\033[0m\n", substr($$0, 5) } ' $(MAKEFILE_LIST)
	@echo ""

##@ Ortam & Kurulum
env: ## .env dosyalarını oluşturur ve __CHANGE_ME__ yer tutucularını rastgele sırlarla doldurur
	@test -f .env || cp .env.example .env
	@test -f backend/.env || cp backend/.env.example backend/.env
	@test -f frontend/.env || cp frontend/.env.example frontend/.env
	@python3 -c 'import re, secrets; shared = {}; repl = lambda m: f"{m.group(1)}={shared.setdefault(m.group(1), secrets.token_hex(int(m.group(2))))}"; pat = re.compile(r"^([A-Z0-9_]+)=__CHANGE_ME_RUN_openssl_rand_-hex_(\d+)__", re.M); res = [((lambda t: (open(p, "w", encoding="utf-8").write(t[0]) if t[1] else 0, t[1])[1])(pat.subn(repl, open(p, encoding="utf-8").read()))) for p in (".env", "backend/.env")]; print(f".env hazır (doldurulan yer tutucu: kök={res[0]}, backend={res[1]})")'

##@ Docker Compose
up: env ## Tüm servisleri derleyip arka planda başlatır ve DB şemasını doğrular
	$(COMPOSE) up -d --build
	$(MAKE) fix-backend

up-fg: env ## Tüm servisleri derleyip ön planda başlatır (loglar canlı)
	$(COMPOSE) up --build

down: ## Tüm konteynerleri durdurur ve kaldırır (veriler korunur)
	$(COMPOSE) down

stop: ## Çalışan konteynerleri durdurur
	$(COMPOSE) stop

restart: ## Tüm servisleri yeniden başlatır
	$(COMPOSE) restart

build: ## Tüm Docker imajlarını yeniden derler
	$(COMPOSE) build

rebuild-frontend: ## Sadece frontend imajını yeniden derleyip günceller
	$(COMPOSE) up -d --build --no-deps frontend

rebuild-backend: ## Sadece backend imajını yeniden derleyip günceller
	$(COMPOSE) up -d --build --no-deps backend

ps: ## Çalışan servislerin durumunu gösterir
	$(COMPOSE) ps

health: ## Nginx üzerinden /api/v1/health uç noktasını kontrol eder
	$(COMPOSE) exec -T frontend wget -qO- http://127.0.0.1/api/v1/health && echo ""

fix-backend: ## Eksik DB şemasını (rootless Docker izin sorunu) yükler ve backend'i ayağa kaldırır
	@echo "⏳ PostgreSQL bekleniyor..."
	@for i in $$(seq 1 30); do \
		$(COMPOSE) exec -T postgres pg_isready -h 127.0.0.1 -U $(PG_USER) -d $(PG_DB) >/dev/null 2>&1 && break; \
		sleep 1; \
	done
	@if [ "$$($(COMPOSE) exec -T postgres psql -U $(PG_USER) -d $(PG_DB) -tAc "SELECT to_regclass('public.hardware_devices');" | tr -d '[:space:]')" != "hardware_devices" ]; then \
		echo "📦 Veritabanı tabloları eksik — şema ve başlangıç verileri uygulanıyor..."; \
		$(MAKE) db-schema; \
		$(MAKE) db-seed; \
	else \
		echo "✅ Veritabanı şeması zaten mevcut."; \
	fi
	$(COMPOSE) restart backend
	@echo "⏳ Backend sağlık kontrolü bekleniyor..."
	@for i in $$(seq 1 30); do \
		$(COMPOSE) exec -T frontend wget -qO- http://127.0.0.1/api/v1/health >/dev/null 2>&1 && break; \
		sleep 1; \
	done
	$(COMPOSE) ps
	$(MAKE) health

##@ Loglar
logs: ## Tüm servislerin loglarını canlı izler
	$(COMPOSE) logs -f --tail=100

logs-backend: ## Backend loglarını canlı izler
	$(COMPOSE) logs -f --tail=100 backend

logs-frontend: ## Frontend (Nginx) loglarını canlı izler
	$(COMPOSE) logs -f --tail=100 frontend

logs-postgres: ## PostgreSQL loglarını canlı izler
	$(COMPOSE) logs -f --tail=100 postgres

logs-emqx: ## EMQX (MQTT) loglarını canlı izler
	$(COMPOSE) logs -f --tail=100 emqx

##@ Veritabanı (PostgreSQL)
db-schema: ## Şemayı (schema.sql) çalışan PostgreSQL veritabanına uygular
	$(COMPOSE) exec -T postgres psql -v ON_ERROR_STOP=1 -U $(PG_USER) -d $(PG_DB) < backend/src/db/schema.sql

db-seed: ## Demo başlangıç verilerini (seed_mock_data.sql) uygular
	$(COMPOSE) exec -T postgres psql -v ON_ERROR_STOP=1 -U $(PG_USER) -d $(PG_DB) < backend/src/db/seed_mock_data.sql

db-init: db-schema db-seed ## Şema + seed uygulayıp backend servisini yeniden başlatır
	$(COMPOSE) restart backend

db-psql: ## PostgreSQL etkileşimli psql konsolunu açar
	$(COMPOSE) exec postgres psql -U $(PG_USER) -d $(PG_DB)

db-reset: ## Veritabanı şemasını sıfırlar, şema+seed uygular ve backend'i yeniden başlatır
	$(COMPOSE) exec -T postgres psql -v ON_ERROR_STOP=1 -U $(PG_USER) -d $(PG_DB) -c "DROP SCHEMA public CASCADE; CREATE SCHEMA public;"
	$(MAKE) db-init

##@ İzleme & Yedekleme
monitoring-up: env ## Prometheus + Grafana izleme yığınını başlatır
	$(COMPOSE_MON) up -d

monitoring-down: ## İzleme yığınını durdurur
	$(COMPOSE_MON) down

backup-up: env ## Otomatik yedekleme servisini başlatır
	$(COMPOSE_BACKUP) up -d

backup-down: ## Yedekleme servisini durdurur
	$(COMPOSE_BACKUP) down

##@ Yerel Geliştirme & Test (Node.js 20+)
install: ## Kök, backend ve frontend npm bağımlılıklarını kurar
	npm install && npm run install:all

dev: env ## Backend ve frontend geliştirme sunucularını birlikte başlatır
	npm run dev

lint: ## Backend ve frontend TypeScript tip kontrollerini çalıştırır
	npm run lint

test: ## Backend ve frontend birim testlerini çalıştırır
	npm test

test-coverage: ## Kapsam (coverage) raporuyla birim testlerini çalıştırır
	npm run test:coverage

smoke: ## Çalışan sisteme karşı smoke test betiğini çalıştırır
	node scripts/smoke-test.mjs

##@ Temizlik
clean: ## Konteynerleri durdurur ve kaldırır (veriler korunur)
	$(COMPOSE) down

fclean: ## Konteynerleri, Docker hacimlerini (pgdata/redisdata/emqxdata) ve dist klasörlerini siler
	$(COMPOSE) down -v --remove-orphans
	rm -rf backend/dist frontend/dist

re: ## Her şeyi sıfırlayıp temiz kurulumla yeniden başlatır
	$(MAKE) fclean
	$(MAKE) up
