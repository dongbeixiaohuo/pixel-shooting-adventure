"""Local seeded-state modal checks on the actual app; not campaign playthroughs."""
import argparse
import json
from pathlib import Path
from urllib.parse import urlparse

from playwright.sync_api import sync_playwright


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("url", nargs="?", default="http://127.0.0.1:49511/")
    parser.add_argument("--output", default="output/playwright/modal-flow")
    args = parser.parse_args()
    if urlparse(args.url).hostname not in {"127.0.0.1", "localhost", "::1"}:
        parser.error("Only a local preview is allowed; this audit seeds isolated game state.")
    output = Path(args.output).resolve()
    output.mkdir(parents=True, exist_ok=True)
    report = {"kind": "real-browser-seeded-state-not-campaign-playthrough", "checks": [], "errors": []}
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(channel="chrome", headless=True)
        try:
            for width, height in [(1280, 800), (390, 844), (844, 390)]:
                context = browser.new_context(viewport={"width": width, "height": height})
                page = context.new_page()
                page.on("pageerror", lambda error: report["errors"].append(str(error)))
                posts = []
                page.on("request", lambda request: posts.append(request.url) if request.method == "POST" else None)
                label = f"{width}x{height}"
                try:
                    page.goto(args.url, wait_until="networkidle")
                    page.wait_for_function("() => globalThis.pixelShootingAdventure?.state === 'menu'")
                    report.setdefault("menuControls", page.locator("#menu button:visible").all_text_contents())
                    # The fresh browser profile is disposable. Disable leaderboard writes
                    # before starting any seeded scenario, without changing production code.
                    page.evaluate("() => { globalThis.pixelShootingAdventure.leaderboardClient = null; }")
                    page.locator("#menu .advanced-entry > summary").press("Space")

                    def focus_is(element_id):
                        assert page.evaluate("id => document.activeElement.id === id", element_id), element_id

                    def modal(panel_id, initial_focus, name):
                        panel = page.locator(f"#{panel_id}")
                        panel.wait_for(state="visible")
                        focus_is(initial_focus)
                        # Discover actual keyboard stops, including hidden/disabled rules.
                        stops = panel.evaluate("""panel => [...panel.querySelectorAll('button, [href], input, select, textarea, summary, [tabindex]')]
                            .filter(e => !e.disabled && e.tabIndex >= 0 && e.getClientRects().length
                                && !e.closest('.hidden,[hidden],[inert]')).length""")
                        assert stops > 0
                        for key in ["Tab", "Shift+Tab"]:
                            for _ in range(stops + 1):
                                page.keyboard.press(key)
                                assert panel.evaluate("e => e.contains(document.activeElement)"), name
                        assert page.locator("#gameCanvas").evaluate("e => !!e.closest('[inert]')")
                        before = page.evaluate("() => { const g = globalThis.pixelShootingAdventure; return [g.worldTimeMs, g.player.x, g.player.y, g.player.health]; }")
                        page.keyboard.down("ArrowRight")
                        page.wait_for_timeout(160)
                        page.keyboard.up("ArrowRight")
                        assert page.evaluate("() => { const g = globalThis.pixelShootingAdventure; return [g.worldTimeMs, g.player.x, g.player.y, g.player.health]; }") == before
                        page.locator(f"#{initial_focus}").scroll_into_view_if_needed()
                        card = panel.locator(":scope > div").first.bounding_box()
                        assert card and card["x"] >= -1 and card["y"] >= -1, f"{name}: modal card starts outside viewport: {card}"
                        assert card["x"] + card["width"] <= width + 1, f"{name}: modal card exceeds viewport width: {card}"
                        assert card["y"] + card["height"] <= height + 1, f"{name}: modal card exceeds viewport height: {card}"
                        bounds = page.locator(f"#{initial_focus}").bounding_box()
                        assert bounds and bounds["x"] >= -1 and bounds["y"] >= -1
                        assert bounds["x"] + bounds["width"] <= width + 1
                        assert bounds["y"] + bounds["height"] <= height + 1
                        page.screenshot(path=str(output / f"{label}-{name}.png"))
                        report["checks"].append({"viewport": label, "scenario": name, "keyboardStops": stops, "card": card})

                    def start_normal():
                        # These isolated fixtures deliberately replace the previous
                        # scenario's save through the same confirmation as a player.
                        def replace(dialog):
                            assert dialog.type == 'confirm' and '替换' in dialog.message
                            dialog.accept()
                        page.on('dialog', replace)
                        page.locator("#startNormalBtn").press("Space")
                        page.remove_listener('dialog', replace)
                        page.wait_for_function("() => globalThis.pixelShootingAdventure.state === 'playing'")
                        focus_is("gameCanvas")

                    def quit_playing():
                        page.keyboard.press("Escape")
                        page.locator("#quitBtn").wait_for(state="visible")
                        page.locator("#quitBtn").press("Space")
                        page.wait_for_function("() => globalThis.pixelShootingAdventure.state === 'menu'")
                        focus_is("startQuickBtn")

                    for choose in [True, False]:
                        start_normal()
                        page.evaluate("""() => { const g = globalThis.pixelShootingAdventure;
                            g.enemies = []; g.boss = null; g.advanceLevelIfClear(0); }""")
                        modal("upgradePanel", "closeUpgradeBtn", "first-upgrade-select" if choose else "first-upgrade-skip")
                        if choose:
                            page.locator('[data-upgrade="bulletSize"]').press("Space")
                            assert page.evaluate("() => globalThis.pixelShootingAdventure.progression.bladeSizeMultiplier") == 1.2
                            page.locator("#firstUpgradeContinueBtn").press("Space")
                        else:
                            page.keyboard.press("Escape")
                        page.wait_for_function("() => !globalThis.pixelShootingAdventure.upgradeOpen")
                        assert page.evaluate("() => globalThis.pixelShootingAdventure.level") == 2
                        focus_is("gameCanvas")
                        quit_playing()

                    for fail_image, weapon in [(False, "pierce_lance"), (True, "combat_knife")]:
                        start_normal()
                        if fail_image:
                            page.route("**/assets/reveals/**", lambda route: route.abort())
                        page.evaluate("weapon => globalThis.pixelShootingAdventure.applyWeaponGem(weapon)", weapon)
                        modal("lootRevealPanel", "closeLootRevealBtn", "loot-fallback" if fail_image else "loot-loaded")
                        if fail_image:
                            page.wait_for_function("() => document.getElementById('lootRevealImage').hidden && !document.getElementById('lootRevealArt').hidden")
                            assert not page.locator("#lootRevealImage").is_visible()
                            assert page.locator("#lootRevealArt").is_visible()
                        else:
                            page.wait_for_function("() => { const i = document.getElementById('lootRevealImage'); return i.complete && i.naturalWidth > 0; }")
                            assert not page.locator("#lootRevealArt").is_visible(), "a loaded image must not also display the fallback art"
                        page.wait_for_function("""() => ['.loot-card', '#lootRevealImage', '#lootRevealArt']
                            .flatMap(s => document.querySelector(s).getAnimations()).every(a => a.playState !== 'running')""")
                        art = page.locator("#lootRevealArt" if fail_image else "#lootRevealImage").bounding_box()
                        rarity = page.locator("#lootRevealRarity").bounding_box()
                        caption = page.locator("#lootRevealArtLabel").bounding_box()
                        assert art["y"] >= rarity["y"] + rarity["height"], f"weapon art covers rarity: art={art}, rarity={rarity}"
                        assert art["y"] + art["height"] <= caption["y"], f"weapon art covers caption: art={art}, caption={caption}"
                        page.locator("#lootRevealRarity").scroll_into_view_if_needed()
                        rarity = page.locator("#lootRevealRarity").bounding_box()
                        card = page.locator(".loot-card").bounding_box()
                        assert rarity and card["y"] <= rarity["y"] and rarity["y"] + rarity["height"] <= card["y"] + card["height"]
                        page.screenshot(path=str(output / f"{label}-loot-{'fallback' if fail_image else 'loaded'}-top.png"))
                        if fail_image:
                            page.keyboard.press("Escape")
                        else:
                            page.locator("#closeLootRevealBtn").press("Space")
                        page.wait_for_function("() => !globalThis.pixelShootingAdventure.lootRevealOpen")
                        focus_is("gameCanvas")
                        quit_playing()

                    for unlocked in [False, True]:
                        start_normal()
                        # Only terminal prerequisites are seeded; actual transitions and
                        # production UI bindings execute. This is not 55-level evidence.
                        page.evaluate("""unlocked => { const g = globalThis.pixelShootingAdventure;
                            g.level = 55; g.enemies = []; g.boss = null;
                            g.hiddenRift.opened = unlocked;
                            g.hiddenRift.progress = unlocked ? g.hiddenRift.requiredRelics : 0;
                            g.advanceLevelIfClear(5000); }""", unlocked)
                        modal("finalePanel", "finaleReturnBtn", "campaign-unlocked" if unlocked else "campaign-locked")
                        assert page.locator("#enterHiddenTrialBtn").is_enabled() == unlocked
                        if unlocked:
                            page.locator("#enterHiddenTrialBtn").press("Space")
                            page.wait_for_function("() => globalThis.pixelShootingAdventure.runStage === 'hidden_trial'")
                            focus_is("gameCanvas")
                            for _ in range(3):
                                page.evaluate("() => { const g = globalThis.pixelShootingAdventure; g.enemies = []; g.boss = null; g.advanceLevelIfClear(5000); }")
                            modal("finalePanel", "finaleReturnBtn", "hidden-ending")
                            assert page.evaluate("() => globalThis.pixelShootingAdventure.runStage") == "hidden_victory"
                            assert not page.locator("#enterHiddenTrialBtn").is_visible()
                            page.locator("#finaleReturnBtn").press("Space")
                        else:
                            page.keyboard.press("Escape")
                        page.wait_for_function("() => globalThis.pixelShootingAdventure.state === 'menu'")
                        focus_is("startQuickBtn")
                    assert not posts, "seeded scenarios must never request tickets or publish scores"
                    print(json.dumps({"viewport": label, "checks": 7, "ok": True}), flush=True)
                except Exception as error:
                    report["failure"] = {"viewport": label, "message": str(error)}
                    page.screenshot(path=str(output / f"{label}-failure.png"))
                    raise
                finally:
                    context.close()
            assert not report["errors"]
            report["ok"] = True
        finally:
            (output / "report.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
            browser.close()
    print(json.dumps({"ok": True, "checks": len(report["checks"]), "output": str(output)}), flush=True)


if __name__ == "__main__":
    main()
