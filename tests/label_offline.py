from pathlib import Path
import json
from playwright.sync_api import sync_playwright, expect

with sync_playwright() as p:
    browser = p.chromium.launch()
    page = browser.new_page()
    page.goto((Path(__file__).resolve().parents[1] / 'scripts/label.html').as_uri())
    page.evaluate("""async () => {
      const c=document.createElement('canvas'), ctx=c.getContext('2d');
      const stream=c.captureStream(15), chunks=[], rec=new MediaRecorder(stream);
      rec.ondataavailable=e=>chunks.push(e.data);
      const done=new Promise(resolve=>rec.onstop=resolve);
      rec.start();
      for(let i=0;i<12;i++){
        ctx.fillRect(i,0,1,1);
        await new Promise(resolve=>setTimeout(resolve,70));
      }
      rec.stop(); await done; stream.getTracks().forEach(t=>t.stop());
      const dt=new DataTransfer();
      dt.items.add(new File(chunks,'blank.webm',{type:'video/webm'}));
      const file=document.querySelector('#file');
      file.files=dt.files; file.dispatchEvent(new Event('change'));
    }""")
    page.wait_for_function("document.querySelector('video').readyState>=2",timeout=5000)
    page.click('#left')
    page.click('#right')
    expect(page.locator('li')).to_have_count(1)
    page.click('li button:last-child')
    page.click('#right')
    with page.expect_download() as download:
        page.click('#save')
    assert json.loads(download.value.path().read_text()) == [{'t': 0, 'side': 'right'}]
    browser.close()
    print('PASS: synthetic label add, duplicate prevention, deletion and export')
