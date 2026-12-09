#!/usr/bin/env bash
# dist를 빌드해 gh-pages 브랜치로 올린다 (GitHub Pages: gh-pages 브랜치 루트에서 제공)
set -euo pipefail
cd "$(dirname "$0")"
npm run build
cd dist
touch .nojekyll
rm -rf .git
git init -q -b gh-pages
git add -A
git -c user.name=holy226 -c user.email=holy226@users.noreply.github.com commit -q -m "deploy: $(git -C .. rev-parse --short HEAD)"
git push -q -f "$(git -C .. remote get-url origin)" gh-pages
rm -rf .git
echo "배포 완료"
