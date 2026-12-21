"""Run from browser-rts with Python Playwright, Chromium and npm ci."""
import subprocess,shutil
from playwright.sync_api import sync_playwright
js=subprocess.check_output(['node_modules/.bin/esbuild','scripts/bench.ts','--bundle','--minify'],text=True)
with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path=shutil.which("chromium"),args=['--enable-unsafe-swiftshader','--use-angle=swiftshader'])
    page=b.new_page(viewport={'width':960,'height':540})
    page.on('console',lambda msg: print(msg.text[:500],flush=True))
    page.on('pageerror',lambda e: print(e,flush=True))
    page.add_script_tag(content=js)
    b.close()
