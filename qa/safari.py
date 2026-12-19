"""Native Safari smoke checks on an ephemeral macOS CI runner."""
from selenium.webdriver import Safari
from selenium.webdriver.support.ui import WebDriverWait
from selenium.webdriver.common.by import By
import os
with Safari() as driver:
    driver.set_window_size(1440,900)
    for path in ['sign-in','octo','products','dropship-catalogue','search','cart']+(['performance'] if os.getenv("GITHUB_REF_NAME")=="main" else []):
        driver.get("https://app.octopusb2b.com/"+path)
        WebDriverWait(driver,20).until(lambda d:d.find_elements(By.CSS_SELECTOR,'main,h1,input[type=email]'))
        assert not driver.execute_script("return document.documentElement.scrollWidth>innerWidth"),path
        assert "Application error" not in driver.find_element(By.TAG_NAME,'body').text,path
        assert "This page could not be found" not in driver.find_element(By.TAG_NAME,'body').text,path
        print("Safari desktop",path,"ok")
