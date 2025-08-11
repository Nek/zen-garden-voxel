#!/bin/bash
# 0) optional: verify you’re in the right folder (should contain package.json)
cat package.json | head -n 5

# 1) set the Vite base for project pages (/<repo>/)
cat > vite.config.ts <<'EOF'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
export default defineConfig({
  base: '/zen-garden-voxel/',
  plugins: [react()],
})
EOF

# 2) add GitHub Pages workflow
mkdir -p .github/workflows
cat > .github/workflows/deploy.yml <<'EOF'
name: Deploy to GitHub Pages
on:
  push:
    branches: [main]
  workflow_dispatch:
permissions:
  contents: read
  pages: write
  id-token: write
concurrency:
  group: "pages"
  cancel-in-progress: true
jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 20
          cache: 'npm'
      - run: npm ci
      - run: npm run build
      - uses: actions/upload-pages-artifact@v3
        with:
          path: dist
  deploy:
    needs: build
    runs-on: ubuntu-latest
    environment:
      name: github-pages
      url: ${{ steps.deployment.outputs.page_url }}
    steps:
      - id: deployment
        uses: actions/deploy-pages@v4
EOF

# 3) (optional but recommended) fix the WebGL mask error you hit earlier
#    Replace updateWaterMask() to upload raw luminance data (no ImageData).
#    If you want me to patch it automatically, say the word and I’ll drop a ready patch.

# 4) init git & push to your repo
git init
git branch -m main
git add .
git commit -m "Initial commit: Zen Garden + Pages workflow"
git remote add origin https://github.com/Nek/zen-garden-voxel.git
git push -u origin main
