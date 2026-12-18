"""Run against a fresh seeded local server; modifies the coastal demo record."""

import os
from playwright.sync_api import sync_playwright

url = os.getenv("BROWSER_URL", "http://127.0.0.1:5173")
password = os.environ["DEMO_PASSWORD"]
with sync_playwright() as p:
    browser = p.chromium.launch(
        executable_path=os.getenv("CHROMIUM_PATH", "/usr/bin/chromium"),
        args=["--no-sandbox"],
    )
    page = browser.new_page(
        viewport={"width": 1440, "height": 900}, accept_downloads=True
    )
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))

    def login(role):
        page.goto(url)
        page.get_by_label("Email").fill(role + "@nirai.local")
        page.get_by_label("Password").fill(password)
        page.get_by_role("button", name="Sign in", exact=True).click()
        page.get_by_text("Fictional demonstration records").wait_for()

    def logout():
        page.locator(".account-toggle").click()
        page.get_by_role("button", name="Sign out").click()
        page.get_by_label("Email").wait_for()

    login("officer")
    page.get_by_role("button", name="Kadalpuram coastal access & services").click()
    page.get_by_role("tab", name="Funding").click()
    page.get_by_role("button", name="Local funds only").click()
    page.get_by_text("Funding plan saved").wait_for()
    assert page.locator(".metric.gap strong").inner_text() == "₹50 L"
    page.get_by_role("button", name="Calculate plan").click()
    page.get_by_text("Funding plan saved").wait_for()
    assert page.locator(".metric.gap strong").inner_text() == "₹12 L"
    for width in (360, 768, 1440):
        page.set_viewport_size({"width": width, "height": 900})
        assert page.evaluate(
            "document.documentElement.scrollWidth <= window.innerWidth"
        ), width
        assert page.locator("aside").count() == 0
    page.get_by_label("Language").select_option("ta")
    assert page.get_by_role("tab", name="நிதி").count() == 1
    page.get_by_label("Language").select_option("hi")
    assert page.get_by_role("tab", name="वित्त पोषण").count() == 1
    page.get_by_label("Language").select_option("en")
    page.get_by_role("tab", name="Documents").click()
    page.locator("input[type=file]").set_input_files(
        {
            "name": "inspection.txt",
            "mimeType": "text/plain",
            "buffer": b"Fictional inspection evidence",
        }
    )
    page.get_by_role("button", name="Upload evidence").click()
    page.get_by_text("Evidence uploaded for review").wait_for()
    logout()
    login("reviewer")
    page.goto(url + "/#/projects/coastal/Documents")
    page.get_by_placeholder("Review reason").fill("Verified fictional report")
    page.get_by_role("button", name="Accept", exact=True).click()
    page.get_by_text("Evidence reviewed").wait_for()
    logout()
    login("officer")
    page.goto(url + "/#/projects/coastal/Funding")
    page.get_by_role("button", name="Calculate plan").click()
    page.get_by_text("Funding plan saved").wait_for()
    assert page.locator(".metric.gap strong").inner_text() == "₹0 L"
    with page.expect_download() as d:
        page.get_by_role("link", name="Download PDF").click()
    assert d.value.suggested_filename.endswith(".pdf")
    page.get_by_role("tab", name="Overview").click()
    page.get_by_placeholder("Record your reason or outstanding questions").fill(
        "Ready for preliminary review"
    )
    page.get_by_role("button", name="Submit for review").click()
    page.get_by_text("Proposal submitted").wait_for()
    logout()
    login("reviewer")
    page.goto(url + "/#/projects/coastal/Overview")
    page.get_by_placeholder("Record your reason or outstanding questions").fill(
        "Please document schedule"
    )
    page.get_by_role("button", name="Request corrections").click()
    page.get_by_text("Corrections requested").wait_for()
    logout()
    login("officer")
    page.goto(url + "/#/projects/new")
    page.get_by_label("Project name").fill("Browser sample")
    page.get_by_label("Village / local body").fill("Fictional")
    page.get_by_label("Service gap and request").fill("Fictional request")
    page.get_by_role("button", name="Add work item").click()
    page.get_by_label("Description", exact=True).fill("Water pipe")
    page.get_by_role("button", name="Save draft").click()
    page.get_by_text("Project created").wait_for()
    assert page.get_by_role("heading", name="Browser sample").count() == 1
    assert not errors, errors
    browser.close()
    print(
        "Browser smoke passed: sign-in, A/B/C, evidence upload/review, correction, creation, locale nav, PDF download and 360/768/1440 width."
    )
