"""Optional local browser smoke test: pip install playwright; playwright install chromium."""
import functools
import http.server
import os
from pathlib import Path
import threading
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=ROOT)
with http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler) as server:
    threading.Thread(target=server.serve_forever, daemon=True).start()
    url = f"http://127.0.0.1:{server.server_port}/"
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"))
            for size in [{"width":1280,"height":720}, {"width":844,"height":390}]:
                page = browser.new_page(viewport=size)
                errors = []
                page.on("pageerror", lambda error: errors.append(str(error)))
                page.route("https://api.open-meteo.com/**", lambda route: route.abort())
                page.goto(url)
                expect(page.locator("#liveStatus")).to_have_text("Offline", timeout=8000)
                expect(page.locator("#overlay")).to_be_visible()
                assert page.locator("img[data-sprite]").evaluate_all("(imgs) => imgs.every(i => i.complete && i.naturalWidth > 0)")
                page.locator("#overlay").click(position={"x":20,"y":20})
                expect(page.locator("#overlay")).to_have_class("hidden")
                page.locator("#pauseBtn").click()
                expect(page.locator("#pauseBtn")).to_have_text("Resume")
                page.locator("#pauseBtn").click()
                page.locator("#layersBtn").click()
                expect(page.locator("#layersPopover")).to_be_visible()
                old_preset = page.locator("#presetName").inner_text()
                page.locator("#btnWeatherPreset").click()
                assert page.locator("#presetName").inner_text() != old_preset
                expect(page.locator("#stageList button")).to_have_count(5)
                page.locator("#stageList button").nth(1).click()
                expect(page.locator("#stageLabel")).to_contain_text("Barossa")
                assert not errors, errors
                page.close()
                print("PASS",size)
            browser.close()
    finally:
        server.shutdown()
