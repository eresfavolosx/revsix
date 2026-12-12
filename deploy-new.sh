#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
project="${1:-tesla-gas}"
[[ "$project" =~ ^tesla-gas(-[a-z0-9]+)?$ ]] && ((${#project} <= 30)) || { echo "Choose tesla-gas or add a short alphanumeric suffix."; exit 1; }
node --test engine.test.cjs
cli=(npx --yes firebase-tools@15.39.0)
"${cli[@]}" projects:create "$project" --display-name "Tesla Gas" --non-interactive
"${cli[@]}" deploy --only hosting --project "$project" --non-interactive
curl --fail --retry 4 --retry-all-errors -sS "https://$project.web.app/" | grep 'Tesla Gas'
