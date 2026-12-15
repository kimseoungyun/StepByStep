from pathlib import Path
import os
import sys
from urllib.parse import urlsplit

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "StepbyStep"))
os.environ.setdefault("DJANGO_SETTINGS_MODULE", "StepbyStep.settings")
import django
django.setup()

from django.contrib.staticfiles.handlers import StaticFilesHandler
from django.core.wsgi import get_wsgi_application
from playwright.sync_api import sync_playwright, expect
from threading import Thread
from wsgiref.simple_server import make_server


def smoke(page, origin):
    blocked = []

    def local_only(route):
        url = route.request.url
        if url.startswith(origin + "/") or urlsplit(url).scheme in ("blob", "data"):
            route.continue_()
        else:
            blocked.append(url)
            route.abort()

    page.context.route("**/*", local_only)
    page.goto(origin)
    camera = page.locator("#camera")
    start = page.locator("#start")
    expect(start).to_be_disabled()
    for _ in range(2):
        camera.click()
        expect(camera).to_have_text("카메라 해제")
        expect(start).to_be_enabled()
        track = page.evaluate_handle("document.querySelector('video').srcObject.getVideoTracks()[0]")
        assert track.evaluate("t => t.readyState") == "live"
        camera.click()
        expect(camera).to_have_text("카메라 연결")
        expect(start).to_be_disabled()
        assert track.evaluate("t => t.readyState") == "ended"
    page.locator("#file").set_input_files(
        {"name": "broken.webm", "mimeType": "video/webm", "buffer": b"invalid"}
    )
    expect(page.locator("#status")).to_have_class("error")
    expect(start).to_be_disabled()
    expect(page.locator("#json")).to_be_disabled()
    assert not blocked, blocked


with make_server("127.0.0.1", 0, StaticFilesHandler(get_wsgi_application())) as server:
    thread = Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(args=["--use-fake-device-for-media-stream",
                                              "--use-fake-ui-for-media-stream"])
            page = browser.new_page(service_workers="block", permissions=["camera"])
            errors = []
            page.on("pageerror", lambda error: errors.append(str(error)))
            smoke(page, f"http://127.0.0.1:{server.server_port}")
            assert not errors, errors
            browser.close()
            print("PASS: fake camera reconnect, track release, invalid file, local requests only")
    finally:
        server.shutdown()
        thread.join()
