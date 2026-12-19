"""Native Safari smoke checks on an ephemeral macOS CI runner."""
from selenium.webdriver import Safari
from selenium.webdriver.support.ui import WebDriverWait
from selenium.webdriver.common.by import By
import os
with Safari() as driver:
    driver.set_window_size(1440,900)
    for path in ['sign-in','octo','products','dropship-catalogue','sourcing','dropshipping','turnkey','search','cart', 'performance']:
        driver.get(os.getenv("BASE_URL","https://app.octopusb2b.com")+"/"+path)
        WebDriverWait(driver,20).until(lambda d:d.find_elements(By.CSS_SELECTOR,'main,h1,input[type=email]'))
        assert not driver.execute_script("return document.documentElement.scrollWidth>innerWidth"),path
        body=driver.execute_script("return document.body.innerText")
        print(path,driver.title,body[:70])
        assert "Application error" not in body and "This page could not be found" not in body,path
        assert driver.execute_script("return document.styleSheets.length>0"),path
        print("Safari desktop",path,"ok")
