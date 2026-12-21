"""Production smoke test. Run with Python Playwright and local Chromium."""
import sys
import shutil
from pathlib import Path
from playwright.sync_api import sync_playwright

url = sys.argv[1] if len(sys.argv)>1 else Path('offline/Steel-and-Powder.html').resolve().as_uri()
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=shutil.which("chromium"),
                                 args=["--enable-unsafe-swiftshader","--use-angle=swiftshader"])
    page = browser.new_page(viewport={"width":1100,"height":700})
    errors=[]
    page.on('pageerror',lambda e: errors.append(str(e)))
    page.on('response', lambda r: errors.append(r.url) if r.status>=400 else None)
    if url.startswith('file:'):
        url='http://localhost/offline.html'
        page.route(url, lambda route: route.fulfill(path='offline/Steel-and-Powder.html',content_type='text/html'))
    page.goto(url)
    def click(action):
        page.locator('[data-action="'+action+'"]').first.click()
    def check(expression):
        page.wait_for_function(expression, timeout=30000)
    click('help')
    click('back')
    click('settings')
    click('opt:quality:0')
    click('back')
    click('setup')
    click('opt:difficulty:0')
    click('opt:rich:2')
    click('start')
    check('document.querySelector("#unit1")')
    print("Game started",flush=True)
    for i in [1,2,0]:
        click('form:'+str(i))
        check(f"""document.querySelector('[data-action="form:{i}"]').classList.contains('active')""")
    m=page.mouse
    m.move(625,166)
    m.down()
    m.move(822,525)
    m.up()
    check("document.querySelector('.summary').textContent.includes('72')")
    x=page.locator('#unit1').bounding_box()['x']
    m.click(897,345,button="right")
    check(f"document.querySelector('#unit1').getBoundingClientRect().x > {x+6}")
    click("stop")
    print("Selection, formations, movement OK",flush=True)
    click('rank:hold')
    check("""document.querySelector('[data-action="rank:hold"]').classList.contains("active")""")
    click('rank:auto')
    click('workers')
    click('work:4')
    check("document.querySelector('#g4').textContent==='+3'")
    click('workers')
    click('build')
    click('place:2')
    m.click(348,156)
    check("document.querySelector('#house8') || document.querySelector('#house9')")
    check("document.querySelector('#g1').textContent==='+5'")
    click('train')
    check("document.querySelector('[data-action=train]').textContent.includes('Набор')")
    click('recruit')
    click('hire:grenadier')
    check("document.querySelector('#queue').textContent.includes('Гренадеры')")
    click('recruit')
    page.keyboard.press('Escape')
    click('back')
    m.wheel(0,-420)
    page.keyboard.down('KeyQ')
    page.wait_for_timeout(650)
    page.keyboard.up('KeyQ')
    page.keyboard.press('Escape')
    click('home')
    assert not errors,errors
    print('Construction, income, training, pause, controls and return OK',flush=True)
    browser.close()
