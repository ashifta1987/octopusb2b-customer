"""Native Safari smoke checks on an ephemeral macOS CI runner."""
from selenium.webdriver import Safari
from selenium.webdriver.support.ui import WebDriverWait
import os
import json
from pathlib import Path
from urllib.parse import urlparse
with Safari() as driver:
    driver.set_window_size(1440,900)
    base = os.getenv("BASE_URL")
    if base == "http://localhost:3000":
        cases = json.loads(Path(__file__).with_name("storefront-cases.json").read_text())
        for case in cases:
            url = base + case["path"]
            driver.get(url)
            WebDriverWait(driver, 20).until(lambda d: d.execute_script("""
                return location.href === arguments[0] && document.readyState === 'complete'
                    && arguments[1].every(t => document.body.innerText.includes(t));
            """, url, case["text"]))
            assert driver.execute_script("""
                return document.documentElement.scrollWidth <= innerWidth
                    && !document.querySelector('form, a[href*="/checkout"], a[href*="/cart"], iframe')
                    && document.querySelectorAll('a[href^="mailto:store@example.invalid?subject="]').length === arguments[0];
            """, int(case["enquire"])), case["path"]
            print("Safari storefront", case["path"], "ok", flush=True)
    for path in ['sign-in?from=website','sign-in','octo','products','dropship-catalogue','sourcing','dropshipping','turnkey','search','cart', 'performance']:
        driver.get(os.getenv("BASE_URL","https://app.octopusb2b.com")+"/"+path)
        # The previous page can still have a main element while Safari follows
        # the catalogue alias and website redirects. Wait for the destination first.
        expected = (urlparse(os.getenv("BASE_URL","https://app.octopusb2b.com")).hostname
                    if path == "sign-in?from=website" else "www.hostoctopus.com")
        try:
            # During a redirect Safari can detach a WebElement while the driver
            # serializes it. Check the same conditions in one document and only
            # transfer a boolean, never a reference to a live node.
            WebDriverWait(driver,20).until(lambda d: d.execute_script("""
                return location.hostname === arguments[0]
                    && document.readyState === 'complete'
                    && document.querySelector('main,h1,input[type=email]') !== null;
            """, expected))
        except Exception:
            print("Safari navigation", path, "expected", expected, "reached", urlparse(driver.current_url).hostname)
            raise
        assert not driver.execute_script("return document.documentElement.scrollWidth>innerWidth"),path
        body=driver.execute_script("return document.body.innerText")
        host = urlparse(driver.current_url).hostname
        if path == 'sign-in?from=website':
            assert host == urlparse(os.getenv("BASE_URL","https://app.octopusb2b.com")).hostname,path
            assert "Continue with Google" in body,path
        else:
            assert host == "www.hostoctopus.com",path
        assert "Application error" not in body and "This page could not be found" not in body,path
        assert driver.execute_script("return document.styleSheets.length>0"),path
        print("Safari desktop",path,"ok")
