# sujangainju.com.np
# Type "make" to see every command.

SITE := https://sujangainju.com.np
PORT ?= 8000
PY   ?= python3
export m

.DEFAULT_GOAL := help
.PHONY: help serve build check status commit deploy live undo policy worker-login worker-deploy worker-check

help: ## Show this list
	@echo "Usage: make <command>"
	@echo
	@awk -F ':.*## ' '/^[a-z-]+:.*## / { printf "  \033[36m%-15s\033[0m %s\n", $$1, $$2 }' $(MAKEFILE_LIST)
	@echo
	@echo "Usual order: make serve, edit, make check, make commit m=\"What changed\", make deploy"

# --- Work on the site ---------------------------------------------------------

serve: build ## See the site on this computer (PORT=8000). Add ?ads=preview to an address to see ad spaces
	@if command -v node >/dev/null; then \
		node _src/serve.mjs $(PORT); \
	else \
		echo "Node.js is not installed: the SEO tools' address boxes will not work here."; \
		echo "http://localhost:$(PORT)"; \
		$(PY) -m http.server $(PORT) --bind 127.0.0.1; \
	fi

build: ## Rebuild the pages after a change in _src, css or js
	@$(PY) _src/build.py .

check: build ## Rebuild, then look for broken links, SEO mistakes and code errors
	@if command -v node >/dev/null; then \
		for f in js/*.js js/tools/*.js _src/*.mjs _src/worker/*.js; do node --check "$$f" || exit 1; done; \
		echo "JavaScript is fine"; \
	fi
	@$(PY) _src/check.py

policy: ## Start a privacy policy for an app: make policy app=my-app
	@case "$(app)" in "" | *[!a-z0-9-]*) echo 'Use small letters, numbers and dashes: make policy app=my-app'; exit 1;; esac
	@test ! -e "privacy-policy/$(app)" || { echo "privacy-policy/$(app) already exists"; exit 1; }
	@mkdir -p "privacy-policy/$(app)"
	@sed 's/{{APP_SLUG}}/$(app)/g' _template/privacy-policy.html > "privacy-policy/$(app)/index.html"
	@echo "Created privacy-policy/$(app)/index.html"
	@echo "Next: replace {{APP_NAME}}, write the text, set robots to \"index, follow\","
	@echo "and add it to the list in privacy-policy/index.html. Then: make check"

# --- Publish --------------------------------------------------------------------

status: ## Show what has changed and what is not live yet
	@git status --short --branch
	@echo
	@echo "Commits not live yet:"
	@git log --oneline origin/main..HEAD | sed 's/^/  /'

commit: check ## Check and save all changes: make commit m="What changed"
	@test -n "$$m" || { echo 'Say what changed: make commit m="New ad under the tools"'; exit 1; }
	@git add -A
	@git status --short
	@git commit -q -m "$$m"
	@git log --oneline -1

deploy: check ## Put the site live (asks first)
	@test -z "$$(git status --porcelain)" || { echo "There are unsaved changes. First: make commit m=\"What changed\""; git status --short; exit 1; }
	@git fetch -q origin
	@test -n "$$(git log --oneline origin/main..HEAD)" || { echo "Everything is already live."; exit 1; }
	@git merge-base --is-ancestor origin/main HEAD || { echo "The live site has commits you do not have here. First: git pull --rebase origin main"; exit 1; }
	@echo "These commits will go live on $(SITE):"
	@git log --oneline origin/main..HEAD | sed 's/^/  /'
	@printf "Continue? [y/N] "; read answer; [ "$$answer" = y ] || [ "$$answer" = Y ] || { echo "Nothing was sent."; exit 1; }
	@git push origin HEAD:main
	@echo "Sent. Wait a few minutes, then: make live"

live: ## Check that the live site works
	@ok=0; for p in / /portfolio/ /tools/qr-code-generator/ /about/ /privacy-policy/ /ads.txt /robots.txt /sitemap.xml; do \
		code=$$(curl -s -o /dev/null -m 20 -w '%{http_code}' "$(SITE)$$p"); \
		printf '  %s  %s\n' "$$code" "$$p"; [ "$$code" = 200 ] || ok=1; \
	done; \
	here=$$(grep -o 'global.css?v=[a-z0-9]*' index.html | head -1); \
	there=$$(curl -s -m 20 "$(SITE)/" | grep -o 'global.css?v=[a-z0-9]*' | head -1); \
	if [ "$$here" = "$$there" ]; then echo "The live site is the same version as this folder."; \
	else echo "The live site is a different version from this folder. If you just deployed, wait a few minutes."; ok=1; fi; \
	exit $$ok

undo: ## Reverse the last commit with a new one (then: make deploy)
	@test -z "$$(git status --porcelain)" || { echo "There are unsaved changes. Commit them first."; exit 1; }
	@git log --oneline -1
	@printf "Reverse this commit? [y/N] "; read answer; [ "$$answer" = y ] || [ "$$answer" = Y ] || { echo "Nothing was changed."; exit 1; }
	@git revert --no-edit HEAD >/dev/null
	@git log --oneline -1

# --- Cloudflare Worker that opens pages for the SEO tools -----------------------

worker-login: ## Log in to Cloudflare (opens a browser)
	@cd _src/worker && npx wrangler@4 login

worker-deploy: ## Put the Worker live, after changing a file in _src/worker
	@cd _src/worker && npx wrangler@4 deploy

worker-check: ## Check that the live Worker opens a page
	@curl -s -m 25 -X POST -H 'Content-Type: application/json' -H 'Origin: $(SITE)' \
		-d '{"url":"https://example.com/"}' $(SITE)/api/page | grep -q 'Example Domain' \
		&& echo "The Worker is working." || { echo "The Worker did not answer correctly. Try: make worker-deploy"; exit 1; }
